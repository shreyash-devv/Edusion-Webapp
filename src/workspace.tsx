import { Mark, IcArrowLeft, IcArrow, IcSend, IcPlus, IcUpload, IcLink, IcSidebar, IcFolder, IcPin, IcTrash } from './brand'

const TABS = [['brief','Brief'],['flash','Flashcards'],['quiz','Quiz'],['report','Report'],['map','Mind Map'],['chat','Chat']] as const

export const Workspace = () => (
  <div class="ws" id="main">
    <header class="ws-top">
      <button class="ws-sidebar-toggle" id="ws-sidebar-toggle" type="button" aria-label="Toggle chat history" title="Toggle chat history">
        <IcSidebar width="17" height="17" />
      </button>
      <a class="ws-top__brand" href="/" aria-label="Edusion home"><Mark size={22} draw title="Edusion" /><span class="wordmark" aria-hidden="true">Edusion</span></a>
      <i class="ws-top__divider" aria-hidden="true"></i>
      <div class="ws-top__session"><strong id="ws-title">Untitled session</strong><span id="ws-sub">Loading workspace…</span></div>
      <div class="ws-top__right">
        <button class="ws-new" type="button" id="ws-new-note"><IcPlus width="13" height="13" />New note</button>
        <a class="ws-back" href="/"><IcArrowLeft />Back to site</a>
      </div>
    </header>

    <div class="ws-body" id="ws-body">
      {/* ChatGPT-style session & chat history sidebar */}
      <aside class="ws-history thin-scroll" id="ws-history" aria-label="Chat and session history">
        <div class="ws-history__top">
          <button class="ws-history__new" type="button" id="ws-history-new-btn">
            <IcPlus width="14" height="14" />
            <span>New note</span>
          </button>
        </div>

        <div class="ws-history__section" id="ws-pinned-section">
          <div class="ws-history__heading">
            <span>Pinned</span>
          </div>
          <div class="ws-history__list" id="ws-history-pinned"></div>
        </div>

        <div class="ws-history__section" id="ws-recents-section">
          <div class="ws-history__heading">
            <span>Recents</span>
          </div>
          <div class="ws-history__list" id="ws-history-recents"></div>
        </div>
      </aside>

      <div class="ws-history-backdrop" id="ws-history-backdrop" aria-hidden="true"></div>

      <aside class="ws-rail thin-scroll" aria-label="Sources">
        <div class="ws-rail__title"><h2>Sources</h2><span class="ws-rail__count" id="ws-count">0</span></div>
        <div class="ws-sources" id="ws-sources"></div>
        <p class="ws-empty-note" id="ws-rail-empty">Nothing here yet. Add a file, paste text, or drop a YouTube link.</p>
        <div class="ws-add">
          <div class="seg" role="tablist" aria-label="Add a source">
            <button type="button" role="tab" aria-selected="true" data-seg="upload">Upload</button>
            <button type="button" role="tab" aria-selected="false" data-seg="paste">Paste text</button>
            <button type="button" role="tab" aria-selected="false" data-seg="yt">YouTube</button>
          </div>
          <div class="seg-panel" data-on="" data-panel="upload">
            <button class="mini-drop" type="button" id="ws-pick"><IcUpload width="15" height="15" style="margin:0 auto 7px" />Choose or drop files<br/><span style="color:var(--ink-4);font-size:10.5px">PDF · DOCX · TXT · PNG · JPG</span></button>
            <input type="file" id="ws-file" multiple hidden accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,.md" />
          </div>
          <div class="seg-panel" data-panel="paste">
            <textarea class="ws-input" id="ws-paste" placeholder="Paste notes, a transcript, an abstract…" aria-label="Paste text"></textarea>
            <button class="btn btn--sm ws-add__submit" type="button" id="ws-paste-add"><IcPlus width="13" height="13" />Add pasted text</button>
          </div>
          <div class="seg-panel" data-panel="yt">
            <input class="ws-input" id="ws-yt" type="url" placeholder="https://youtube.com/watch?v=…" aria-label="YouTube URL" />
            <p class="field-err" id="ws-yt-err"></p>
            <button class="btn btn--sm ws-add__submit" type="button" id="ws-yt-add"><IcLink width="13" height="13" />Add video</button>
          </div>
        </div>
        <div class="ws-generate"><button class="btn" type="button" id="ws-gen" disabled><Mark size={15} className="gen-mark" showRing={false}/><span id="ws-gen-label">Create Knowledge Brief</span></button><small id="ws-gen-note">Add at least one source.</small></div>
      </aside>

      <main class="ws-main">
        <div class="ws-tabs" role="tablist" aria-label="Session views">
          {TABS.map(([id,label],i)=><button class="ws-tab" id={`tab-${id}`} type="button" role="tab" data-tab={id} aria-selected={i===0?'true':'false'} aria-controls={`panel-${id}`} disabled>{label}</button>)}
        </div>
        <div class="ws-panels">
          <section class="ws-panel" data-on="" data-panel-state="zero" id="ws-zero">
            <div class="ws-zero"><div class="ws-zero__inner"><div class="bigdrop" id="ws-bigdrop"><Mark size={46} draw title="Edusion"/><h3>Drop sources or paste a YouTube URL</h3><p>PDFs, documents, screenshots, photographed pages, notes, lectures. Mixed formats in one session is the normal case.</p><div class="bigdrop__acts"><button class="btn btn--sm" type="button" id="ws-zero-pick"><IcUpload width="13" height="13"/>Choose files</button></div></div><p class="ws-zero__hint">If it wasn't in the sources, it won't be in the brief.</p></div></div>
          </section>
          <section class="ws-panel" data-panel-state="working" id="ws-working" aria-live="polite"><div class="ws-working"><Mark size={44}/><h3 id="ws-working-title">Processing sources</h3><p id="ws-working-copy">Extracting text and structure while preserving source boundaries.</p><div class="track" aria-hidden="true"></div><p class="ws-log" id="ws-log">Preparing secure processing…</p></div></section>
          <section class="ws-panel" data-panel-state="ready" id="panel-brief" role="tabpanel" aria-labelledby="tab-brief"><div id="brief-host"></div></section>
          <section class="ws-panel" data-panel-state="ready" id="panel-flash" role="tabpanel" aria-labelledby="tab-flash"><div class="fc-wrap" id="flash-host"><div class="ws-zero"><p>Open this tab to generate flashcards.</p></div></div></section>
          <section class="ws-panel" data-panel-state="ready" id="panel-quiz" role="tabpanel" aria-labelledby="tab-quiz"><div class="qz-wrap" id="quiz-host"><div class="ws-zero"><p>Open this tab to generate a quiz.</p></div></div></section>
          <section class="ws-panel" data-panel-state="ready" id="panel-report" role="tabpanel" aria-labelledby="tab-report"><div class="rp-wrap" id="report-host"><div class="ws-zero"><p>Open this tab to generate a report.</p></div></div></section>
          <section class="ws-panel ws-panel--map" data-panel-state="ready" id="panel-map" role="tabpanel" aria-labelledby="tab-map"><div class="mm-wrap" id="map-host"><div class="ws-zero"><p>Open this tab to generate a mind map.</p></div></div></section>
          <section class="ws-panel" data-panel-state="ready" id="panel-chat" role="tabpanel" aria-labelledby="tab-chat">
            <div class="ch-wrap"><div class="ch-log" id="ch-log"></div><div class="ch-sug" id="ch-sug"><button type="button" data-q="What are the core takeaways?">Core takeaways</button><button type="button" data-q="Explain the most important process.">Key process</button><button type="button" data-q="What remains uncertain in the sources?">Uncertainties</button></div><form class="ch-form" id="ch-form"><input type="text" id="ch-input" placeholder="Ask about the sources…" aria-label="Ask about the sources" autocomplete="off"/><button class="icon-btn" type="submit" aria-label="Send message"><IcSend/></button></form></div>
          </section>
        </div>
      </main>
    </div>
    <div class="toasts" id="toasts" aria-live="polite" aria-atomic="false"></div>
  </div>
)
