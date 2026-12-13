/* ============================================================
   EDUSION: brand primitives
   The mark is drawn as geometry, not type (no <text>, so it renders the same everywhere):
   · an italic, monoline E: one stroke for the spine (top arm, slanted stem, bottom arm)
     with softly brushed terminals, plus a separate middle bar
   · one orbital ring, tilted -30deg, passing behind the E
   · a 4-point spark just off the tip of the top arm
   One colour (currentColor) except the spark, which takes the accent.
   ============================================================ */

// E spine: top arm, slanted stem, bottom arm (one stroke, rounded corners)
export const E_SPINE =
  'M21.4 9.0C19.6 8.6 16.6 8.5 14.6 8.7C13.5 8.8 12.9 9.5 12.8 10.4L11.3 21.4C11.1 22.8 11.8 23.6 13.1 23.6C15.6 23.6 18.0 23.3 20.0 22.4'

// E middle bar, a touch shorter than the arms
export const E_BAR = 'M12.1 16.1C14.0 16.0 16.0 15.9 17.8 15.6'

// 4-point spark, centered 23.9 / 8.5 (IcSpark recentres it)
export const SPARK =
  'M23.9 5.1C23.9 7.35 24.55 8.0 26.8 8.0C24.55 8.0 23.9 8.65 23.9 10.9C23.9 8.65 23.25 8.0 21.0 8.0C23.25 8.0 23.9 7.35 23.9 5.1Z'
// the same spark on the E mark, moved just off the tip of the top arm (centre 24.9 / 7.8).
// Real coordinates, not a transform attribute: the draw-in animation sets a CSS transform on it.
export const MARK_SPARK =
  'M24.9 4.4C24.9 6.65 25.55 7.3 27.8 7.3C25.55 7.3 24.9 7.95 24.9 10.2C24.9 7.95 24.25 7.3 22 7.3C24.25 7.3 24.9 6.65 24.9 4.4Z'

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
    <path class="e-stroke" d={E_SPINE} stroke-width={weight} />
    <path class="e-bar" d={E_BAR} stroke-width={weight} />
    <path class="spark" d={MARK_SPARK} />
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

/* favicon: the real mark, never a generic sparkle */
export const FAVICON = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#07080C"/><g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="16" cy="16" rx="13.4" ry="5.9" stroke-width="1.1" opacity=".5" transform="rotate(-30 16 16)"/><path d="${E_SPINE}" stroke-width="2.4"/><path d="${E_BAR}" stroke-width="2.4"/></g><path d="${MARK_SPARK}" fill="#fff"/></svg>`
)}`

/* ============================================================ icons
   One rounded set: Lucide (ISC licence, https://lucide.dev), 24px grid, round caps and joins.
   Drawn at stroke 1.75 for a calmer, iOS-like weight. Paths are copied in here; no icon font,
   nothing loaded at runtime. The same table feeds the JSX components and the <Sprite/> that
   app.js uses (<svg><use href="#i-name"/></svg>), so server and browser icons always match. */
export const ICON_PATHS = {
  'file-text': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  youtube: '<path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17"/><path d="m10 15 5-3-5-3z"/>',
  type: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  network: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"/><path d="M12 12V8"/>',
  'circle-help': '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  'clipboard-list': '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  'message-circle': '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  'arrow-up': '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  'circle-play': '<circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/>',
  'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  'rotate-cw': '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  'triangle-alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  'circle-alert': '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  'panel-left': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
  'panel-right': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  'pin-off': '<path d="M12 17v5"/><path d="M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89"/><path d="m2 2 20 20"/><path d="M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  'square-pen': '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  house: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  'log-out': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  'person-standing': '<circle cx="12" cy="5" r="1"/><path d="m9 20 3-6 3 6"/><path d="m6 8 6 2 6-2"/><path d="M12 10v4"/>',
  menu: '<path d="M4 12h16"/><path d="M4 6h16"/><path d="M4 18h16"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  'chevron-left': '<path d="m15 18-6-6 6-6"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  ellipsis: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  'volume-2': '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
  'bell-off': '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742"/><path d="m2 2 20 20"/><path d="M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  'minimize-2': '<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/>',
  'zoom-in': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/><path d="M11 8v6"/><path d="M8 11h6"/>',
  'zoom-out': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/><path d="M8 11h6"/>',
  list: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  'clipboard-paste': '<path d="M11 14h10"/><path d="M16 4h2a2 2 0 0 1 2 2v1.344"/><path d="m17 18 4-4-4-4"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 1.793-1.113"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
  meh: '<circle cx="12" cy="12" r="10"/><path d="M8 15h8"/><path d="M9 9h.01"/><path d="M15 9h.01"/>',
  send: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  /* My notes (notes.js) */
  'notebook-pen': '<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/><path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/><path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>',
  'list-checks': '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  'list-ordered': '<path d="M10 12h11"/><path d="M10 18h11"/><path d="M10 6h11"/><path d="M4 10h2"/><path d="M4 6h1v4"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>',
  'text-quote': '<path d="M17 6H3"/><path d="M21 12H8"/><path d="M21 18H8"/><path d="M3 12v6"/>',
  code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  minus: '<path d="M5 12h14"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>'
} as const
export type IconName = keyof typeof ICON_PATHS

/** <Icon name="check" width="20" height="20" />: a stroke icon, hidden from screen readers */
export const Icon = ({ name, children: _children, ...rest }: { name: IconName; [k: string]: any }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
    {...rest}
  >
    <g dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] }} />
  </svg>
)
const ic = (name: IconName) => (p: any) => <Icon name={name} {...p} />

/** Hidden <symbol> sheet for the icons app.js draws (toasts, sources, empty states, controls). */
export const SPRITE_ICONS: IconName[] = ['play', 'bell', 'bell-off', 'rotate-ccw', 'file-text', 'file', 'image', 'youtube', 'type', 'copy', 'network', 'circle-help', 'clipboard-list', 'message-circle', 'circle-check', 'circle-alert', 'triangle-alert', 'x', 'pin', 'pin-off', 'trash', 'volume-2', 'rotate-cw', 'chevron-left', 'chevron-right', 'arrow-right', 'zoom-in', 'zoom-out', 'inbox', 'list', 'check', 'plus', 'meh', 'notebook-pen', 'list-checks', 'list-ordered', 'text-quote', 'code', 'minus', 'download', 'ellipsis', 'panel-right']
export const Sprite = () => (
  <svg width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false">
    {SPRITE_ICONS.map((n) => (
      <symbol id={`i-${n}`} viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: ICON_PATHS[n] }} />
    ))}
  </svg>
)

export const IcPdf = ic('file')
export const IcImage = ic('image')
export const IcYouTube = ic('youtube')
export const IcText = ic('type')
export const IcDoc = ic('file-text')
export const IcBrief = ic('file-text')
export const IcCards = ic('copy')
export const IcMap = ic('network')
export const IcQuiz = ic('circle-help')
export const IcReport = ic('clipboard-list')
export const IcChat = ic('message-circle')
export const IcArrow = ic('arrow-right')
export const IcArrowLeft = ic('arrow-left')
export const IcPlay = ic('circle-play')
export const IcReplay = ic('rotate-ccw')
export const IcSend = ic('send')
export const IcPlus = ic('plus')
export const IcX = ic('x')
export const IcSpark = (p: any) => (
  <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" {...p}>
    <path d={SPARK} transform="translate(-7.9 7.5)" />
  </svg>
)
export const IcCompress = ic('minimize-2')
export const IcWarn = ic('triangle-alert')
export const IcCheck = ic('check')
export const IcLink = ic('link')
export const IcUpload = ic('upload')
export const IcSidebar = ic('panel-left')
export const IcFolder = ic('folder')
export const IcPin = ic('pin')
export const IcTrash = ic('trash')

/* navigation icons (workspace top bar, sidebar, account menu) */
export const IcPenSquare = ic('square-pen')
export const IcSearch = ic('search')
export const IcHome = ic('house')
export const IcLogOut = ic('log-out')
export const IcPerson = ic('person-standing')
export const IcMenu = ic('menu')
export const IcChevron = ic('chevron-right')
export const IcChevronDown = ic('chevron-down')
export const IcMore = ic('ellipsis')
export const IcGlobe2 = ic('globe')
