/* Study tools registry: the ONE list every tool switcher is built from.
   The server renders from it: the desktop Study tools panel and its folded icon rail, the phone Tools view
   (the same panel), the phone tool sheet (Learn → "📖 Brief ▾"), and one content panel per tool.
   app.js reads the same list (JSON block #ws-tools-data) for the "made" list, the switcher pill, tab order,
   generating spinners and which asset each tool loads.

   To add a tool:
     1. add an entry below (order = order on screen; `group` picks its heading once there are GROUP_AT+ tools),
     2. add its render function to TOOL_RENDER in public/static/app.js (it gets the loaded asset),
     3. add its label / description keys (and assetLabel / zeroText if it has an asset) to all four
        src/i18n/{en,hi,mr,es}.ts files.
   badge: 'new' | 'beta' show a small pill; 'soon' shows a disabled tile ("Coming soon") with no panel. */
import type { Key } from './i18n'
import type { IconName } from './brand'

export type ToolBadge = 'new' | 'beta' | 'soon'
export type ToolGroup = 'understand' | 'practice' | 'ask'

export interface StudyTool {
  id: string
  /** Fluent Emoji file in /static/emoji (without .webp) */
  emoji: string
  label: Key
  /** one short line under the label (phones, sheet) and the tooltip on desktop */
  desc: Key
  group: ToolGroup
  badge?: ToolBadge
  /** the tile's soft colour, as "r, g, b" */
  tone: string
  /** generated asset this tool shows: POST /sessions/:id/<asset>; its name in messages; its empty state */
  asset?: string
  assetLabel?: Key
  zeroIcon?: IconName
  zeroText?: Key
  /** class of the content host (#<id>-host) */
  host?: string
}

export const TOOLS: readonly StudyTool[] = [
  { id: 'brief', emoji: 'open-book', label: 'app.tab_brief', desc: 'app.tool_brief_d', group: 'understand', tone: '47, 107, 255' },
  { id: 'flash', emoji: 'card-index', label: 'app.tab_flash', desc: 'app.tool_flash_d', group: 'practice', tone: '214, 140, 30', asset: 'flashcards', assetLabel: 'app.asset_flashcards', zeroIcon: 'copy', zeroText: 'app.open_flash', host: 'fc-wrap' },
  { id: 'quiz', emoji: 'target', label: 'app.tab_quiz', desc: 'app.tool_quiz_d', group: 'practice', tone: '222, 72, 98', asset: 'quiz', assetLabel: 'app.asset_quiz', zeroIcon: 'circle-help', zeroText: 'app.open_quiz', host: 'qz-wrap' },
  { id: 'report', emoji: 'bookmark-tabs', label: 'app.tab_report', desc: 'app.tool_report_d', group: 'understand', tone: '46, 150, 110', asset: 'report', assetLabel: 'app.asset_report', zeroIcon: 'clipboard-list', zeroText: 'app.open_report', host: 'rp-wrap' },
  { id: 'map', emoji: 'brain', label: 'app.tab_map', desc: 'app.tool_map_d', group: 'understand', tone: '140, 92, 230', asset: 'mindmap', assetLabel: 'app.asset_mindmap', zeroIcon: 'network', zeroText: 'app.open_map', host: 'mm-wrap' },
  { id: 'chat', emoji: 'speech', label: 'app.tab_chat', desc: 'app.tool_chat_d', group: 'ask', tone: '20, 150, 170' }
]

/* group headings, in this order; shown once there are GROUP_AT tools or more */
export const GROUPS: readonly [ToolGroup, Key][] = [
  ['understand', 'app.tgroup_understand'],
  ['practice', 'app.tgroup_practice'],
  ['ask', 'app.tgroup_ask']
]
export const GROUP_AT = 7

export const BADGE_KEY: Record<ToolBadge, Key> = { new: 'app.badge_new', beta: 'app.badge_beta', soon: 'app.badge_soon' }
