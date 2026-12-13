import { Lockup, Mark, IcArrow } from './brand'
import { LangInline, LangSwitch, useT } from './i18n/server'

/* ============================================================ nav */
export const Nav = () => {
  const tr = useT()
  return (
    <div class="nav-wrap" id="nav-wrap">
      <nav class="nav" aria-label={tr('land.nav_aria')}>
        <a class="nav__brand" href="/" aria-label={tr('land.nav_home')}>
          <Mark size={22} draw title="Edusion" />
          <span class="wordmark" aria-hidden="true">
            Edusion
          </span>
        </a>
        <div class="nav__links" id="nav-links">
          <a class="nav__link" href="#how" data-nav="how" data-nav-also="compress">
            {tr('land.nav_how')}
          </a>
          <a class="nav__link" href="#brief" data-nav="brief">
            {tr('land.nav_product')}
          </a>
          <a class="nav__link" href="#tools" data-nav="tools">
            {tr('land.nav_tools')}
          </a>
          <a class="nav__link" href="#cases" data-nav="cases">
            {tr('land.nav_cases')}
          </a>
          <a class="nav__link" href="#about" data-nav="about">
            {tr('land.nav_about')}
          </a>
        </div>
        <div class="nav__cta">
          <LangSwitch class="lang-switch--quiet" />
          <a class="btn btn--sm btn-primary nav__btn" href="/app">
            {tr('land.nav_cta')}
          </a>
        </div>
      </nav>
    </div>
  )
}

/* ============================================================ rings */
export const Rings = ({
  count = 5,
  base = 150,
  step = 96,
  size = 1200
}: {
  count?: number
  base?: number
  step?: number
  size?: number
}) => (
  <svg class="rings" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
    {Array.from({ length: count }).map((_, i) => (
      <circle cx={size / 2} cy={size / 2} r={base + i * step} />
    ))}
  </svg>
)

/* ============================================================ footer */
/* Drawn inline: Windows can't render the 🇮🇳 flag emoji. */
/* India's flag as inline SVG (Windows has no flag emoji). Also used by the credit in the app's notes sidebar */
export const IndiaFlag = ({ class: cls = 'footer__flag', width = 20, height = 14 }: { class?: string; width?: number; height?: number }) => (
  <svg class={cls} viewBox="0 0 24 16" width={width} height={height} role="img" aria-label="India">
    <rect width="24" height="16" rx="2.5" fill="#fff" />
    <path d="M0 2.5A2.5 2.5 0 0 1 2.5 0h19A2.5 2.5 0 0 1 24 2.5v2.83H0Z" fill="#FF9933" />
    <path d="M0 10.67h24v2.83A2.5 2.5 0 0 1 21.5 16h-19A2.5 2.5 0 0 1 0 13.5Z" fill="#138808" />
    <circle cx="12" cy="8" r="2.1" fill="none" stroke="#000080" stroke-width="0.6" />
    <circle cx="12" cy="8" r="0.5" fill="#000080" />
  </svg>
)

export const Footer = () => {
  const tr = useT()
  return (
    <footer class="footer dark-band">
      <div class="shell">
        <div class="footer__top">
          <div>
            <Lockup size={24} />
            <p class="footer__note">{tr('land.footer_note')}</p>
          </div>
          <div>
            <h4>{tr('land.footer_product')}</h4>
            <ul>
              <li>
                <a href="#brief">{tr('land.footer_brief')}</a>
              </li>
              <li>
                <a href="#tools">{tr('land.footer_flashcards')}</a>
              </li>
              <li>
                <a href="#tools">{tr('land.footer_quiz')}</a>
              </li>
              <li>
                <a href="#tools">{tr('land.footer_mindmap')}</a>
              </li>
              <li>
                <a href="#tools">{tr('land.footer_chat')}</a>
              </li>
            </ul>
          </div>
          <div>
            <h4>{tr('land.footer_sources')}</h4>
            <ul>
              <li>
                <a href="#sources">{tr('land.footer_pdf_docx')}</a>
              </li>
              <li>
                <a href="#sources">{tr('land.footer_images')}</a>
              </li>
              <li>
                <a href="#sources">{tr('land.footer_yt')}</a>
              </li>
              <li>
                <a href="#sources">{tr('land.footer_pasted')}</a>
              </li>
            </ul>
          </div>
          <div>
            <h4>{tr('land.footer_company')}</h4>
            <ul>
              <li>
                <a href="#how">{tr('land.footer_how')}</a>
              </li>
              <li>
                <a href="#cases">{tr('land.footer_cases')}</a>
              </li>
              <li>
                <a href="#about">{tr('land.footer_about')}</a>
              </li>
              <li>
                <a href="/app">{tr('land.footer_workspace')}</a>
              </li>
            </ul>
          </div>
        </div>
        <div class="footer__bottom">
          <span>{tr('land.footer_copy', { year: String(new Date().getFullYear()) })}</span>
          <a class="footer__made" href="#about">
            {tr('land.footer_made')
              .split(/(\{heart\}|\{flag\})/)
              .map((part) =>
                part === '{heart}' ? (
                  <img class="footer__heart" src="/static/emoji/red-heart.webp" alt={tr('land.footer_love')} width={16} height={16} />
                ) : part === '{flag}' ? (
                  <IndiaFlag />
                ) : (
                  part
                )
              )}
          </a>
          <LangInline />
        </div>
      </div>
    </footer>
  )
}

/* ============================================================ CTA band */
export const CtaBand = () => {
  const tr = useT()
  return (
    <section class="cta-band dark-band" aria-labelledby="cta-h">
      <div class="cta-band__glow" aria-hidden="true"></div>
      <div class="clouds" aria-hidden="true"></div>
      <Rings count={6} base={120} step={110} size={1400} />
      <div class="shell">
        <div class="cta-band__inner">
          <span data-reveal>
            <Lockup size={26} />
          </span>
          <h2 id="cta-h" class="display grad-text" data-reveal style="--rd:80ms">
            {tr('land.cta_h_1')}
            <br />
            <em>{tr('land.cta_h_2')}</em>
          </h2>
          <p data-reveal style="--rd:160ms">
            {tr('land.cta_p')}
          </p>
          <div
            class="cta-band__acts"
            style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;--rd:220ms"
            data-reveal
          >
            <a class="btn btn-primary btn-arrow" href="/app">
              {tr('land.cta_create')}
              <IcArrow class="arrow" width="15" height="15" />
              <span class="kbd">⏎</span>
            </a>
            <a class="btn btn--ghost" href="#how">
              {tr('land.cta_see_how')}
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}
