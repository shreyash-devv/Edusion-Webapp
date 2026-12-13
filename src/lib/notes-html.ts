/* My notes: the strict HTML sanitiser (server side, the authority).
   Output only ever holds these tags, with no attributes except li data-checked="true|false":
     p h1 h2 strong em u s ul ol li blockquote code br
   Everything else is renamed (b → strong, div → p, h3 → h2…), unwrapped (span, a, font: text kept)
   or dropped with its content (script, style, svg, iframe, img…). Text is re-escaped, so a "<" that
   is not one of our tags can never become markup. String based (no DOM), linear time.
   public/static/notes.js has the same rules for the browser; tests/notes.test.ts runs both. */

export const NOTE_MAX_BYTES = 200_000
export const NOTE_MAX_INPUT = 400_000

const INLINE = new Set(['strong', 'em', 'u', 's', 'code'])
const PARA = new Set(['p', 'h1', 'h2'])
const LIST = new Set(['ul', 'ol'])
const RENAME: Record<string, string> = {
  b: 'strong', i: 'em', strike: 's', del: 's', ins: 'u', tt: 'code', kbd: 'code', samp: 'code', var: 'em', cite: 'em', dfn: 'em',
  div: 'p', pre: 'p', section: 'p', article: 'p', header: 'p', footer: 'p', main: 'p', aside: 'p', nav: 'p', figure: 'p',
  figcaption: 'p', address: 'p', dt: 'p', dd: 'p', tr: 'p', caption: 'p', summary: 'p', details: 'p', center: 'p', legend: 'p',
  h3: 'h2', h4: 'h2', h5: 'h2', h6: 'h2', dl: 'ul', menu: 'ul', dir: 'ul'
}
const KEEP = new Set(['p', 'h1', 'h2', 'strong', 'em', 'u', 's', 'ul', 'ol', 'li', 'blockquote', 'code', 'br'])
/* removed together with everything inside them */
const DROP = new Set(['script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'svg', 'math', 'template', 'noscript', 'noembed', 'noframes', 'textarea', 'select', 'option', 'optgroup', 'datalist', 'title', 'head', 'xmp', 'plaintext', 'canvas', 'audio', 'video', 'picture', 'map', 'button'])
/* no content and no closing tag: skipped */
const VOID = new Set(['area', 'base', 'col', 'embed', 'hr', 'img', 'input', 'keygen', 'link', 'meta', 'param', 'source', 'track', 'wbr', 'image'])

type El = { tag: string; checked?: boolean; kids: Node[] }
type Node = El | string

/* comments, doctype / CDATA / processing instructions, tags (bounded, so a stray "<" costs little), text between */
const TOKEN = /<!--[\s\S]*?(?:-->|$)|<![^>]{0,4000}>?|<\?[^>]{0,4000}>?|<(\/?)([a-zA-Z][a-zA-Z0-9:-]{0,40})([^>]{0,4000})>/g

const escText = (s: string) =>
  s.replace(/&(?!(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const checkedOf = (attrs: string): boolean | undefined => {
  const m = /(?:^|[\s/])data-checked\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attrs)
  if (!m) return undefined
  return (m[1] ?? m[2] ?? m[3] ?? '').trim().toLowerCase() === 'true'
}

/** Parse any HTML into the allowed tree. */
export function noteTree(input: string): El {
  const html = String(input ?? '').slice(0, NOTE_MAX_INPUT)
  const root: El = { tag: '#root', kids: [] }
  const stack: El[] = [root]
  const cur = () => stack[stack.length - 1]
  let drop: string | null = null
  let dropDepth = 0
  const push = (tag: string, checked?: boolean) => {
    const el: El = { tag, kids: [] }
    if (tag === 'li' && checked !== undefined) el.checked = checked
    cur().kids.push(el)
    stack.push(el)
    return el
  }
  const closeInline = () => { while (stack.length > 1 && (INLINE.has(cur().tag) || PARA.has(cur().tag))) stack.pop() }
  /* inline content needs a block around it: a paragraph at the top level / in a quote, an item in a list */
  const ensureInline = () => {
    const t = cur().tag
    if (t === '#root' || t === 'blockquote') push('p')
    else if (LIST.has(t)) push('li')
  }
  const text = (raw: string) => {
    if (!raw) return
    const t = cur().tag
    if (!/\S/.test(raw) && (t === '#root' || t === 'blockquote' || LIST.has(t))) return
    ensureInline()
    cur().kids.push(escText(raw))
  }
  const open = (name: string, attrs: string) => {
    if (name === 'br') { ensureInline(); cur().kids.push({ tag: 'br', kids: [] }); return }
    if (INLINE.has(name)) { ensureInline(); push(name); return }
    if (PARA.has(name)) {
      closeInline()
      if (cur().tag === 'li') { if (cur().kids.length) cur().kids.push({ tag: 'br', kids: [] }); return } // p inside li: a line in the item
      if (LIST.has(cur().tag)) push('li')
      push(name)
      return
    }
    if (LIST.has(name) || name === 'blockquote') {
      closeInline()
      if (LIST.has(cur().tag)) push('li')
      push(name)
      return
    }
    if (name === 'li') {
      closeInline()
      if (cur().tag === 'li') stack.pop()
      if (!LIST.has(cur().tag)) push('ul')
      push('li', checkedOf(attrs))
    }
  }
  const close = (name: string) => {
    for (let i = stack.length - 1; i > 0; i--) {
      if (stack[i].tag === name) { stack.length = i; return }
      if (name !== 'li' && LIST.has(stack[i].tag) && INLINE.has(name)) return // an inline closer never closes a list
    }
  }

  let last = 0
  TOKEN.lastIndex = 0
  for (let m = TOKEN.exec(html); m; m = TOKEN.exec(html)) {
    if (m.index > last && !drop) text(html.slice(last, m.index))
    last = TOKEN.lastIndex
    if (m[2] === undefined) continue // comment, doctype, CDATA
    const closing = m[1] === '/'
    const rawName = m[2].toLowerCase()
    if (drop) {
      if (rawName === drop) dropDepth += closing ? -1 : 1
      if (dropDepth <= 0) { drop = null; dropDepth = 0 }
      continue
    }
    if (DROP.has(rawName)) {
      if (!closing && !/\/\s*$/.test(m[3])) { drop = rawName; dropDepth = 1 }
      continue
    }
    if (VOID.has(rawName)) continue
    const name = RENAME[rawName] ?? rawName
    if (!KEEP.has(name)) { if ((rawName === 'td' || rawName === 'th') && !closing) text(' '); continue } // unwrap
    if (closing) { if (name !== 'br') close(name); else open('br', '') }
    else open(name, m[3])
  }
  if (!drop && last < html.length) text(html.slice(last))
  return root
}

/* a single <br> ending a line with other content is never visible (browsers add it while editing): drop it */
function trimBr(n: El) {
  if (!(PARA.has(n.tag) || n.tag === 'li')) return
  const k = n.kids, last = k[k.length - 1], prev = k[k.length - 2]
  if (k.length > 1 && typeof last !== 'string' && last.tag === 'br' && !(typeof prev !== 'string' && prev.tag === 'br')) k.pop()
}
const isEmptyInline = (n: Node) => typeof n !== 'string' && INLINE.has(n.tag) && !n.kids.length

export function serializeNote(el: El): string {
  return el.kids.map((n) => {
    if (typeof n === 'string') return n
    if (n.tag === 'br') return '<br>'
    if (isEmptyInline(n)) return ''
    const attr = n.tag === 'li' && n.checked !== undefined ? ` data-checked="${n.checked ? 'true' : 'false'}"` : ''
    trimBr(n)
    return `<${n.tag}${attr}>${serializeNote(n)}</${n.tag}>`
  }).join('')
}

/** The allowed subset of any HTML (paste, editor contents, a request body). */
export const sanitizeNoteHtml = (input: string) => serializeNote(noteTree(input))

/** True when the note has no words at all (only empty lines). */
export const noteIsBlank = (clean: string) =>
  !clean.replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').trim()

export const noteBytes = (s: string) => new TextEncoder().encode(s).length
