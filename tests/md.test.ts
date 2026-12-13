import { describe, expect, it } from 'vitest'
// the browser script, run as-is (it sets globalThis.EdusionMD)
import source from '../public/static/md.js?raw'

new Function(source).call(globalThis)
const MD = (globalThis as any).EdusionMD as { html(t: string, o?: { inlineFirst?: boolean }): string; inline(t: string): string; plain(t: string): string; undash(t: string): string }

const REACT_1 = 'To start, use **Create React App** (by Facebook) to scaffold a project with minimal configuration. Key files include: - `index.js`: Uses ES6 imports and renders the app via `ReactDOM.render()`. - `App.js`: The root component storing subcomponents and returning JSX.'
const REACT_2 = 'Components: - **Must return JSX** (HTML-like syntax with JavaScript interactivity via `{}`). - **Props**: Pass data from parent to child (e.g., `<Book title={props.title} />`). - **Nested**: Components can contain other components. - **Example**: A `Book` component rendered twice with dynamic `title` props.'
const REACT_3 = 'JSX is **not HTML**—it compiles to JavaScript calls. Key rules: - `class` → `className` - Event handlers use `onClick` (not `onclick`). - **Webpack** bundles JSX.'

const noRawMarks = (h: string) => {
  expect(h).not.toContain('**')
  expect(h).not.toContain('`')
}

describe('AI text formatter (public/static/md.js)', () => {
  it('turns a crammed " - " list after a colon into lead text + nested list', () => {
    const h = MD.html(REACT_1, { inlineFirst: true })
    noRawMarks(h)
    expect(h).toBe('To start, use <strong>Create React App</strong> (by Facebook) to scaffold a project with minimal configuration. Key files include:<ul class="md-ul"><li><div class="md-lb"><code class="md-code">index.js</code>: Uses ES6 imports and renders the app via <code class="md-code">ReactDOM.render()</code>.</div></li><li><div class="md-lb"><code class="md-code">App.js</code>: The root component storing subcomponents and returning JSX.</div></li></ul>')
  })
  it('escapes JSX inside code and keeps it literal', () => {
    const h = MD.html(REACT_2, { inlineFirst: true })
    noRawMarks(h)
    expect(h.startsWith('Components:<ul class="md-ul"><li><div class="md-lb"><strong>Must return JSX</strong>')).toBe(true)
    expect(h).toContain('<code class="md-code">&lt;Book title={props.title} /&gt;</code>')
    expect(h).toContain('<code class="md-code">{}</code>')
    expect(h.match(/<li>/g)).toHaveLength(4)
  })
  it('does not split em dashes, plain hyphens or ranges', () => {
    const h = MD.html(REACT_3, { inlineFirst: true })
    noRawMarks(h)
    expect(h).toContain('JSX is <strong>not HTML</strong>, it compiles to JavaScript calls. Key rules:<ul')
    expect(h).toContain('<li><div class="md-lb"><code class="md-code">class</code> → <code class="md-code">className</code></div></li>')
    expect(h.match(/<li>/g)).toHaveLength(3)
    expect(MD.html('Use 2-3 drops; the ad-to-URL step is well-known — not a list - really.')).toBe('<p class="md-p">Use 2-3 drops; the ad-to-URL step is well-known, not a list - really.</p>')
  })
  it('blocks XSS', () => {
    const a = MD.html('<img src=x onerror=alert(1)>')
    expect(a).not.toContain('<img')
    expect(a).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(MD.inline('**<script>alert(1)</script>**')).toBe('<strong>&lt;script&gt;alert(1)&lt;/script&gt;</strong>')
    expect(MD.html('`<b onmouseover="x">`')).toBe('<p class="md-p"><code class="md-code">&lt;b onmouseover=&quot;x&quot;&gt;</code></p>')
    expect(MD.html('```\n<script>x</script>\n```')).toBe('<pre class="md-pre"><code>&lt;script&gt;x&lt;/script&gt;</code></pre>')
  })
  it('handles italics without breaking snake_case or arithmetic', () => {
    expect(MD.inline('an *important* and _key_ idea')).toBe('an <em>important</em> and <em>key</em> idea')
    expect(MD.inline('call my_func_name with snake_case')).toBe('call my_func_name with snake_case')
    expect(MD.inline('5 * 3 * 2 = 30')).toBe('5 * 3 * 2 = 30')
    expect(MD.inline('__bold__ text')).toBe('<strong>bold</strong> text')
  })
  it('strips unmatched ** and works with Devanagari / Spanish', () => {
    expect(MD.inline('broken **bold')).toBe('broken bold')
    expect(MD.inline('**प्रकाश संश्लेषण** पौधों में होता है।')).toBe('<strong>प्रकाश संश्लेषण</strong> पौधों में होता है।')
    expect(MD.inline('मुख्य नियम: - **पहला** नियम - `दूसरा` नियम')).toBe('मुख्य नियम:<span class="md-ul" role="list"><span class="md-li" role="listitem"><strong>पहला</strong> नियम</span><span class="md-li" role="listitem"><code class="md-code">दूसरा</code> नियम</span></span>')
    expect(MD.inline('La **célula** es la unidad básica')).toBe('La <strong>célula</strong> es la unidad básica')
  })
  it('renders real newline lists, headings and paragraphs', () => {
    expect(MD.html('Intro:\n- one\n- two\n\n### Next\n1. first\n2. second')).toBe('<p class="md-p">Intro:</p><ul class="md-ul"><li><div class="md-lb">one</div></li><li><div class="md-lb">two</div></li></ul><p class="md-p md-h"><strong>Next</strong></p><ol class="md-ul md-ol"><li><div class="md-lb">first</div></li><li><div class="md-lb">second</div></li></ol>')
    expect(MD.html('line one\nline two\n\npara two')).toBe('<p class="md-p">line one<br>line two</p><p class="md-p">para two</p>')
    expect(MD.html('- a\n  - a1\n- b')).toBe('<ul class="md-ul"><li><div class="md-lb">a<ul class="md-ul"><li><div class="md-lb">a1</div></li></ul></div></li><li><div class="md-lb">b</div></li></ul>')
  })
  it('plain() strips every mark for labels and read-aloud', () => {
    expect(MD.plain('**Props** use `title`')).toBe('Props use title')
    expect(MD.plain(REACT_3)).toBe('JSX is not HTML, it compiles to JavaScript calls. Key rules: class → className; Event handlers use onClick (not onclick).; Webpack bundles JSX.')
    expect(MD.plain('### Heading')).toBe('Heading')
    expect(MD.plain('')).toBe('')
  })
})

describe('AI text formatter: saved-note shapes', () => {
  it('a string that is one "- " item is plain text, not a second bullet', () => {
    expect(MD.html('- **Upload Support**: PDFs, research papers, PPT/DOCX.', { inlineFirst: true })).toBe('<strong>Upload Support</strong>: PDFs, research papers, PPT/DOCX.')
    expect(MD.html('1. Choose Upstream Mechanism', { inlineFirst: true })).toBe('1. Choose Upstream Mechanism')
  })
  it('a numbered list keeps its first number', () => {
    expect(MD.html('Stages:\n3. Hook\n4. Offer')).toBe('<p class="md-p">Stages:</p><ol class="md-ul md-ol" start="3" style="counter-reset:md-ol 2"><li><div class="md-lb">Hook</div></li><li><div class="md-lb">Offer</div></li></ol>')
  })
})

describe('AI text formatter: no em or en dashes', () => {
  it('turns a spaced em or en dash into a comma', () => {
    expect(MD.inline('Delivery is the limit — not the nuclease, as the notes say.')).toBe('Delivery is the limit, not the nuclease, as the notes say.')
    expect(MD.inline('Liver uptake is high – over 90% in 30 minutes.')).toBe('Liver uptake is high, over 90% in 30 minutes.')
    expect(MD.html('The result — a big one — was clear.')).toBe('<p class="md-p">The result, a big one, was clear.</p>')
  })
  it('turns a word—word em dash into a comma', () => {
    expect(MD.inline('It is not HTML—it compiles to JavaScript.')).toBe('It is not HTML, it compiles to JavaScript.')
    expect(MD.inline('**Capacity**—about 4.7 kb.')).toBe('<strong>Capacity</strong>, about 4.7 kb.')
  })
  it('never touches hyphens, ranges, snake_case or code', () => {
    expect(MD.inline('Use 2-3 drops in the ad-to-URL step with snake_case names.')).toBe('Use 2-3 drops in the ad-to-URL step with snake_case names.')
    expect(MD.inline('See pp. 12–14 for the data.')).toBe('See pp. 12–14 for the data.')
    expect(MD.inline('Run `a — b` now.')).toBe('Run <code class="md-code">a — b</code> now.')
    expect(MD.html('```' + String.fromCharCode(10) + 'x — y' + String.fromCharCode(10) + '```')).toBe('<pre class="md-pre"><code>x — y</code></pre>')
  })
  it('drops a dash at the start or end of a line, or before punctuation', () => {
    expect(MD.html('— Opening line here.' + String.fromCharCode(10) + 'Wait —')).toBe('<p class="md-p">Opening line here.<br>Wait</p>')
    expect(MD.inline('A list of things — .')).toBe('A list of things.')
  })
  it('a dash between title parts becomes a colon', () => {
    expect(MD.inline('CRISPR delivery vectors — why editing works')).toBe('CRISPR delivery vectors: why editing works')
    expect(MD.plain('CRISPR delivery vectors – why editing works')).toBe('CRISPR delivery vectors: why editing works')
    expect(MD.undash('Lecture 02 — AAV tropism')).toBe('Lecture 02: AAV tropism')
  })
  it('plain() (mind map labels, read-aloud) has no dashes either', () => {
    expect(MD.plain('Delivery is the bottleneck — not the nuclease. Liver wins.')).toBe('Delivery is the bottleneck, not the nuclease. Liver wins.')
    expect(MD.plain('Key rules: - one — first - two')).toBe('Key rules: one, first; two')
  })
})
