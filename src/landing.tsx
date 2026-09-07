import {
  Mark,
  Lockup,
  IcPdf,
  IcImage,
  IcYouTube,
  IcText,
  IcDoc,
  IcCards,
  IcMap,
  IcQuiz,
  IcChat,
  IcArrow,
  IcPlay,
  IcReplay,
  IcSend,
  IcPlus,
  IcCompress,
  IcSpark
} from './brand'
import { Nav, Rings, Footer, CtaBand } from './components'
import { BRIEF, MINDMAP } from './content'

/* ═════════════════════════════════════════════════════ hero preview */
const HeroPreview = () => (
  <div class="app-preview" aria-label="Edusion workspace preview">
    <div class="app-bar">
      <div class="app-bar__dots" aria-hidden="true">
        <i></i>
        <i></i>
        <i></i>
      </div>
      <span class="app-bar__title">Session · CRISPR delivery vectors</span>
      <div class="app-bar__right">
        <span class="dot dot--ready"></span>
        <span>4 sources</span>
      </div>
    </div>
    <div class="app-body">
      <aside class="app-rail">
        <p class="app-rail__label">Sources</p>
        <div class="src-row">
          <IcPdf />
          <span>Doudna_2024.pdf</span>
          <i class="dot dot--ready"></i>
        </div>
        <div class="src-row">
          <IcYouTube />
          <span>Lecture 02</span>
          <i class="dot dot--ready"></i>
        </div>
        <div class="src-row">
          <IcImage />
          <span>LNP_notes.jpg</span>
          <i class="dot dot--ready"></i>
        </div>
        <div class="src-row">
          <IcText />
          <span>Trial readout</span>
          <i class="dot dot--work"></i>
        </div>
        <button class="rail-btn" type="button" tabindex={-1} aria-hidden="true">
          <IcPlus width="11" height="11" />
          Add source
        </button>
      </aside>
      <div class="app-main">
        <div class="app-tabs" aria-hidden="true">
          <span class="app-tab" data-on="">
            Brief
          </span>
          <span class="app-tab">Flashcards</span>
          <span class="app-tab">Quiz</span>
          <span class="app-tab">Report</span>
          <span class="app-tab">Mind Map</span>
          <span class="app-tab">Chat</span>
        </div>
        <p class="doc-kick">Core takeaways</p>
        <p class="doc-h">Delivery is the bottleneck, not the nuclease.</p>
        <p class="doc-p" id="hero-type">
          <span id="hero-type-text"></span>
          <span class="caret" aria-hidden="true"></span>
        </p>
        <div style="display:flex;flex-direction:column;gap:7px;margin-top:2px">
          <p class="doc-li">AAV fails on cargo size and pre-existing immunity.</p>
          <p class="doc-li">LNPs default to liver via ApoE corona.</p>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;margin-top:auto;padding-top:12px">
          <div class="skel" style="width:88%"></div>
          <div class="skel" style="width:62%"></div>
        </div>
      </div>
    </div>
  </div>
)

/* ═════════════════════════════════════════════════════ hero */
const ORBIT_CHIPS = [
  { r: 1, a: -18, Icon: IcPdf, label: 'PDF', cap: '· headings preserved', d: 900 },
  { r: 1, a: 128, Icon: IcYouTube, label: 'YouTube', cap: '· transcript + timestamps', d: 990 },
  { r: 1, a: 212, Icon: IcText, label: 'Text', cap: '· paste anything', d: 1080 },
  { r: 2, a: 42, Icon: IcImage, label: 'Image / OCR', cap: '· keeps structure', d: 1040 },
  { r: 2, a: 160, Icon: IcCards, label: 'Flashcards', cap: '· from the sources', d: 1130 },
  { r: 2, a: 288, Icon: IcMap, label: 'Mind Map', cap: '· argument shape', d: 1200 }
]

const Hero = () => (
  <section class="hero" id="top">
    <div class="atmos" aria-hidden="true">
      <div class="atmos__wash"></div>
      <div class="atmos__floor"></div>
      <div class="atmos__grain"></div>
    </div>

    <div class="shell hero__grid">
      <div class="hero__copy">
        <span class="chip-kicker fade-up" style="--wd:220ms">
          <Mark size={17} />
          AI knowledge brief
        </span>

        <h1 class="display">
          <span class="reveal-w" style="--wd:300ms">
            Hours
          </span>{' '}
          <span class="reveal-w soft" style="--wd:340ms">
            of
          </span>{' '}
          <span class="reveal-w soft" style="--wd:380ms">
            sources.
          </span>
          <br />
          <span class="reveal-w" style="--wd:440ms">
            One
          </span>{' '}
          <span class="reveal-w" style="--wd:480ms">
            <span class="accent-chip">expert</span>
          </span>{' '}
          <span class="reveal-w" style="--wd:520ms">
            brief.
          </span>
        </h1>

        <p class="lead fade-up" style="--wd:600ms">
          Drop in PDFs, lectures, images, notes, YouTube. Edusion keeps the knowledge. Throws away the rest.
        </p>

        <div class="hero__actions fade-up" style="--wd:660ms">
          <a class="btn" href="/app" data-cta="primary">
            Create Knowledge Brief
            <IcArrow class="arrow" width="15" height="15" />
            <span class="kbd">⏎</span>
          </a>
          <button class="btn btn--ghost" type="button" data-watch>
            <IcPlay width="15" height="15" />
            Watch it compress
          </button>
        </div>

        <div class="hero__meta fade-up" style="--wd:720ms">
          <span>No account for the first brief</span>
          <i class="sep"></i>
          <span>Sources never leave your session</span>
        </div>
      </div>

      <div class="stage">
        <div class="stage__rings" aria-hidden="true">
          <div class="orbit" style="width:100%;height:100%;--dur:38s">
            {ORBIT_CHIPS.filter((c) => c.r === 2).map((c) => (
              <div class="orbit__node" style={`--a:${c.a}deg;--r:50%;--dur:38s`}>
                <span class="src-chip" style={`--cd:${c.d}ms`}>
                  <c.Icon />
                  {c.label}
                  <span class="cap">{c.cap}</span>
                </span>
              </div>
            ))}
          </div>
          <div class="orbit" style="width:68%;height:68%;--dur:29s">
            {ORBIT_CHIPS.filter((c) => c.r === 1).map((c) => (
              <div class="orbit__node" style={`--a:${c.a}deg;--r:50%;--dur:29s`}>
                <span class="src-chip" style={`--cd:${c.d}ms`}>
                  <c.Icon />
                  {c.label}
                  <span class="cap">{c.cap}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
        <HeroPreview />
      </div>
    </div>
  </section>
)

/* ═════════════════════════════════════════════════════ compression */
const Compression = () => (
  <section class="section compress" id="compress" aria-labelledby="cmp-h">
    <div class="shell">
      <div class="sec-head">
        <span class="kicker" data-reveal>
          <i class="rule"></i>
          Proof of compression
        </span>
        <h2 id="cmp-h" class="display" data-reveal style="--rd:60ms">
          Everything in. <span class="thin">Only what matters out.</span>
        </h2>
        <p class="lead" data-reveal style="--rd:120ms">
          A 68-page review, a 102-minute lecture, a photographed page of notes and a pasted readout. One brief you
          can hold in your head.
        </p>
      </div>

      <div class="compress__stage" id="cmp-stage">
        <div class="chaos">
          <article class="chaos__item pdf-page" style="--cd:0ms;--tx0:-14px">
            <div class="pdf-corner" aria-hidden="true"></div>
            <div class="pl t"></div>
            <div class="pl" style="width:96%"></div>
            <div class="pl" style="width:88%"></div>
            <div class="pl" style="width:93%"></div>
            <div class="pl" style="width:71%"></div>
            <div class="pl" style="width:90%;margin-top:12px"></div>
            <div class="pl" style="width:84%"></div>
            <div class="pl" style="width:94%"></div>
            <div class="pl" style="width:60%"></div>
            <div class="pl" style="width:89%;margin-top:12px"></div>
            <div class="pl" style="width:76%"></div>
          </article>

          <article class="chaos__item yt-card" style="--cd:90ms;--tx0:16px">
            <span class="play" aria-hidden="true"></span>
            <span class="ts-chip">1:42:09</span>
          </article>

          <article class="chaos__item notes-card" style="--cd:180ms">
            <span class="scanline" aria-hidden="true"></span>
            <svg viewBox="0 0 120 90" style="width:100%;height:100%" aria-hidden="true">
              <g class="scribble">
                <path d="M8 14h48M8 22h62M8 30h38" />
                <path d="M8 44c6-5 12 5 18 0s12 5 18 0 12 5 18 0" />
                <path d="M8 58h54M8 66h30" />
                <path d="M78 52l10 10M88 52l-10 10" />
                <circle cx="98" cy="24" r="9" />
              </g>
            </svg>
          </article>

          <article class="chaos__item wall-card" style="--cd:250ms;--tx0:10px">
            {Array.from({ length: 13 }).map((_, i) => (
              <div class="wl" style={`width:${68 + ((i * 37) % 30)}%`}></div>
            ))}
          </article>
        </div>

        <div class="arc" id="cmp-arc">
          <span class="arc__label">compressing</span>
          <svg viewBox="0 0 122 140" aria-hidden="true">
            <path class="path" d="M 4 118 C 40 118 46 22 118 22" />
            <circle class="particle-halo" r="7" />
            <circle class="particle" r="2.6" />
          </svg>
        </div>

        <article class="result">
          <header class="result__head">
            <div>
              <p class="doc-kick" style="margin-bottom:4px">
                Knowledge brief
              </p>
              <h3 class="result__title">CRISPR delivery vectors</h3>
            </div>
            <Mark size={20} />
          </header>

          <div class="result__sec" style="--sd:900ms">
            <h4>Core takeaways</h4>
            <p class="doc-li">Delivery is the bottleneck, not the nuclease.</p>
            <p class="doc-li">Three vector families, three distinct failure modes.</p>
            <p class="doc-li">Transient payloads beat persistent ones on safety.</p>
          </div>

          <div class="result__sec" style="--sd:1050ms">
            <h4>Key concepts</h4>
            <p class="doc-p">
              <b style="color:var(--ink);font-weight:500">Tropism</b> · tissue preference set by capsid residues or
              lipid chemistry. <b style="color:var(--ink);font-weight:500">Packaging limit</b> · ~4.7 kb for AAV.
            </p>
          </div>

          <div class="result__sec cheat" style="--sd:1200ms;margin-bottom:0">
            <h4>Final cheat sheet</h4>
            <p class="doc-p" style="color:var(--ink)">
              Choose the cell type first. Everything else is a consequence.
            </p>
          </div>
        </article>

        <div class="metrics" aria-hidden="true">
          <span class="metric metric--1" style="--md:1250ms">
            <IcCompress />
            <span class="from">142 pages</span>
            <IcArrow width="11" height="11" style="color:var(--ink-4)" />
            <b>1 brief</b>
          </span>
          <span class="metric metric--2" style="--md:1380ms">
            <IcCompress />
            <span class="from">3h lecture</span>
            <IcArrow width="11" height="11" style="color:var(--ink-4)" />
            <b>8 min read</b>
          </span>
          <span class="metric metric--3" style="--md:1500ms">
            <IcSpark width="11" height="11" style="color:var(--accent)" />
            <b>0 filler</b>
          </span>
        </div>
      </div>

      <button class="replay" type="button" id="cmp-replay">
        <IcReplay />
        Replay compression
      </button>
    </div>
  </section>
)

/* ═════════════════════════════════════════════════════ how it works */
const How = () => (
  <section class="section" id="how" aria-labelledby="how-h">
    <div class="shell">
      <div class="sec-head">
        <span class="kicker" data-reveal>
          <i class="rule"></i>
          How it works
        </span>
        <h2 id="how-h" class="display" data-reveal style="--rd:60ms">
          Gather. Compress. <span class="thin">Use.</span>
        </h2>
        <p class="lead" data-reveal style="--rd:120ms">
          Three steps. No configuration, no prompt engineering, no model picker.
        </p>
      </div>

      <div class="steps">
        <article class="step" data-reveal="scale" data-step>
          <p class="step__kick">
            <b>01</b> / Gather
          </p>
          <h3>Drop the raw material</h3>
          <p>
            PDFs, DOCX, screenshots, photographed pages, pasted notes, a YouTube URL. Mixed formats in one session
            is the normal case.
          </p>
          <div class="step__mini">
            <div class="dropzone">
              <Mark size={22} />
              <span>Drop sources or paste a YouTube URL</span>
            </div>
            <div class="mini-chips">
              <span class="mini-chip">
                <IcPdf width="11" height="11" />
                Doudna_2024.pdf
              </span>
              <span class="mini-chip">
                <IcYouTube width="11" height="11" />
                Lecture 02
              </span>
            </div>
          </div>
        </article>

        <article class="step" data-reveal="scale" style="--rd:90ms" data-step>
          <p class="step__kick">
            <b>02</b> / Compress
          </p>
          <h3>Extract, then discard</h3>
          <p>
            Text, structure and timestamps are pulled from every source. Repetition, filler and slide furniture are
            dropped.
          </p>
          <div class="step__mini">
            <div class="proc-mark">
              <Mark size={34} />
            </div>
            <div class="hairline-progress" aria-hidden="true"></div>
            <div class="proc-rows">
              <div class="src-row">
                <IcPdf />
                <span>Doudna_2024.pdf</span>
                <i class="dot dot--ready"></i>
              </div>
              <div class="src-row">
                <IcYouTube />
                <span>Lecture 02</span>
                <i class="dot dot--ready"></i>
              </div>
              <div class="src-row">
                <IcImage />
                <span>LNP_notes.jpg</span>
                <i class="dot dot--work"></i>
              </div>
            </div>
          </div>
        </article>

        <article class="step" data-reveal="scale" style="--rd:180ms" data-step>
          <p class="step__kick">
            <b>03</b> / Use
          </p>
          <h3>Then the tools unlock</h3>
          <p>
            The brief arrives first. Flashcards, quiz, report, mind map and chat build on it — and re-read the
            original sources.
          </p>
          <div class="step__mini">
            <div class="brief-mini">
              <p class="doc-kick">Core takeaways</p>
              <p style="font-size:11.5px;font-weight:500;letter-spacing:-0.02em;line-height:1.3">
                Delivery is the bottleneck, not the nuclease.
              </p>
              <div class="skel" style="width:92%"></div>
              <div class="skel" style="width:74%"></div>
            </div>
            <div class="tool-pills">
              {['Flashcards', 'Quiz', 'Report', 'Mind Map', 'Chat'].map((t, i) => (
                <span class="tool-pill" style={`--i:${i}`}>
                  {t}
                </span>
              ))}
            </div>
          </div>
        </article>
      </div>
    </div>
  </section>
)

/* ═════════════════════════════════════════════════════ the brief */
const TheBrief = () => (
  <section class="section brief-sec" id="brief" aria-labelledby="brief-h">
    <div class="shell">
      <div class="sec-head">
        <span class="kicker" data-reveal>
          <i class="rule"></i>
          The brief
        </span>
        <h2 id="brief-h" class="display" data-reveal style="--rd:60ms">
          Written like an expert wrote it <span class="thin">for themselves.</span>
        </h2>
        <p class="lead" data-reveal style="--rd:120ms">
          Core takeaways, key concepts, hard facts, process, relationships, and a cheat sheet at the end. Nothing
          that was not in your sources.
        </p>
      </div>

      <div class="brief-wrap">
        <span class="annot annot--l" data-reveal>
          grounded in sources
          <i class="lead-line"></i>
        </span>
        <span class="annot annot--r" data-reveal>
          <i class="lead-line"></i>
          no invented examples
        </span>

        <article class="brief-doc" data-reveal="scale">
          <header class="brief-doc__meta">
            <Lockup size={19} />
            <span class="mono" style="color:var(--ink-4)">
              Brief · 4 sources
            </span>
          </header>

          <h3 class="subject">
            CRISPR delivery vectors: <em>why editing works and delivery decides</em>
          </h3>
          <p class="sub">{BRIEF.sub}</p>

          <div class="brief-body">
            <section>
              <h4>Core takeaways</h4>
              <ul>
                {BRIEF.takeaways.map((t) => (
                  <li>
                    <span>
                      <strong>{t.lead}</strong> {t.body}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h4>Key concepts</h4>
              <dl>
                {BRIEF.concepts.slice(0, 4).map((c) => (
                  <>
                    <dt>{c.t}</dt>
                    <dd>{c.d}</dd>
                  </>
                ))}
              </dl>
            </section>

            <section>
              <h4>Facts worth memorising</h4>
              <ul>
                {BRIEF.facts.slice(0, 3).map((f) => (
                  <li>
                    <span>{f}</span>
                  </li>
                ))}
                <li>
                  <span>
                    Approved editing therapies to date use ex vivo electroporation of RNP, sidestepping in vivo
                    delivery entirely. <span class="src-tag">Trial readout Q3</span>
                  </span>
                </li>
              </ul>
            </section>

            <section>
              <h4>Process — selecting a vector</h4>
              <ul>
                {BRIEF.process.slice(0, 4).map((p) => (
                  <li>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section class="cheat-block">
              <h4>Final cheat sheet</h4>
              <ol>
                {BRIEF.cheat.map((c) => (
                  <li>
                    <span>{c}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </article>
      </div>
    </div>
  </section>
)

/* ═════════════════════════════════════════════════════ bento tools */
const Bento = () => {
  const nodeById = (id: string) =>
    id === 'root'
      ? { id: 'root', label: MINDMAP.root, x: 26, y: 118, w: 132 }
      : MINDMAP.nodes.find((n) => n.id === id)!

  return (
    <section class="section" id="tools" aria-labelledby="tools-h">
      <div class="shell">
        <div class="sec-head">
          <span class="kicker" data-reveal>
            <i class="rule"></i>
            After the brief
          </span>
          <h2 id="tools-h" class="display" data-reveal style="--rd:60ms">
            Five ways to <span class="thin">put it to work.</span>
          </h2>
        </div>

        <div class="bento">
          {/* ---- flashcards */}
          <article class="tile t-flash" data-reveal="scale" data-tile>
            <div class="tile__head">
              <h3>Flashcards</h3>
              <span class="tile__count" id="bento-fc-count">
                3 / 12
              </span>
            </div>
            <p>Question on one side, the source's own answer on the other. Click to flip.</p>
            <div class="flash-stage">
              <button class="flash" type="button" id="bento-flash" data-flipped="false" aria-pressed="false">
                <span class="flash__face">
                  <span class="flash__q">Why does AAV packaging capacity rule out SpCas9 in a single vector?</span>
                  <span class="flash__foot">
                    <span>Click to reveal</span>
                    <Mark size={14} showRing={false} />
                  </span>
                </span>
                <span class="flash__face flash__face--back">
                  <span class="flash__q">
                    AAV carries ~4.7 kb. SpCas9 alone is ~4.1 kb, so promoter, poly(A) and guide push it over.
                    Split across two vectors, or use a compact nuclease.
                  </span>
                  <span class="flash__foot">
                    <span>Doudna_2024.pdf · p.14</span>
                    <Mark size={14} showRing={false} />
                  </span>
                </span>
              </button>
            </div>
          </article>

          {/* ---- quiz */}
          <article class="tile t-quiz" data-reveal="scale" style="--rd:70ms" data-tile>
            <div class="tile__head">
              <h3>Quiz</h3>
              <IcQuiz width="16" height="16" style="color:var(--ink-4)" />
            </div>
            <p>Checks whether you can use the facts, not repeat them.</p>
            <div class="quiz" id="bento-quiz" data-right="2">
              <p class="quiz__q">An untargeted LNP is dosed IV. Where does most of it go?</p>
              <button class="quiz__opt" type="button" data-i="0">
                <i>A</i>Spleen
              </button>
              <button class="quiz__opt" type="button" data-i="1">
                <i>B</i>Lung endothelium
              </button>
              <button class="quiz__opt" type="button" data-i="2">
                <i>C</i>Liver hepatocytes
              </button>
              <p class="quiz__fb" id="bento-quiz-fb"></p>
            </div>
          </article>

          {/* ---- report */}
          <article class="tile t-report" data-reveal="scale" style="--rd:140ms" data-tile>
            <div class="tile__head">
              <h3>Report</h3>
            </div>
            <p>The long version, when you need to hand it to someone else.</p>
            <div class="report" aria-hidden="true">
              <h5>Vector selection under cargo and immunity constraints</h5>
              <div class="rl" style="width:96%"></div>
              <div class="rl" style="width:88%"></div>
              <div class="rl" style="width:92%"></div>
              <div class="rl" style="width:64%"></div>
              <p class="rk">1 · Constraint order</p>
              <div class="rl" style="width:90%"></div>
              <div class="rl" style="width:83%"></div>
              <div class="rl" style="width:94%"></div>
              <div class="rl" style="width:70%"></div>
              <div class="rl" style="width:86%"></div>
            </div>
          </article>

          {/* ---- mind map */}
          <article class="tile t-map" data-reveal="scale" style="--rd:70ms" data-tile>
            <div class="tile__head">
              <h3>Mind Map</h3>
              <IcMap width="16" height="16" style="color:var(--ink-4)" />
            </div>
            <p>The shape of the argument, not a bubble diagram. Hover a node to trace its edges.</p>
            <div class="map-stage">
              <svg viewBox="0 0 660 380" preserveAspectRatio="xMidYMid meet" id="bento-map">
                {MINDMAP.edges.map(([a, b], i) => {
                  const A = nodeById(a)
                  const B = nodeById(b)
                  const x1 = A.x + A.w
                  const y1 = A.y + 13
                  const x2 = B.x
                  const y2 = B.y + 13
                  const mx = (x1 + x2) / 2
                  const len = Math.hypot(x2 - x1, y2 - y1) + 40
                  return (
                    <path
                      class="map-edge"
                      data-edge={`${a}:${b}`}
                      style={`--i:${i};--len:${Math.round(len)}`}
                      stroke-dasharray={Math.round(len)}
                      d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                    />
                  )
                })}
                {['root', ...MINDMAP.nodes.map((n) => n.id)].map((id, i) => {
                  const n = nodeById(id)
                  return (
                    <g
                      class={`map-node ${id === 'root' ? 'map-node--root' : ''} drift`}
                      data-node={id}
                      tabindex={0}
                      role="button"
                      aria-label={n.label}
                      style={`--dd:${8 + (i % 4) * 1.6}s;--dx:${i % 2 ? 2 : -2}px;--dy:${
                        i % 3 ? -2 : 2
                      }px;transform-box:fill-box`}
                    >
                      <rect x={n.x} y={n.y} width={n.w} height={26} rx={7} />
                      <text x={n.x + 11} y={n.y + 14}>
                        {n.label}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>
          </article>

          {/* ---- chat */}
          <article class="tile t-chat" data-reveal="scale" style="--rd:140ms" data-tile>
            <div class="tile__head">
              <h3>Chat</h3>
              <IcChat width="16" height="16" style="color:var(--ink-4)" />
            </div>
            <p>Answers from your sources. It says so when the answer isn't there.</p>
            <div class="chat">
              <div class="bubble bubble--me" style="--i:0">
                Does the brief overstate how bad extrahepatic LNP targeting is?
              </div>
              <div class="bubble bubble--ai" style="--i:1">
                No — the sources agree. Lecture 02 puts untargeted biodistribution at <b>over 90% liver in 30
                minutes</b>. The notes flag lipid tuning for lung and spleen as early animal work, not solved.
                <span class="chat__cite">
                  <IcSpark width="9" height="9" />
                  Source · Lecture 02, 14:32
                </span>
              </div>
              <form class="chat__input" onsubmit="return false">
                <input type="text" placeholder="Ask about the sources…" aria-label="Ask about the sources" />
                <button class="icon-btn" type="button" aria-label="Send">
                  <IcSend />
                </button>
              </form>
            </div>
          </article>
        </div>

        <p class="bento-note" data-reveal>
          <b>Every tool reads the original sources — not just the summary.</b> Nothing important is lost in
          compression.
        </p>
      </div>
    </section>
  )
}

/* ═════════════════════════════════════════════════════ sources strip */
const SourcesStrip = () => {
  const items = [
    { Icon: IcPdf, label: 'PDF', fmt: '.pdf' },
    { Icon: IcDoc, label: 'Word documents', fmt: '.docx' },
    { Icon: IcText, label: 'Plain text', fmt: '.txt' },
    { Icon: IcImage, label: 'Screenshots', fmt: '.png' },
    { Icon: IcImage, label: 'Photographed pages', fmt: '.jpg' },
    { Icon: IcYouTube, label: 'YouTube lectures', fmt: 'url' },
    { Icon: IcText, label: 'Pasted notes', fmt: '⌘V' }
  ]
  return (
    <section class="marq" id="sources" aria-label="Supported sources">
      <div class="marq__track">
        {[0, 1].map(() =>
          items.map((it) => (
            <span class="marq__item">
              <it.Icon />
              {it.label}
              <span class="fmt">{it.fmt}</span>
            </span>
          ))
        )}
      </div>
    </section>
  )
}

/* ═════════════════════════════════════════════════════ use cases */
const Cases = () => (
  <section class="section" id="cases" aria-labelledby="cases-h">
    <div class="shell">
      <div class="sec-head">
        <span class="kicker" data-reveal>
          <i class="rule"></i>
          Use cases
        </span>
        <h2 id="cases-h" class="display" data-reveal style="--rd:60ms">
          Three situations, <span class="thin">one shape of problem.</span>
        </h2>
      </div>

      <div class="cases">
        <article class="case" data-reveal="scale">
          <p class="case__who">Students</p>
          <blockquote>
            Exam in 48 hours. <em>200 pages of slides.</em>
          </blockquote>
          <div class="case__ba">
            <span class="before">14 lecture decks</span>
            <IcArrow />
            <span class="after">one brief + 40 cards</span>
          </div>
        </article>

        <article class="case" data-reveal="scale" style="--rd:90ms">
          <p class="case__who">Operators</p>
          <blockquote>
            Three PDFs and a call transcript <em>before the meeting.</em>
          </blockquote>
          <div class="case__ba">
            <span class="before">90 min of reading</span>
            <IcArrow />
            <span class="after">6 min and a position</span>
          </div>
        </article>

        <article class="case" data-reveal="scale" style="--rd:180ms">
          <p class="case__who">Researchers</p>
          <blockquote>
            A paper, a lecture, a dataset note. <em>One map of the argument.</em>
          </blockquote>
          <div class="case__ba">
            <span class="before">3 disconnected sources</span>
            <IcArrow />
            <span class="after">one mind map</span>
          </div>
        </article>
      </div>
    </div>
  </section>
)

/* ═════════════════════════════════════════════════════ about */
const About = () => (
  <section class="section about" id="about" aria-labelledby="about-h">
    <div class="shell about__grid">
      <div class="about__intro" data-reveal>
        <span class="kicker"><i class="rule"></i>About Edusion</span>
        <h2 id="about-h" class="display">Making Study Material <span class="thin">Easier to Learn</span></h2>
        <p class="lead">Edusion is an AI-powered study assistant built to help university students turn scattered learning materials into organized, easy-to-revise study resources.</p>
        <p>Students can provide PDFs, notes, research papers, presentations, or YouTube lectures. Edusion processes the content and generates summaries, key points, flashcards, quizzes, and exam-oriented notes.</p>
      </div>
      <div class="about__details">
        <article class="about-card" data-reveal="scale">
          <p class="about-card__label">Our Goal</p>
          <h3>More time for understanding.</h3>
          <p>Our goal is to reduce the time students spend organizing and revising study material, allowing them to focus more on understanding and learning.</p>
        </article>
        <article class="about-card" data-reveal="scale" style="--rd:80ms">
          <p class="about-card__label">Project Team</p>
          <div class="team-list">
            <div><strong>Emad Khan</strong><span>Roll No. 202403040</span></div>
            <div><strong>Shreyas Kharat</strong><span>Roll No. 202403041</span></div>
          </div>
        </article>
        <article class="about-card about-card--wide" data-reveal="scale" style="--rd:140ms">
          <p class="about-card__label">Technology &amp; Approach</p>
          <h3>A unified study workflow.</h3>
          <p>Edusion combines modern web technologies, document processing, speech-to-text capabilities, and AI models. It is designed as a complete web application, with AI serving as one component of the overall system rather than the entire application.</p>
        </article>
      </div>
    </div>
  </section>
)

/* ═════════════════════════════════════════════════════ page */
export const Landing = () => (
  <>
    <Nav />
    <main id="main">
      <Hero />
      <Compression />
      <How />
      <TheBrief />
      <Bento />
      <SourcesStrip />
      <Cases />
      <About />
      <CtaBand />
    </main>
    <Footer />
  </>
)
