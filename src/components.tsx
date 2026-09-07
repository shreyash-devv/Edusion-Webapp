import { Lockup, Mark, IcArrow } from './brand'

/* ============================================================ nav */
export const Nav = () => (
  <div class="nav-wrap" id="nav-wrap">
    <nav class="nav" aria-label="Primary">
      <a class="nav__brand" href="/" aria-label="Edusion home">
        <Mark size={22} draw title="Edusion" />
        <span class="wordmark" aria-hidden="true">
          Edusion
        </span>
      </a>
      <div class="nav__links" id="nav-links">
        <span class="nav__indicator" id="nav-indicator" aria-hidden="true"></span>
        <a class="nav__link" href="#brief" data-nav="brief">
          Product
        </a>
        <a class="nav__link" href="#how" data-nav="how">
          How it works
        </a>
        <a class="nav__link" href="#tools" data-nav="tools">
          Tools
        </a>
        <a class="nav__link" href="#cases" data-nav="cases">
          Use cases
        </a>
        <a class="nav__link" href="#about" data-nav="about">
          About
        </a>
      </div>
      <div class="nav__cta">
        <a class="nav__ghost" href="#how" data-scrollto="how">
          See demo
        </a>
        <a class="btn btn--sm" href="/app">
          Create Knowledge Brief
        </a>
      </div>
    </nav>
  </div>
)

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
export const Footer = () => (
  <footer class="footer dark-band">
    <div class="shell">
      <div class="footer__top">
        <div>
          <Lockup size={24} />
          <p class="footer__note">
            Knowledge, compressed. Sources stay where you put them — the brief is an aid, not a replacement.
          </p>
        </div>
        <div>
          <h4>Product</h4>
          <ul>
            <li>
              <a href="#brief">Knowledge brief</a>
            </li>
            <li>
              <a href="#tools">Flashcards</a>
            </li>
            <li>
              <a href="#tools">Quiz</a>
            </li>
            <li>
              <a href="#tools">Mind map</a>
            </li>
            <li>
              <a href="#tools">Grounded chat</a>
            </li>
          </ul>
        </div>
        <div>
          <h4>Sources</h4>
          <ul>
            <li>
              <a href="#sources">PDF &amp; DOCX</a>
            </li>
            <li>
              <a href="#sources">Images &amp; OCR</a>
            </li>
            <li>
              <a href="#sources">YouTube transcripts</a>
            </li>
            <li>
              <a href="#sources">Pasted text</a>
            </li>
          </ul>
        </div>
        <div>
          <h4>Company</h4>
          <ul>
            <li>
              <a href="#how">How it works</a>
            </li>
            <li>
              <a href="#cases">Use cases</a>
            </li>
            <li>
              <a href="#about">About Edusion</a>
            </li>
            <li>
              <a href="/app">Open workspace</a>
            </li>
          </ul>
        </div>
      </div>
      <div class="footer__bottom">
        <span>© {new Date().getFullYear()} Edusion</span>
        <span>Built for people who read the sources.</span>
      </div>
    </div>
  </footer>
)

/* ============================================================ CTA band */
export const CtaBand = () => (
  <section class="cta-band dark-band" aria-labelledby="cta-h">
    <div class="cta-band__glow" aria-hidden="true"></div>
    <Rings count={6} base={120} step={110} size={1400} />
    <div class="shell">
      <div class="cta-band__inner">
        <span data-reveal>
          <Lockup size={26} />
        </span>
        <h2 id="cta-h" class="display" data-reveal style="--rd:80ms">
          Bring the sources.
          <br />
          <em>Leave with the knowledge.</em>
        </h2>
        <p data-reveal style="--rd:160ms">
          Four files and a lecture link is enough. The brief takes about forty seconds.
        </p>
        <div
          class="cta-band__acts"
          style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;--rd:220ms"
          data-reveal
        >
          <a class="btn btn--invert" href="/app">
            Create Knowledge Brief
            <IcArrow class="arrow" width="15" height="15" />
            <span class="kbd">⏎</span>
          </a>
          <a class="btn btn--ghost" href="#how">
            See how it works
          </a>
        </div>
      </div>
    </div>
  </section>
)
