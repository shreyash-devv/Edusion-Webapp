/* ============================================================
   EDUSION — brand primitives
   The mark is reconstructed as geometry, not decoration:
   · two overlapping elliptical strokes forming a calligraphic S
   · a swell stroke on the mid-diagonal for pen contrast
   · one orbital ring, tilted -30deg, passing behind the S
   · a 4-point spark at the upper-right inner curve
   ============================================================ */

// S spine — the sculpted stroke
export const S_SPINE =
  'M21.3 10.2C19.7 8.0 16.6 7.4 14.1 8.7C11.4 10.1 10.9 13.2 13.2 15.0C14.6 16.2 17.4 16.6 18.8 17.8C21.1 19.6 20.6 22.8 17.9 24.1C15.4 25.4 12.3 24.8 10.7 22.6'

// pen swell across the middle transition
export const S_SWELL = 'M13.4 15.15C14.8 16.3 17.2 16.7 18.6 17.65'

// 4-point spark, centered 23.9 / 8.5
export const SPARK =
  'M23.9 5.1C23.9 7.35 24.55 8.0 26.8 8.0C24.55 8.0 23.9 8.65 23.9 10.9C23.9 8.65 23.25 8.0 21.0 8.0C23.25 8.0 23.9 7.35 23.9 5.1Z'

type MarkProps = {
  size?: number
  className?: string
  draw?: boolean
  weight?: number
  showRing?: boolean
  title?: string
}

export const Mark = ({
  size = 24,
  className = '',
  draw = false,
  weight = 2.15,
  showRing = true,
  title
}: MarkProps) => (
  <svg
    class={`mark ${draw ? 'logo-draw' : ''} ${className}`}
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    role={title ? 'img' : 'presentation'}
    aria-label={title}
    aria-hidden={title ? undefined : 'true'}
  >
    {showRing && (
      <ellipse
        class="ring"
        cx="16"
        cy="16"
        rx="13.4"
        ry="5.9"
        stroke-width={weight * 0.52}
        transform="rotate(-30 16 16)"
      />
    )}
    <path class="s-stroke" d={S_SPINE} stroke-width={weight} />
    <path class="s-swell" d={S_SWELL} stroke-width={weight * 1.62} />
    <path class="spark" d={SPARK} />
  </svg>
)

export const Lockup = ({
  size = 22,
  draw = false,
  className = ''
}: {
  size?: number
  draw?: boolean
  className?: string
}) => (
  <span class={`lockup ${className}`}>
    <Mark size={size} draw={draw} title="Edusion" />
    <span class="wordmark" aria-hidden="true">
      Edusion
    </span>
  </span>
)

/* favicon — the real mark, never a generic sparkle */
export const FAVICON = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#07080C"/><g fill="none" stroke="#fff" stroke-linecap="round"><ellipse cx="16" cy="16" rx="13.4" ry="5.9" stroke-width="1.1" opacity=".5" transform="rotate(-30 16 16)"/><path d="${S_SPINE}" stroke-width="2.15"/><path d="${S_SWELL}" stroke-width="3.5"/></g><path d="${SPARK}" fill="#fff"/></svg>`
)}`

/* ============================================================ icons */
const I = ({ children, ...rest }: any) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    {...rest}
  >
    {children}
  </svg>
)

export const IcPdf = (p: any) => (
  <I {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
    <path d="M9 13h2.2a1.3 1.3 0 0 1 0 2.6H9V13zm0 5v-2.4" />
  </I>
)
export const IcImage = (p: any) => (
  <I {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="8.5" cy="9.5" r="1.4" />
    <path d="M21 16l-4.6-4.6L7 20" />
  </I>
)
export const IcYouTube = (p: any) => (
  <I {...p}>
    <rect x="2" y="5" width="20" height="14" rx="4" />
    <path d="M11 9.4l4 2.6-4 2.6z" fill="currentColor" stroke="none" />
  </I>
)
export const IcText = (p: any) => (
  <I {...p}>
    <path d="M4 6h16M4 11h16M4 16h11M4 21h7" />
  </I>
)
export const IcDoc = (p: any) => (
  <I {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M9 13h6M9 17h4" />
  </I>
)
export const IcCards = (p: any) => (
  <I {...p}>
    <rect x="3" y="7" width="13" height="13" rx="2" />
    <path d="M8 7V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
  </I>
)
export const IcMap = (p: any) => (
  <I {...p}>
    <circle cx="6" cy="6" r="2.4" />
    <circle cx="18" cy="10" r="2.4" />
    <circle cx="8" cy="18" r="2.4" />
    <path d="M8.2 7.1L15.7 9M7 15.7l.7-7.3M15.9 11.6L10 16.6" />
  </I>
)
export const IcQuiz = (p: any) => (
  <I {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.4 9.2a2.7 2.7 0 1 1 3.9 2.5c-.8.5-1.3 1-1.3 2" />
    <path d="M12 17.2h.01" stroke-width="2.2" />
  </I>
)
export const IcChat = (p: any) => (
  <I {...p}>
    <path d="M21 12a8 8 0 0 1-8 8H8l-4 3 1-4.6A8 8 0 0 1 13 4a8 8 0 0 1 8 8z" />
  </I>
)
export const IcArrow = (p: any) => (
  <I {...p}>
    <path d="M4 12h15M13 6l6 6-6 6" />
  </I>
)
export const IcArrowLeft = (p: any) => (
  <I {...p}>
    <path d="M20 12H5M11 18l-6-6 6-6" />
  </I>
)
export const IcPlay = (p: any) => (
  <I {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M10.2 9l4.6 3-4.6 3z" fill="currentColor" stroke="none" />
  </I>
)
export const IcReplay = (p: any) => (
  <I {...p}>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
    <path d="M3.2 4.6v4.2h4.2" />
  </I>
)
export const IcSend = (p: any) => (
  <I {...p} stroke-width="1.8">
    <path d="M5 12h13M12 5.5l6.5 6.5L12 18.5" />
  </I>
)
export const IcPlus = (p: any) => (
  <I {...p}>
    <path d="M12 5v14M5 12h14" />
  </I>
)
export const IcX = (p: any) => (
  <I {...p} stroke-width="1.9">
    <path d="M6 6l12 12M18 6L6 18" />
  </I>
)
export const IcSpark = (p: any) => (
  <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" {...p}>
    <path d={SPARK} transform="translate(-7.9 7.5)" />
  </svg>
)
export const IcCompress = (p: any) => (
  <I {...p}>
    <path d="M4 8V5h3M20 8V5h-3M4 16v3h3M20 16v3h-3" />
    <path d="M9 12h6" />
  </I>
)
export const IcWarn = (p: any) => (
  <I {...p}>
    <path d="M12 4l8.5 15H3.5z" />
    <path d="M12 10v4M12 17h.01" stroke-width="2" />
  </I>
)
export const IcCheck = (p: any) => (
  <I {...p} stroke-width="2">
    <path d="M4.5 12.5l5 5 10-11" />
  </I>
)
export const IcLink = (p: any) => (
  <I {...p}>
    <path d="M10 13.8a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2" />
    <path d="M14 10.2a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2" />
  </I>
)
export const IcUpload = (p: any) => (
  <I {...p}>
    <path d="M12 16V4M7.5 8.5L12 4l4.5 4.5" />
    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
  </I>
)
export const IcSidebar = (p: any) => (
  <I {...p}>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M9 3v18" />
  </I>
)
export const IcFolder = (p: any) => (
  <I {...p}>
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </I>
)
export const IcPin = (p: any) => (
  <I {...p}>
    <path d="M16 12l2 2v2l-5-1l-3 7l-1-1l3-7l-1-5l2-2" />
    <circle cx="15" cy="9" r="2" />
  </I>
)
export const IcTrash = (p: any) => (
  <I {...p}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </I>
)

