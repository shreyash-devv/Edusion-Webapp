/* Edusion i18n core.
   - en.ts is the source of truth. Every other dictionary is typed as `Dict`, so a missing key is a type error.
   - Adding a language: write src/i18n/<code>.ts, then add it to LANGS, LANG_META and DICTS below.
   - Plurals: give a key `_one` / `_other` (optionally `_few`, `_many`, `_two`, `_zero`) variants and call
     t(lang, 'base', { count }). Intl.PluralRules picks the form; `_other` is the fallback. */
import { en } from './en'
import { hi } from './hi'
import { mr } from './mr'
import { es } from './es'

export const LANGS = ['en', 'hi', 'mr', 'es'] as const
export type Lang = (typeof LANGS)[number]
export const DEFAULT_LANG: Lang = 'en'

export type Key = keyof typeof en
export type Dict = Record<Key, string>
type PluralSuffix = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other'
/** base names of plural keys, e.g. 'app.sources_count' for 'app.sources_count_one' / '_other' */
export type PluralKey = Key extends infer K ? (K extends `${infer B}_other` ? B : never) : never
export type AnyKey = Key | PluralKey
export type ErrKey = Extract<Key, `err.${string}`>
export type Vars = Record<string, string | number>

export const LANG_META: Record<Lang, { native: string; speech: string; script: 'latin' | 'deva'; ai: string }> = {
  en: { native: 'English', speech: 'en-US', script: 'latin', ai: 'English' },
  hi: { native: 'हिन्दी', speech: 'hi-IN', script: 'deva', ai: 'Hindi (हिन्दी), written in Devanagari script' },
  mr: { native: 'मराठी', speech: 'mr-IN', script: 'deva', ai: 'Marathi (मराठी), written in Devanagari script. It must be real Marathi grammar and vocabulary, not Hindi' },
  es: { native: 'Español', speech: 'es-ES', script: 'latin', ai: 'Spanish (español), neutral and friendly, using "tú"' }
}

export const DICTS: Record<Lang, Dict> = { en, hi, mr, es }

export const isLang = (value: unknown): value is Lang => typeof value === 'string' && (LANGS as readonly string[]).includes(value)

/** Intl locale for numbers/dates. Marathi uses Latin digits so counts read the same as the rest of the UI. */
export const intlLocale = (lang: Lang) => (lang === 'mr' ? 'mr-IN-u-nu-latn' : lang === 'hi' ? 'hi-IN-u-nu-latn' : lang === 'es' ? 'es-ES' : 'en-US')

const pluralRules = new Map<Lang, Intl.PluralRules>()
const numberFormats = new Map<Lang, Intl.NumberFormat>()
const rules = (lang: Lang) => {
  let r = pluralRules.get(lang)
  if (!r) pluralRules.set(lang, (r = new Intl.PluralRules(intlLocale(lang))))
  return r
}
export const formatNumber = (lang: Lang, n: number) => {
  let f = numberFormats.get(lang)
  if (!f) numberFormats.set(lang, (f = new Intl.NumberFormat(intlLocale(lang))))
  return f.format(n)
}

const lookup = (dict: Record<string, string>, lang: Lang, key: string, count: unknown): string | undefined => {
  if (typeof count === 'number') {
    const form = rules(lang).select(count) as PluralSuffix
    const hit = dict[`${key}_${form}`] ?? dict[`${key}_other`]
    if (hit !== undefined) return hit
  }
  return dict[key] ?? dict[`${key}_other`]
}

/** Translate `key` into `lang`, filling {placeholders}. Numbers are formatted for the language. Falls back to English, then to the key. */
export function t(lang: Lang, key: AnyKey, vars?: Vars): string {
  const count = vars?.count
  const template = lookup(DICTS[lang] as Record<string, string>, lang, key, count) ?? lookup(en as Record<string, string>, 'en', key, count) ?? key
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const v = vars[name]
    if (v === undefined) return whole
    return typeof v === 'number' ? formatNumber(lang, v) : v
  })
}

export const isKey = (value: unknown): value is Key => typeof value === 'string' && Object.prototype.hasOwnProperty.call(en, value)

/** Strings the browser needs (JSON data block on each page). */
export function clientStrings(lang: Lang, namespaces: string[]): Record<string, string> {
  const dict = DICTS[lang] as Record<string, string>
  const out: Record<string, string> = {}
  for (const key of Object.keys(en)) {
    const ns = key.slice(0, key.indexOf('.'))
    if (namespaces.includes(ns)) out[key] = dict[key] ?? (en as Record<string, string>)[key]
  }
  return out
}

/* ------------------------------------------------------------------ negotiation */
export const LANG_COOKIE = 'edusion_lang'

/** Best supported language from an Accept-Language header, honouring q-values. */
export function fromAcceptLanguage(header: string | null | undefined): Lang | null {
  if (!header) return null
  const ranked = header
    .split(',')
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(';')
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
      const weight = q ? Number(q.slice(2)) : 1
      return { tag: tag.trim().toLowerCase(), q: Number.isFinite(weight) ? weight : 0, i }
    })
    .filter((x) => x.tag && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i)
  for (const { tag } of ranked) {
    const base = tag.split('-')[0]
    if (isLang(base)) return base
  }
  return null
}

/** Order: explicit cookie → saved account language → Accept-Language → English. */
export function negotiateLang(input: { cookie?: string | null; account?: string | null; acceptLanguage?: string | null }): Lang {
  if (isLang(input.cookie)) return input.cookie
  if (isLang(input.account)) return input.account
  return fromAcceptLanguage(input.acceptLanguage) ?? DEFAULT_LANG
}
