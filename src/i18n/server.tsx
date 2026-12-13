/* Server-side helpers: request language, t() bound to it, and the language switcher. */
import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { useRequestContext } from 'hono/jsx-renderer'
import { DEFAULT_LANG, LANG_COOKIE, LANG_META, LANGS, isLang, negotiateLang, t, type AnyKey, type Lang, type Vars } from './index'

/** First guess for any request: explicit cookie → Accept-Language → en. currentUser() refines it with the account's saved language. */
export function requestLang(c: Context): { lang: Lang; fromCookie: boolean } {
  const cookie = getCookie(c, LANG_COOKIE)
  return { lang: negotiateLang({ cookie, acceptLanguage: c.req.header('accept-language') }), fromCookie: isLang(cookie) }
}

export function useLang(): Lang {
  try {
    const lang = useRequestContext().get('lang' as never) as unknown
    return isLang(lang) ? lang : DEFAULT_LANG
  } catch {
    return DEFAULT_LANG
  }
}

/** In a component: const tr = useT(); tr('app.tab_brief') */
export function useT() {
  const lang = useLang()
  const tr = (key: AnyKey, vars?: Vars) => t(lang, key, vars)
  return Object.assign(tr, { lang })
}

/** Where to come back to after switching (path + query of this page). */
export function useHere(): string {
  try {
    const url = new URL(useRequestContext().req.url)
    return url.pathname + url.search
  } catch {
    return '/'
  }
}

const Globe = ({ size = 18 }: { size?: number }) => (
  /* Lucide "globe", same set as src/brand.tsx */
  <svg class="lang-globe" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
    <path d="M2 12h20" />
  </svg>
)
export { Globe as IcGlobe }

/** The list of languages as submit buttons (each name in its own script, aria-current on the active one). Works without JS. */
export const LangOptions = ({ next, role }: { next: string; role?: 'menuitemradio' }) => {
  const lang = useLang()
  return (
    <form class="lang-list" method="post" action="/api/auth/language">
      <input type="hidden" name="next" value={next} />
      {LANGS.map((code) => (
        <button
          type="submit"
          name="lang"
          value={code}
          class="lang-opt"
          lang={code}
          role={role}
          tabindex={role ? -1 : undefined}
          aria-checked={role ? String(code === lang) : undefined}
          aria-current={code === lang ? 'true' : undefined}
        >
          <span>{LANG_META[code].native}</span>
          {code === lang && (
            <svg class="lang-check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          )}
        </button>
      ))}
    </form>
  )
}

/** Small globe button that opens the language list (a <details> disclosure: no JS needed; i18n.js adds Esc / click-outside). */
export const LangSwitch = ({ class: cls = '', align = 'end', showName = false }: { class?: string; align?: 'start' | 'end'; showName?: boolean }) => {
  const lang = useLang()
  const next = useHere()
  const label = t(lang, 'lang.current', { name: LANG_META[lang].native })
  return (
    <details class={`lang-switch lang-switch--${align} ${cls}`}>
      <summary class="lang-switch__btn" aria-label={label} title={t(lang, 'lang.label')}>
        <Globe />
        {showName ? <span class="lang-switch__name" lang={lang}>{LANG_META[lang].native}</span> : <span class="lang-switch__code" aria-hidden="true">{lang.toUpperCase()}</span>}
      </summary>
      <div class="lang-pop" role="group" aria-label={t(lang, 'lang.choose')}>
        <LangOptions next={next} />
      </div>
    </details>
  )
}

/** Inline row of languages (footer). */
export const LangInline = () => {
  const lang = useLang()
  const next = useHere()
  return (
    <nav class="lang-inline" aria-label={t(lang, 'lang.label')}>
      <Globe size={16} />
      <LangOptions next={next} />
    </nav>
  )
}
