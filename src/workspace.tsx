import { Mark, Icon, Sprite, IcSend, IcPlus, IcLink, IcSidebar, IcMenu, IcPenSquare, IcSearch, IcHome, IcLogOut, IcPerson, IcChevronDown, IcX, type IconName } from './brand'
import type { AuthUser } from './types/models'
import { IcGlobe, LangOptions, useT } from './i18n/server'
import { LANG_META } from './i18n'
import { IndiaFlag } from './components'
import { TOOLS, GROUPS, GROUP_AT, BADGE_KEY, type StudyTool } from './tools'

/* up to two letters for the avatar: first + last word of the name */
const initials = (name: string) => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean)
  const first = (w?: string) => Array.from(w || '')[0] || ''
  const letters = parts.length > 1 ? first(parts[0]) + first(parts[parts.length - 1]) : first(parts[0])
  return (letters || '?').toUpperCase()
}
/* first name for the greeting; empty when the account has no usable name (or only an email) */
const firstName = (name: string) => {
  const first = (name || '').trim().split(/\s+/)[0] || ''
  return first.includes('@') ? '' : first.slice(0, 40)
}

/* Fluent Emoji 3D (MIT, self-hosted in /static/emoji, see LICENSE there). Decoration by default:
   empty alt + aria-hidden. Pass alt only when the picture carries meaning on its own.
   app.js has the same helper (emo) for what it draws. */
export const Emo = ({ name, size = 24, alt = '', class: cls = '', id }: { name: string; size?: number; alt?: string; class?: string; id?: string }) => (
  <img class={`emo${cls ? ' ' + cls : ''}`} id={id} src={`/static/emoji/${name}.webp`} width={size} height={size} alt={alt} aria-hidden={alt ? undefined : 'true'} decoding="async" draggable={false} />
)

/* empty state for a study tab: one large icon, one short line */
const Empty = ({ icon, text }: { icon: IconName; text: string }) => (
  <div class="ws-zero ws-empty"><Icon name={icon} class="ws-empty__ic" width="44" height="44" stroke-width="1.5" /><p>{text}</p></div>
)

/* JSON in a non-executing <script> block (same as the renderer's): "<" escaped so no string can close the tag */
const jsonBlock = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

/* the tools in screen order: registry order, or group by group once there are enough to need headings */
const grouped = TOOLS.length >= GROUP_AT
const ORDERED: readonly StudyTool[] = grouped ? GROUPS.flatMap(([g]) => TOOLS.filter((t) => t.group === g)) : TOOLS

/* one study tool tile (src/tools.ts). The name is the label (+ badge); the line under it is the description.
   prefix keeps ids unique: the Study tools panel and the phone tool sheet each draw the grid */
const ToolTile = ({ tool, prefix, tip, i }: { tool: StudyTool; prefix: string; tip?: boolean; i: number }) => {
  const tr = useT()
  const label = tr(tool.label)
  const badge = tool.badge ? tr(BADGE_KEY[tool.badge]) : ''
  const soon = tool.badge === 'soon'
  return (
    <button
      class={`ws-tile${soon ? ' is-soon' : ''}`}
      type="button"
      data-tool={tool.id}
      data-label={badge ? `${label} · ${badge}` : label}
      data-tip={tip ? tr(tool.desc) : undefined}
      data-tip-align={tip ? (i % 2 ? 'end' : 'start') : undefined}
      style={`--tone: ${tool.tone}`}
      aria-label={badge ? `${label}, ${badge}` : label}
      aria-describedby={`${prefix}-d-${tool.id}`}
      aria-disabled={soon ? 'true' : undefined}
    >
      <span class="ws-tile__emo"><Emo name={tool.emoji} size={30} /></span>
      <span class="ws-tile__l">{label}</span>
      <span class="ws-tile__d" id={`${prefix}-d-${tool.id}`}>{tr(tool.desc)}</span>
      {tool.badge && <span class={`ws-tile__badge ws-tile__badge--${tool.badge}`} aria-hidden="true">{badge}</span>}
    </button>
  )
}
/* the tile grid: one group, or a heading per group (GROUP_AT tools or more) */
const ToolGrid = ({ prefix, labelledby, tip }: { prefix: string; labelledby: string; tip?: boolean }) => {
  const tr = useT()
  if (!grouped)
    return (
      <div class="ws-tiles" role="group" aria-labelledby={labelledby}>
        {ORDERED.map((tool, i) => <ToolTile tool={tool} prefix={prefix} tip={tip} i={i} />)}
      </div>
    )
  return (
    <div class="ws-tgroups">
      {GROUPS.map(([g, key]) => {
        const list = TOOLS.filter((t) => t.group === g)
        if (!list.length) return null
        return (
          <div class="ws-tgroup" role="group" aria-labelledby={`${prefix}-g-${g}`}>
            <h3 class="ws-tgroup__h" id={`${prefix}-g-${g}`}>{tr(key)}</h3>
            <div class="ws-tiles">{list.map((tool, i) => <ToolTile tool={tool} prefix={prefix} tip={tip} i={i} />)}</div>
          </div>
        )
      })}
    </div>
  )
}

/* tools whose panel is not just a host for app.js to fill */
const PANEL_BODY: Record<string, (tr: ReturnType<typeof useT>) => unknown> = {
  brief: () => <div id="brief-host"></div>,
  chat: (tr) => (
    <div class="ch-wrap"><div class="ch-log" id="ch-log" role="log" aria-live="off" aria-label={tr('app.conversation')}></div><div class="ch-sug" id="ch-sug"><button type="button" data-q={tr('app.sug_core_q')}>{tr('app.sug_core')}</button><button type="button" data-q={tr('app.sug_process_q')}>{tr('app.sug_process')}</button><button type="button" data-q={tr('app.sug_unc_q')}>{tr('app.sug_unc')}</button></div><form class="ch-form" id="ch-form"><input type="text" id="ch-input" placeholder={tr('app.ask_ph')} aria-label={tr('app.ask_label')} autocomplete="off"/><button class="icon-btn" type="submit" aria-label={tr('app.send')}><IcSend/></button></form></div>
  )
}

export const Workspace = ({ user }: { user: AuthUser }) => {
  const tr = useT()
  const account = tr('app.account_of', { name: user.name })
  const first = firstName(user.name)
  return (
  <div class="ws" id="ws" data-phase="zero" data-mview="learn">
    {/* sets data-layout / data-src / data-tools before first paint (phone, tablet or desk; folded side panels) */}
    <script src={"/static/ws-layout.js?v=20261005f"}></script>
    <Sprite />
    {/* the Edusion mark, cloned by app.js into the progress card's "Thinking" line */}
    <template id="gen-mark"><Mark size={18} /></template>
    <header class="ws-top" id="ws-top">
      <button class="ws-icon-btn ws-sidebar-toggle" id="ws-sidebar-toggle" type="button" aria-label={tr('app.notes_sidebar')} data-tip={tr('app.notes')} data-tip-align="start" aria-expanded="true" aria-controls="ws-history">
        <IcSidebar class="ws-ic ws-ic--desk" width="20" height="20" />
        <IcMenu class="ws-ic ws-ic--mob" width="22" height="22" />
      </button>
      <div class="ws-top__session"><strong id="ws-title">{tr('app.untitled')}</strong><span id="ws-sub">{tr('app.loading_ws')}</span></div>
      <div class="ws-top__right">
        <button class="ws-icon-btn" type="button" id="ws-new-note" aria-label={tr('app.new_note')} data-tip={tr('app.new_note')} data-tip-align="end"><IcPenSquare width="20" height="20" /></button>
        <button class="ws-icon-btn ws-a11y" type="button" data-a11y-open aria-label={tr('app.a11y_options')} aria-haspopup="dialog" aria-keyshortcuts="Alt+A" data-tip={tr('app.a11y_tip')} data-tip-align="end"><IcPerson width="21" height="21" /></button>
      </div>
    </header>

    {/* phones: Sources | Learn | Tools. Tools is the Study tools panel as a page of its own; Learn has a tool switcher pill */}
    <div class="ws-mseg" id="ws-mseg">
      <div class="seg ws-mseg__seg" role="tablist" aria-label={tr('app.mseg_label')}>
        <span class="seg__ind" aria-hidden="true"></span>
        <button type="button" role="tab" id="mseg-sources" data-view="sources" aria-selected="false" aria-controls="ws-src-pane" tabindex={-1}><span>{tr('app.sources')}</span><span class="ws-mseg__n" id="ws-mseg-n">0</span></button>
        <button type="button" role="tab" id="mseg-learn" data-view="learn" aria-selected="true" aria-controls="main" tabindex={0}><span>{tr('app.mseg_learn')}</span></button>
        <button type="button" role="tab" id="mseg-tools" data-view="tools" aria-selected="false" aria-controls="ws-tools-pane" tabindex={-1}><span>{tr('app.mseg_tools')}</span></button>
      </div>
    </div>

    <div class="ws-body" id="ws-body">
      {/* collapsed desktop sidebar: a thin icon rail that stays visible */}
      <nav class="ws-strip" id="ws-strip" aria-label={tr('app.notes_shortcuts')}>
        <a class="ws-strip__brand" href="/" aria-label={tr('common.home')} data-tip={tr('common.home')} data-tip-pos="right"><Mark size={24} /></a>
        <button class="ws-icon-btn" type="button" id="ws-strip-expand" aria-label={tr('app.open_sidebar')} aria-controls="ws-history" aria-expanded="false" data-tip={tr('app.open_sidebar')} data-tip-pos="right"><IcSidebar width="20" height="20" /></button>
        <button class="ws-icon-btn" type="button" id="ws-strip-search" aria-label={tr('app.search_notes')} data-tip={tr('app.search_notes')} data-tip-pos="right"><IcSearch width="19" height="19" /></button>
        <button class="ws-icon-btn" type="button" id="ws-strip-new" aria-label={tr('app.new_note')} data-tip={tr('app.new_note')} data-tip-pos="right"><IcPenSquare width="20" height="20" /></button>
        <button class="ws-avatar ws-strip__avatar" type="button" id="ws-strip-account" aria-label={account} aria-haspopup="menu" aria-expanded="false" aria-controls="ws-account-menu" data-tip={tr('app.account')} data-tip-pos="right">
          <span class="ws-avatar__circle" aria-hidden="true">{initials(user.name)}</span>
        </button>
      </nav>

      {/* ChatGPT-style notes sidebar: brand + search, history, account footer */}
      <aside class="ws-history" id="ws-history" aria-label={tr('app.notes')}>
        <div class="ws-history__top">
          <a class="ws-history__brand" href="/" aria-label={tr('common.home')}><Mark size={24} /><span class="wordmark" aria-hidden="true">Edusion</span></a>
        </div>
        <div class="ws-search" id="ws-search" role="search">
          <IcSearch class="ws-search__ic" width="16" height="16" />
          <input class="ws-search__input" id="ws-search-input" type="search" placeholder={tr('app.search_notes')} aria-label={tr('app.search_notes')} autocomplete="off" spellcheck={false} />
        </div>

        <div class="ws-history__scroll thin-scroll" id="ws-history-scroll">
          <p class="ws-history__empty ws-history__nomatch" id="ws-search-empty" hidden>{tr('app.no_match')}</p>
          <div class="ws-history__section" id="ws-pinned-section">
            <h2 class="ws-history__heading">{tr('app.pinned')}</h2>
            <div class="ws-history__list" id="ws-history-pinned"></div>
          </div>

          <div class="ws-history__section" id="ws-recents-section">
            <h2 class="ws-history__heading">{tr('app.recents')}</h2>
            <div class="ws-history__list" id="ws-history-recents"></div>
          </div>
        </div>

        {/* quiet credit above the account row; links to the About section that names them */}
        <a class="ws-madeby" href="/#about">
          {tr('land.footer_made')
            .split(/(\{heart\}|\{flag\})/)
            .map((part) =>
              part === '{heart}' ? (
                <img class="ws-madeby__heart" src="/static/emoji/red-heart.webp" alt={tr('land.footer_love')} width={13} height={13} decoding="async" />
              ) : part === '{flag}' ? (
                <IndiaFlag class="ws-madeby__flag" width={16} height={11} />
              ) : (
                part
              )
            )}
        </a>
        <div class="ws-history__foot">
          <button class="ws-avatar" type="button" id="ws-account-btn" aria-label={account} aria-haspopup="menu" aria-expanded="false" aria-controls="ws-account-menu" data-tip={tr('app.account')} data-tip-align="start" data-tip-pos="top">
            <span class="ws-avatar__circle" aria-hidden="true">{initials(user.name)}</span>
          </button>
          <button class="ws-pill btn-primary" type="button" id="ws-history-new-btn"><IcPenSquare width="17" height="17" /><span>{tr('app.new_note')}</span></button>
        </div>
      </aside>

      <div class="ws-history-backdrop" id="ws-history-backdrop" aria-hidden="true"></div>

      {/* Sources: one add button, the list, and the brief button pinned at the bottom. Folds to an icon rail */}
      <section class="ws-pane ws-pane--src" id="ws-src-pane" aria-labelledby="ws-sources-h">
        <div class="ws-pane__card">
          <div class="ws-pane__head">
            <h2 class="ws-pane__h" id="ws-sources-h" tabindex={-1}><span class="ws-pane__t">{tr('app.sources')}</span><span class="ws-pane__count" id="ws-count">0</span></h2>
            <button class="ws-icon-btn ws-pane__toggle" type="button" id="ws-src-toggle" aria-expanded="true" aria-controls="ws-src-main" aria-label={tr('app.collapse_sources')} data-tip={tr('app.collapse_sources')} data-tip-align="end" data-open-label={tr('app.collapse_sources')} data-closed-label={tr('app.expand_sources')}><IcSidebar width="19" height="19" /></button>
          </div>
          <div class="ws-pane__main" id="ws-src-main">
            <button class="ws-addbtn" type="button" id="ws-add-open" aria-haspopup="dialog" aria-controls="ws-add" data-tip={tr('app.add_sources')} data-tip-pos="right"><IcPlus width="18" height="18" /><span class="ws-addbtn__l">{tr('app.add_sources')}</span></button>
            <div class="ws-pane__scroll thin-scroll">
              <div class="ws-sources" id="ws-sources"></div>
              <div class="ws-src-empty" id="ws-rail-empty">
                <Emo name="books" size={56} class="ws-src-empty__emo" />
                <p class="ws-src-empty__h grad-text">{tr('app.src_empty_h')}</p>
                <p class="ws-src-empty__p">{tr('app.drop_tip')}</p>
              </div>
            </div>
            <div class="ws-generate">
              <button class="ws-gen-btn btn-primary" type="button" id="ws-gen" disabled data-tip={tr('app.make_brief')} data-tip-pos="right"><Icon name="sparkles" class="ws-gen-btn__ic" width="18" height="18" /><span class="ws-gen-btn__l" id="ws-gen-label">{tr('app.make_brief')}</span></button>
              <small id="ws-gen-note">{tr('app.need_source')}</small>
            </div>
          </div>
        </div>
      </section>

      <main class="ws-main" id="main" tabindex={-1}>
        <h1 class="sr-only" id="ws-h1">{tr('app.ws_h1')}</h1>
        {/* phones: iOS large title; it folds into the top bar as you scroll (app.js). Visual only: the h1 above names the page */}
        <div class="ws-ltitle" id="ws-ltitle" aria-hidden="true"><span class="ws-ltitle__t" id="ws-ltitle-t">{tr('app.untitled')}</span><span class="ws-ltitle__s" id="ws-ltitle-s"></span></div>
        {/* phones, once a brief exists: the tool on screen; tapping it opens the tool sheet (built from the same registry) */}
        <div class="ws-switch" id="ws-switch">
          <button class="ws-switch__btn" type="button" id="ws-switch-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="ws-toolsheet" aria-label={tr('app.tool_switch', { tool: tr(TOOLS[0].label) })}>
            <Emo name={TOOLS[0].emoji} size={22} id="ws-switch-emo" />
            <span class="ws-switch__l" id="ws-switch-l">{tr(TOOLS[0].label)}</span>
            <IcChevronDown class="ws-switch__chev" width="16" height="16" />
          </button>
        </div>
        <div class="ws-panels">
          <section class="ws-panel" data-on="" data-panel-state="zero" id="ws-zero">
            <div class="ws-zero"><div class="ws-zero__inner">
              {/* time-of-day greeting: the server writes a neutral line; greet.js swaps in one (and the emoji) for the visitor's own clock before first paint */}
              <div class="ws-greet" id="ws-greet">
                <Emo name="wave" size={72} class="ws-greet__emo" id="ws-greet-emo" />
                <h2 class="ws-greet__h grad-text" id="ws-greet-h" data-name={first}>{first ? tr('app.greet_fallback', { name: first }) : tr('app.greet_fallback_anon')}</h2>
                <script src={"/static/greet.js?v=20261005f"}></script>
                <p class="ws-greet__sub" id="ws-greet-sub">{tr('app.no_sources')}</p>
              </div>
              <p class="ws-zero__lead" id="ws-zero-lead">{tr('app.src_empty_p')}</p>
              {/* phones: the sources panel is a separate view, so the brief button also sits here once there are sources */}
              <div class="ws-zero-cta" id="ws-zero-cta" hidden>
                <button class="ws-gen-btn btn-primary" type="button" id="ws-zero-gen" disabled><Icon name="sparkles" class="ws-gen-btn__ic" width="18" height="18" /><span id="ws-zero-gen-label">{tr('app.make_brief')}</span></button>
              </div>
              {/* quick starts: each opens an existing way to add a source */}
              <div class="ws-chips" role="group" aria-label={tr('app.chips_label')}>
                <button class="ws-chip" type="button" id="ws-zero-pick"><Icon name="upload" class="ws-chip__ic" width="16" height="16" />{tr('app.chip_upload')}</button>
                <button class="ws-chip" type="button" data-quick="yt"><Icon name="youtube" class="ws-chip__ic" width="16" height="16" />{tr('app.chip_yt')}</button>
                <button class="ws-chip" type="button" data-quick="paste"><Icon name="clipboard-paste" class="ws-chip__ic" width="16" height="16" />{tr('app.chip_paste')}</button>
                <button class="ws-chip" type="button" data-quick="photo"><Icon name="camera" class="ws-chip__ic" width="16" height="16" />{tr('app.chip_photo')}</button>
                <input type="file" id="ws-photo" hidden accept="image/jpeg,image/png,image/webp" capture="environment" />
              </div>
              <div class="ws-resume" id="ws-resume" hidden>
                <h3 class="ws-resume__h">{tr('app.resume_h')}</h3>
                <ul class="ws-resume__list" id="ws-resume-list"></ul>
              </div>
              <p class="ws-zero__hint">{tr('app.zero_hint')}</p>
            </div></div>
          </section>
          {/* brief being written: app.js draws the progress card (steps, timer, preview, tips; failure + Retry) into the host */}
          <section class="ws-panel" data-panel-state="working" id="ws-working" aria-busy="true"><div class="gen-host" id="ws-gen-host"></div></section>
          {/* one panel per tool (src/tools.ts); brief and chat have their own markup, the rest a host app.js fills */}
          {TOOLS.filter((t) => t.badge !== 'soon').map((t) => (
            <section class={`ws-panel ws-panel--${t.id}`} data-panel-state="ready" id={`panel-${t.id}`} aria-label={tr(t.label)}>
              {PANEL_BODY[t.id]?.(tr) ?? (
                <div class={t.host || 'tool-wrap'} id={`${t.id}-host`}>
                  {t.zeroIcon && t.zeroText && <Empty icon={t.zeroIcon} text={tr(t.zeroText)} />}
                </div>
              )}
            </section>
          ))}
        </div>
        {/* once a brief exists: ask about the sources from any tool (opens Chat with the question). Phones pin it to the bottom */}
        <form class="ws-ask" id="ws-ask" hidden>
          <input type="text" id="ws-ask-input" placeholder={tr('app.ask_ph')} aria-label={tr('app.ask_label')} aria-describedby="ws-ask-n" autocomplete="off" />
          <span class="ws-ask__n" id="ws-ask-n"></span>
          <button class="ws-ask__go" type="submit" aria-label={tr('app.send')}><IcSend width="18" height="18" /></button>
        </form>
      </main>

      {/* Study tools: a tile per tool, then what has been made so far. Folds to an icon rail */}
      <section class="ws-pane ws-pane--tools" id="ws-tools-pane" aria-labelledby="ws-tools-h">
        <div class="ws-pane__card">
          <div class="ws-pane__head">
            <h2 class="ws-pane__h" id="ws-tools-h"><span class="ws-pane__t">{tr('app.tools')}</span></h2>
            <button class="ws-icon-btn ws-pane__toggle" type="button" id="ws-tools-toggle" aria-expanded="true" aria-controls="ws-tools-main" aria-label={tr('app.collapse_tools')} data-tip={tr('app.collapse_tools')} data-tip-align="end" data-open-label={tr('app.collapse_tools')} data-closed-label={tr('app.expand_tools')}><Icon name="panel-right" width="19" height="19" /></button>
          </div>
          <div class="ws-pane__main" id="ws-tools-main">
            <p class="ws-tools__hint" id="ws-tools-hint">{tr('app.tools_hint')}</p>
            {/* tiles + what has been made scroll together, so any number of tools fits */}
            <div class="ws-tools__scroll thin-scroll">
              <ToolGrid prefix="ws-tile" labelledby="ws-tools-h" tip />
              <div class="ws-made">
                <h3 class="ws-made__h">{tr('app.made_h')}</h3>
                <ul class="ws-made__list" id="ws-made-list"></ul>
                <div class="ws-made__empty" id="ws-made-empty"><Emo name="seedling" size={40} /><p>{tr('app.made_empty')}</p></div>
              </div>
            </div>
          </div>
        </div>
      </section>
      {/* tablet: a side panel opened over the page dims the rest; a click outside closes it */}
      <div class="ws-pane-scrim" id="ws-pane-scrim" hidden></div>
    </div>

    {/* add sources: a centred dialog on wider screens, a bottom sheet on phones */}
    <div class="ws-sheet-scrim" id="ws-add-scrim" hidden></div>
    <div class="ws-addsheet" id="ws-add" role="dialog" aria-modal="true" aria-labelledby="ws-add-h" hidden>
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="ws-addsheet__head">
        <button class="ws-icon-btn ws-addsheet__back" type="button" id="ws-add-back" aria-label={tr('app.back')} hidden><Icon name="chevron-left" width="21" height="21" /></button>
        <h2 class="ws-addsheet__h" id="ws-add-h" data-default={tr('app.add_sources')}>{tr('app.add_sources')}</h2>
        <button class="ws-icon-btn" type="button" id="ws-add-close" aria-label={tr('app.close')}><IcX width="20" height="20" /></button>
      </div>
      <div class="ws-addsheet__step" data-step="pick">
        <p class="ws-addsheet__sub">{tr('app.add_sheet_sub')}</p>
        <div class="ws-opts">
          <button class="ws-opt" type="button" id="ws-pick" data-opt="upload"><span class="ws-opt__ic"><Icon name="upload" width="22" height="22" /></span><span class="ws-opt__t">{tr('app.opt_upload')}</span><span class="ws-opt__d">{tr('app.opt_upload_d')}</span></button>
          <button class="ws-opt" type="button" data-opt="paste" data-title={tr('app.opt_text')}><span class="ws-opt__ic"><Icon name="clipboard-paste" width="22" height="22" /></span><span class="ws-opt__t">{tr('app.opt_text')}</span><span class="ws-opt__d">{tr('app.opt_text_d')}</span></button>
          <button class="ws-opt" type="button" data-opt="yt" data-title={tr('app.opt_yt')}><span class="ws-opt__ic"><Icon name="youtube" width="22" height="22" /></span><span class="ws-opt__t">{tr('app.opt_yt')}</span><span class="ws-opt__d">{tr('app.opt_yt_d')}</span></button>
        </div>
        <p class="ws-addsheet__tip"><Emo name="bulb" size={18} />{tr('app.drop_tip')}</p>
        <input type="file" id="ws-file" multiple hidden accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,.md" />
      </div>
      <div class="ws-addsheet__step" data-step="paste" hidden>
        <label class="ws-addsheet__label" for="ws-paste">{tr('app.paste_label')}</label>
        <textarea class="ws-input" id="ws-paste" placeholder={tr('app.paste_ph')}></textarea>
        <button class="ws-gen-btn btn-primary ws-addsheet__go" type="button" id="ws-paste-add"><IcPlus width="16" height="16" /><span>{tr('app.add_pasted')}</span></button>
      </div>
      <div class="ws-addsheet__step" data-step="yt" hidden>
        <label class="ws-addsheet__label" for="ws-yt">{tr('app.yt_label')}</label>
        <input class="ws-input" id="ws-yt" type="url" placeholder="https://youtube.com/watch?v=…" aria-describedby="ws-yt-err" />
        <p class="field-err" id="ws-yt-err"></p>
        <button class="ws-gen-btn btn-primary ws-addsheet__go" type="button" id="ws-yt-add"><IcLink width="16" height="16" /><span>{tr('app.add_video')}</span></button>
      </div>
    </div>
    {/* phones: the study tools as a bottom sheet (Learn → the switcher pill); drag down, Esc or the scrim close it */}
    <div class="ws-sheet-scrim" id="ws-toolsheet-scrim" hidden></div>
    <div class="ws-addsheet ws-toolsheet" id="ws-toolsheet" role="dialog" aria-modal="true" aria-labelledby="ws-toolsheet-h" hidden>
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="ws-addsheet__head">
        <span aria-hidden="true"></span>
        <h2 class="ws-addsheet__h" id="ws-toolsheet-h">{tr('app.tools')}</h2>
        <button class="ws-icon-btn ws-toolsheet__x" type="button" id="ws-toolsheet-close" aria-label={tr('app.close')}><IcX width="20" height="20" /></button>
      </div>
      <ToolGrid prefix="ws-stile" labelledby="ws-toolsheet-h" />
    </div>
    {/* the registry for app.js, in screen order, already translated */}
    <script type="application/json" id="ws-tools-data" dangerouslySetInnerHTML={{ __html: jsonBlock(ORDERED.map((t) => ({ id: t.id, emoji: t.emoji, label: tr(t.label), desc: tr(t.desc), group: t.group, badge: t.badge || null, asset: t.asset || null, assetLabel: t.assetLabel ? tr(t.assetLabel) : null, zeroIcon: t.zeroIcon || null, zeroText: t.zeroText ? tr(t.zeroText) : null }))) }}></script>
    {/* dragging files over the window: one calm hint (drops anywhere in the workspace add them) */}
    <div class="ws-dropmask" id="ws-dropmask" aria-hidden="true"><div class="ws-dropmask__card"><Emo name="inbox" size={56} /><p>{tr('app.drop_here')}</p></div></div>

    {/* account menu: popover above the avatar on desktop, bottom sheet on phones */}
    <div class="ws-account-scrim" id="ws-account-scrim" hidden></div>
    <div class="ws-account" id="ws-account" hidden>
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="ws-account__head" id="ws-account-head">
        <span class="ws-avatar__circle ws-avatar__circle--lg" aria-hidden="true">{initials(user.name)}</span>
        <span class="ws-account__who"><strong>{user.name}</strong><span>{user.email}</span></span>
      </div>
      <div class="ws-account__menu" id="ws-account-menu" role="menu" aria-labelledby="ws-account-head">
        <button class="ws-account__item" type="button" role="menuitem" tabindex={-1} data-account="a11y"><IcPerson width="19" height="19" /><span>{tr('app.menu_a11y')}</span></button>
        {/* language: opens a small list of languages inside the menu; each name in its own script */}
        <button class="ws-account__item ws-account__item--lang" type="button" role="menuitem" tabindex={-1} id="ws-lang-item" data-account="lang" aria-haspopup="true" aria-expanded="false" aria-controls="ws-lang-list">
          <IcGlobe size={19} /><span>{tr('lang.label')}</span><span class="ws-account__val" lang={tr.lang}>{LANG_META[tr.lang].native}</span>
          <IcChevronDown class="ws-account__chev" width="16" height="16" />
        </button>
        <div class="ws-account__langs" id="ws-lang-list" role="group" aria-label={tr('lang.choose')} hidden>
          <LangOptions next="/app" role="menuitemradio" />
        </div>
        <a class="ws-account__item" href="/" role="menuitem" tabindex={-1}><IcHome width="19" height="19" /><span>{tr('app.menu_home')}</span></a>
        <div class="ws-account__sep" role="separator"></div>
        <button class="ws-account__item" type="button" role="menuitem" tabindex={-1} id="ws-logout"><IcLogOut width="19" height="19" /><span>{tr('app.menu_logout')}</span></button>
      </div>
    </div>
    <div class="toasts" id="toasts" aria-live="polite" aria-atomic="false"></div>
    {/* one polite status line for screen readers: brief/asset progress, chat replies, card changes */}
    <div class="sr-only" id="ws-status" role="status" aria-live="polite"></div>
  </div>
  )
}
