import { jsxRenderer } from 'hono/jsx-renderer'
import { FAVICON } from './brand'
import { DEFAULT_LANG, LANG_META, clientStrings, intlLocale, isLang, t, type Lang } from './i18n'

// every page gets these namespaces in the browser; pages add more with the `i18n` render prop
const BASE_NS = ['common', 'lang', 'err', 'a11y']
const DEVANAGARI_FONT = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap'

/* JSON in a non-executing <script> block (CSP allows it). Escape "<" so no string can close the tag. */
const jsonBlock = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

export const renderer = jsxRenderer(({ children, Layout, ...props }, c) => {
  const p = props as {
    title?: string
    description?: string
    css?: string[]
    js?: string[]
    i18n?: string[]
    bodyClass?: string
    /** page may show Devanagari content in any interface language (e.g. a Hindi brief on /app) */
    devaFont?: boolean
  }
  const raw = c.get('lang' as never) as unknown
  const lang: Lang = isLang(raw) ? raw : DEFAULT_LANG
  const title = p.title ?? t(lang, 'meta.title')
  const description = p.description ?? t(lang, 'meta.description')
  const i18nData = {
    lang,
    locale: intlLocale(lang),
    speech: LANG_META[lang].speech,
    names: Object.fromEntries(Object.entries(LANG_META).map(([code, m]) => [code, m.native])),
    strings: clientStrings(lang, [...BASE_NS, ...(p.i18n ?? [])])
  }

  return (
    <html lang={lang} data-script={LANG_META[lang].script}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <meta name="theme-color" content="#f4f5f7" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:type" content="website" />
        <link rel="icon" href={FAVICON} type="image/svg+xml" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
        <link rel="stylesheet" href="/static/base.css?v=20261005f" />
        {/* Devanagari pages: Noto Sans Devanagari as a fallback after the site fonts, so Latin text looks the same. Its unicode-range subsets mean font files only download when Devanagari text is on the page. */}
        {(LANG_META[lang].script === 'deva' || p.devaFont) && <link rel="stylesheet" href={DEVANAGARI_FONT} />}
        {(p.css ?? []).map((href) => (
          <link rel="stylesheet" href={href} />
        ))}
        {/* accessibility widget: loaded last so its overrides win; the script runs before first paint to apply saved settings */}
        <link rel="stylesheet" href="/static/a11y.css?v=20261005f" />
        <script type="application/json" id="edusion-i18n" dangerouslySetInnerHTML={{ __html: jsonBlock(i18nData) }}></script>
        <script src="/static/i18n.js?v=20261005f"></script>
        <script src="/static/a11y.js?v=20261005f"></script>
        {/* spring/sheet helpers + the low-end "lite" class, before first paint */}
        <script src="/static/motion.js?v=20261005f"></script>
      </head>
      <body class={p.bodyClass ?? ''}>
        <a class="skip-link" href="#main">
          {t(lang, 'common.skip')}
        </a>
        {children}
        {(p.js ?? []).map((src) => (
          <script src={src} defer></script>
        ))}
      </body>
    </html>
  )
})
