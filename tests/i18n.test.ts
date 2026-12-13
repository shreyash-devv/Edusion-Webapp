import { describe, expect, it } from 'vitest'
import { DICTS, LANGS, clientStrings, fromAcceptLanguage, negotiateLang, t } from '../src/i18n'
import { en } from '../src/i18n/en'
import { preferencesInput, quizSchemaFor, languageInput } from '../src/validation/schemas'
import { AppError, safeError } from '../src/lib/errors'
import { languageRule, chatLanguageRule } from '../src/prompts'

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')

describe('dictionaries', () => {
  const enKeys = Object.keys(en).sort()
  for (const lang of LANGS) {
    it(`${lang} has exactly the English keys, none empty, same placeholders`, () => {
      const dict = DICTS[lang] as Record<string, string>
      expect(Object.keys(dict).sort()).toEqual(enKeys)
      for (const key of enKeys) {
        expect(typeof dict[key], key).toBe('string')
        expect(dict[key].trim().length, key).toBeGreaterThan(0)
        expect(placeholders(dict[key]), `${lang} ${key}`).toBe(placeholders((en as Record<string, string>)[key]))
      }
    })
  }
  it('non-English dictionaries are actually translated (mostly different from English)', () => {
    for (const lang of LANGS.filter((l) => l !== 'en')) {
      const dict = DICTS[lang] as Record<string, string>
      const same = Object.keys(en).filter((k) => dict[k] === (en as Record<string, string>)[k] && /[a-z]{4}/i.test(dict[k]))
      expect(same.length / Object.keys(en).length, `${lang}: ${same.slice(0, 8).join(', ')}`).toBeLessThan(0.12)
    }
  })
  it('Hindi and Marathi use Devanagari', () => {
    expect(t('hi', 'app.tab_flash')).toMatch(/[ऀ-ॿ]/)
    expect(t('mr', 'app.tab_flash')).toMatch(/[ऀ-ॿ]/)
    expect(t('mr', 'app.new_note')).not.toBe(t('hi', 'app.new_note'))
  })
})

describe('t()', () => {
  it('fills placeholders and leaves unknown ones', () => {
    expect(t('en', 'app.account_of', { name: 'Ada' })).toBe('Account: Ada')
    expect(t('es', 'app.score', { score: 3, total: 5 })).toBe('3 de 5 correctas.')
    expect(t('en', 'app.account_of')).toBe('Account: {name}')
  })
  it('picks plural forms with Intl.PluralRules', () => {
    expect(t('en', 'app.sources_count', { count: 1 })).toBe('1 source')
    expect(t('en', 'app.sources_count', { count: 3 })).toBe('3 sources')
    expect(t('en', 'app.sources_count', { count: 0 })).toBe('0 sources')
    expect(t('es', 'app.sources_count', { count: 1 })).toBe('1 fuente')
    expect(t('es', 'app.sources_count', { count: 2 })).toBe('2 fuentes')
    expect(t('mr', 'app.pages', { count: 1 })).toBe('1 पान')
    expect(t('mr', 'app.pages', { count: 4 })).toBe('4 पानं')
  })
  it('formats numbers for the language (Latin digits for hi/mr)', () => {
    expect(t('en', 'app.words', { count: 4120 })).toBe('4,120 words')
    expect(t('es', 'app.words', { count: 41200 })).toBe('41.200 palabras')
    expect(t('mr', 'app.words', { count: 3 })).toBe('3 शब्द')
  })
  it('falls back to the key for unknown keys', () => {
    expect(t('hi', 'nope.missing' as never)).toBe('nope.missing')
  })
  it('only ships the requested namespaces to the browser', () => {
    const s = clientStrings('hi', ['a11y'])
    expect(Object.keys(s).every((k) => k.startsWith('a11y.'))).toBe(true)
    expect(s['a11y.title']).toBe(t('hi', 'a11y.title'))
  })
})

describe('language negotiation', () => {
  it('order: cookie → account → Accept-Language → en', () => {
    expect(negotiateLang({ cookie: 'mr', account: 'es', acceptLanguage: 'hi' })).toBe('mr')
    expect(negotiateLang({ cookie: 'xx', account: 'es', acceptLanguage: 'hi' })).toBe('es')
    expect(negotiateLang({ account: null, acceptLanguage: 'hi-IN,hi;q=0.9,en;q=0.8' })).toBe('hi')
    expect(negotiateLang({ acceptLanguage: 'fr-FR,fr;q=0.9' })).toBe('en')
    expect(negotiateLang({})).toBe('en')
  })
  it('honours q-values and region tags', () => {
    expect(fromAcceptLanguage('en;q=0.5, es-MX;q=0.9')).toBe('es')
    expect(fromAcceptLanguage('de, mr-IN;q=0.7, en;q=0.3')).toBe('mr')
    expect(fromAcceptLanguage('*')).toBe(null)
    expect(fromAcceptLanguage('hi;q=0')).toBe(null)
  })
})

describe('preferences and language input', () => {
  it('accepts a supported lang and rejects others', () => {
    expect(preferencesInput.safeParse({ lang: 'mr' }).success).toBe(true)
    expect(preferencesInput.safeParse({ text: 1, lang: 'es' }).success).toBe(true)
    expect(preferencesInput.safeParse({ lang: 'fr' }).success).toBe(false)
    expect(languageInput.safeParse({ lang: 'hi', next: '/app' }).success).toBe(true)
    const bad = languageInput.safeParse({ lang: 'de' })
    expect(bad.success).toBe(false)
    if (!bad.success) expect(bad.error.issues[0].message).toBe('err.lang_invalid')
  })
})

describe('server errors and AI language', () => {
  it('translates AppError messages into the request language', () => {
    const e = new AppError('UNAUTHORIZED', 'err.bad_login', 401)
    expect(e.message).toBe('Email or password is incorrect.')
    expect(safeError(e, 'es').body.error.message).toBe('El correo o la contraseña no son correctos.')
    expect(safeError(e, 'hi').body.error.key).toBe('err.bad_login')
    expect(safeError(new Error('boom'), 'mr').body.error.message).toBe(t('mr', 'err.generic'))
  })
  it('quiz fallbacks use the quiz language', () => {
    const q = { type: 'true_false', question: 'क्या यह सही है?', correctIndex: 0 }
    const parsed = quizSchemaFor('hi').parse({ questions: [q, q, q] }) as { questions: Array<{ choices: string[]; explanation: string }> }
    expect(parsed.questions[0].choices).toEqual(['सही', 'गलत'])
    expect(parsed.questions[0].explanation).toBe(t('hi', 'srv.see_sources'))
  })
  it('prompts name the output language and keep keys in English', () => {
    expect(languageRule('mr')).toContain('Marathi')
    expect(languageRule('mr')).toContain('not Hindi')
    expect(languageRule('hi')).toContain('Devanagari')
    expect(languageRule('es')).toContain('"tú"')
    expect(languageRule('en')).toContain('Keep JSON keys')
    expect(chatLanguageRule('es')).toContain('same language the student')
  })
})
