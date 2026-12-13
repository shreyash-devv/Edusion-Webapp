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
  IcCheck,
  Icon
} from './brand'
import { Nav, Rings, Footer, CtaBand } from './components'
import { brief as briefContent, mindmap as mindmapContent } from './content'
import { useT } from './i18n/server'

/* ═════════════════════════════════════════════════════ hero preview */
/* A product shot of the real workspace: glass title bar, tinted file badges with a ready check, the
   segmented tool switcher, a brief that fills the page, and one flashcard peeking out below. */
const HERO_SOURCES = [
  { kind: 'pdf', Icon: IcPdf, name: () => 'Doudna_2024.pdf' },
  { kind: 'yt', Icon: IcYouTube, name: (tr: (k: any) => string) => tr('land.prev_lecture') },
  { kind: 'img', Icon: IcImage, name: () => 'LNP_notes.jpg' },
  { kind: 'txt', Icon: IcText, name: (tr: (k: any) => string) => tr('land.prev_trial') }
] as const

const HeroPreview = () => {
  const tr = useT()
  return (
    <div class="hero-shot">
      <div class="app-preview hp" aria-label={tr('land.prev_aria')}>
        <div class="hp-bar">
          <div class="hp-bar__dots" aria-hidden="true">
            <i></i>
            <i></i>
            <i></i>
          </div>
          <span class="hp-bar__title">{tr('land.prev_session')}</span>
          <span class="hp-bar__count">
            <Icon name="circle-check" width="13" height="13" />
            {tr('land.prev_sources', { n: 4 })}
          </span>
        </div>
        <div class="hp-body">
          <aside class="hp-rail">
            <p class="hp-label">{tr('land.prev_sources_label')}</p>
            {HERO_SOURCES.map((x) => (
              <div class="hp-src">
                <span class={`hp-src__badge hp-src__badge--${x.kind}`}>
                  <x.Icon width="12" height="12" />
                </span>
                <span class="hp-src__name">{x.name(tr)}</span>
                <Icon name="check" class="hp-src__ok" width="12" height="12" />
              </div>
            ))}
            <span class="hp-add" aria-hidden="true">
              <IcPlus width="11" height="11" />
              {tr('land.prev_add_source')}
            </span>
          </aside>
          <div class="hp-main">
            <div class="hp-seg" aria-hidden="true">
              <span data-on="">{tr('land.tab_brief')}</span>
              <span>{tr('land.tab_flashcards')}</span>
              <span>{tr('land.tab_quiz')}</span>
              <span>{tr('land.tab_report')}</span>
              <span>{tr('land.tab_mindmap')}</span>
              <span>{tr('land.tab_chat')}</span>
            </div>
            <p class="hp-kick">{tr('land.h_takeaways')}</p>
            <p class="hp-h">{tr('land.prev_h')}</p>
            <p class="hp-p" id="hero-type">
              <span id="hero-type-text"></span>
              <span class="caret" aria-hidden="true"></span>
            </p>
            <ul class="hp-list">
              <li>{tr('land.prev_li1')}</li>
              <li>{tr('land.prev_li2')}</li>
            </ul>
            <div class="hp-concept">
              <p class="hp-concept__t">{tr('land.c_c3_t')}</p>
              <p class="hp-concept__d">{tr('land.c_c3_d')}</p>
            </div>
            <div class="hp-cheat">
              <p class="hp-label">{tr('land.h_cheat')}</p>
              <p class="hp-cheat__line">{tr('land.c_cheat1')}</p>
            </div>
          </div>
        </div>
      </div>
      <div class="hp-float" aria-hidden="true">
        <span class="hp-float__kick">
          <IcCards width="12" height="12" />
          {tr('land.tab_flashcards')}
        </span>
        <p class="hp-float__q">{tr('land.flash_q')}</p>
        <span class="hp-float__src">{tr('land.flash_src')}</span>
      </div>
    </div>
  )
}

/* ═════════════════════════════════════════════════════ hero */
const ORBIT_CHIPS = [
  { r: 1, a: -18, Icon: IcPdf, key: 'land.chip_pdf', cap: 'land.chip_pdf_cap', d: 900 },
  { r: 1, a: 128, Icon: IcYouTube, key: 'land.chip_yt', cap: 'land.chip_yt_cap', d: 990 },
  { r: 1, a: 212, Icon: IcText, key: 'land.chip_text', cap: 'land.chip_text_cap', d: 1080 },
  { r: 2, a: 42, Icon: IcImage, key: 'land.chip_img', cap: 'land.chip_img_cap', d: 1040 },
  { r: 2, a: 160, Icon: IcCards, key: 'land.chip_cards', cap: 'land.chip_cards_cap', d: 1130 },
  { r: 2, a: 288, Icon: IcMap, key: 'land.chip_map', cap: 'land.chip_map_cap', d: 1200 }
] as const

/* One word of the headline. The accent mark lands on whichever word the
   language marks in land.hero_accent_word, since word order moves around. */
const HeroWord = ({ text, accent, soft, d }: { text: string; accent: boolean; soft?: boolean; d: number }) => (
  <span class={soft ? 'reveal-w soft' : 'reveal-w grad-text'} style={`--wd:${d}ms`}>
    {accent ? <span class="accent-chip">{text}</span> : text}
  </span>
)

const Hero = () => {
  const tr = useT()
  const accent = tr('land.hero_accent_word')
  const line1 = [
    { k: 'land.hero_w1', d: 300, soft: false },
    { k: 'land.hero_w2', d: 340, soft: true },
    { k: 'land.hero_w3', d: 380, soft: true }
  ] as const
  const line2 = [
    { k: 'land.hero_w4', d: 440 },
    { k: 'land.hero_w5', d: 480 },
    { k: 'land.hero_w6', d: 520 }
  ] as const

  return (
    <section class="hero" id="top">
      <div class="atmos" aria-hidden="true">
        <div class="atmos__wash"></div>
        <div class="atmos__floor"></div>
        <div class="clouds"></div>
        <div class="atmos__grain"></div>
      </div>

      <div class="shell hero__grid">
        <div class="hero__copy">
          <span class="chip-kicker fade-up" style="--wd:220ms">
            <Mark size={17} />
            {tr('land.hero_kicker')}
          </span>

          <h1 class="display">
            {line1.map((w, i) => {
              const text = tr(w.k)
              return (
                <>
                  {i ? ' ' : null}
                  <HeroWord text={text} accent={text === accent} soft={w.soft} d={w.d} />
                </>
              )
            })}
            <br />
            {line2.map((w, i) => {
              const text = tr(w.k)
              return (
                <>
                  {i ? ' ' : null}
                  <HeroWord text={text} accent={text === accent} d={w.d} />
                </>
              )
            })}
          </h1>

          <p class="lead fade-up" style="--wd:600ms">
            {tr('land.hero_lead')}
          </p>

          <div class="hero__actions fade-up" style="--wd:660ms">
            <a class="btn btn-primary btn-arrow" href="/app" data-cta="primary">
              {tr('land.cta_create')}
              <IcArrow class="arrow" width="15" height="15" />
              <span class="kbd">⏎</span>
            </a>
            <button class="btn btn--ghost" type="button" data-watch>
              <IcPlay width="15" height="15" />
              {tr('land.hero_watch')}
            </button>
          </div>

          <div class="hero__meta fade-up" style="--wd:720ms">
            <span>{tr('land.hero_meta_1')}</span>
            <i class="sep"></i>
            <span>{tr('land.hero_meta_2')}</span>
          </div>
        </div>

        <div class="stage">
          <div class="stage__rings" aria-hidden="true">
            <div class="orbit" style="width:100%;height:100%;--dur:38s">
              {ORBIT_CHIPS.filter((c) => c.r === 2).map((c) => (
                <div class="orbit__node" style={`--a:${c.a}deg;--r:50%;--dur:38s`}>
                  <span class="src-chip" style={`--cd:${c.d}ms`}>
                    <c.Icon />
                    {tr(c.key)}
                    <span class="cap">{tr(c.cap)}</span>
                  </span>
                </div>
              ))}
            </div>
            <div class="orbit" style="width:68%;height:68%;--dur:29s">
              {ORBIT_CHIPS.filter((c) => c.r === 1).map((c) => (
                <div class="orbit__node" style={`--a:${c.a}deg;--r:50%;--dur:29s`}>
                  <span class="src-chip" style={`--cd:${c.d}ms`}>
                    <c.Icon />
                    {tr(c.key)}
                    <span class="cap">{tr(c.cap)}</span>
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
}

/* ═════════════════════════════════════════════════════ compression */
const Compression = () => {
  const tr = useT()
  return (
    <section class="section compress" id="compress" aria-labelledby="cmp-h">
      <div class="shell">
        <div class="sec-head">
          <span class="kicker" data-reveal>
            <i class="rule"></i>
            {tr('land.cmp_kicker')}
          </span>
          <h2 id="cmp-h" class="display grad-text" data-reveal style="--rd:60ms">
            {tr('land.cmp_h_1')} <span class="thin serif-accent">{tr('land.cmp_h_2')}</span>
          </h2>
          <p class="lead" data-reveal style="--rd:120ms">
            {tr('land.cmp_lead')}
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
            <span class="arc__label">{tr('land.cmp_arc')}</span>
            <svg viewBox="0 0 122 140" aria-hidden="true">
              <path class="path" d="M 4 118 C 40 118 46 22 118 22" />
            </svg>
          </div>

          <article class="result">
            <header class="result__head">
              <div>
                <p class="doc-kick" style="margin-bottom:4px">
                  {tr('land.cmp_brief_kick')}
                </p>
                <h3 class="result__title">{tr('land.cmp_title')}</h3>
              </div>
              <Mark size={20} />
            </header>

            <div class="result__sec" style="--sd:900ms">
              <h4>{tr('land.h_takeaways')}</h4>
              <p class="doc-li">{tr('land.cmp_t1')}</p>
              <p class="doc-li">{tr('land.cmp_t2')}</p>
              <p class="doc-li">{tr('land.cmp_t3')}</p>
            </div>

            <div class="result__sec" style="--sd:1050ms">
              <h4>{tr('land.h_concepts')}</h4>
              <p class="doc-p">
                <b style="color:var(--ink);font-weight:500">{tr('land.cmp_concept_1')}</b>{' '}
                {tr('land.cmp_concept_1_d')} <b style="color:var(--ink);font-weight:500">{tr('land.cmp_concept_2')}</b>{' '}
                {tr('land.cmp_concept_2_d')}
              </p>
            </div>

            <div class="result__sec cheat" style="--sd:1200ms;margin-bottom:0">
              <h4 class="serif-accent">{tr('land.h_cheat')}</h4>
              <p class="doc-p" style="color:var(--ink)">
                {tr('land.cmp_cheat_p')}
              </p>
            </div>
          </article>

          <div class="metrics" aria-hidden="true">
            <span class="metric metric--1" style="--md:1250ms">
              <IcCompress />
              <span class="from">{tr('land.cmp_m1_from')}</span>
              <IcArrow width="11" height="11" style="color:var(--ink-4)" />
              <b>{tr('land.cmp_m1_to')}</b>
            </span>
            <span class="metric metric--2" style="--md:1380ms">
              <IcCompress />
              <span class="from">{tr('land.cmp_m2_from')}</span>
              <IcArrow width="11" height="11" style="color:var(--ink-4)" />
              <b>{tr('land.cmp_m2_to')}</b>
            </span>
            <span class="metric metric--3" style="--md:1500ms">
              <span class="check-dot"><IcCheck width="11" height="11" /></span>
              <b>{tr('land.cmp_m3')}</b>
            </span>
          </div>
        </div>

        <button class="replay" type="button" id="cmp-replay" aria-controls="cmp-stage">
          <IcReplay />
          {tr('land.cmp_replay')}
        </button>
      </div>
    </section>
  )
}

/* ═════════════════════════════════════════════════════ how it works */
const How = () => {
  const tr = useT()
  return (
    <section class="section" id="how" aria-labelledby="how-h">
      <div class="shell">
        <div class="sec-head">
          <span class="kicker" data-reveal>
            <i class="rule"></i>
            {tr('land.how_kicker')}
          </span>
          <h2 id="how-h" class="display grad-text" data-reveal style="--rd:60ms">
            {tr('land.how_h_1')} <span class="thin serif-accent">{tr('land.how_h_2')}</span>
          </h2>
          <p class="lead" data-reveal style="--rd:120ms">
            {tr('land.how_lead')}
          </p>
        </div>

        <div class="steps">
          <article class="step" data-reveal="scale" data-step>
            <p class="step__kick">
              <b>01</b> / {tr('land.how_s1_label')}
            </p>
            <h3>{tr('land.how_s1_h')}</h3>
            <p>{tr('land.how_s1_p')}</p>
            <div class="step__mini">
              <div class="dropzone">
                <Mark size={22} />
                <span>{tr('land.how_drop')}</span>
              </div>
              <div class="mini-chips">
                <span class="mini-chip">
                  <IcPdf width="11" height="11" />
                  Doudna_2024.pdf
                </span>
                <span class="mini-chip">
                  <IcYouTube width="11" height="11" />
                  {tr('land.prev_lecture')}
                </span>
              </div>
            </div>
          </article>

          <article class="step" data-reveal="scale" style="--rd:90ms" data-step>
            <p class="step__kick">
              <b>02</b> / {tr('land.how_s2_label')}
            </p>
            <h3>{tr('land.how_s2_h')}</h3>
            <p>{tr('land.how_s2_p')}</p>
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
                  <span>{tr('land.prev_lecture')}</span>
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
              <b>03</b> / {tr('land.how_s3_label')}
            </p>
            <h3>{tr('land.how_s3_h')}</h3>
            <p>{tr('land.how_s3_p')}</p>
            <div class="step__mini">
              <div class="brief-mini">
                <p class="doc-kick">{tr('land.h_takeaways')}</p>
                <p style="font-size:11.5px;font-weight:500;letter-spacing:-0.02em;line-height:1.3">
                  {tr('land.prev_h')}
                </p>
                <div class="skel" style="width:92%"></div>
                <div class="skel" style="width:74%"></div>
              </div>
              <div class="tool-pills">
                {(['land.tab_flashcards', 'land.tab_quiz', 'land.tab_report', 'land.tab_mindmap', 'land.tab_chat'] as const).map(
                  (k, i) => (
                    <span class="tool-pill" style={`--i:${i}`}>
                      {tr(k)}
                    </span>
                  )
                )}
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}

/* ═════════════════════════════════════════════════════ the brief */
const TheBrief = () => {
  const tr = useT()
  const BRIEF = briefContent(tr)
  return (
    <section class="section brief-sec" id="brief" aria-labelledby="brief-h">
      <div class="shell">
        <div class="sec-head">
          <span class="kicker" data-reveal>
            <i class="rule"></i>
            {tr('land.brief_kicker')}
          </span>
          <h2 id="brief-h" class="display grad-text" data-reveal style="--rd:60ms">
            {tr('land.brief_h_1')} <span class="thin serif-accent">{tr('land.brief_h_2')}</span>
          </h2>
          <p class="lead" data-reveal style="--rd:120ms">
            {tr('land.brief_lead')}
          </p>
        </div>

        <div class="brief-wrap">
          <span class="annot annot--l" data-reveal>
            {tr('land.brief_annot_l')}
            <i class="lead-line"></i>
          </span>
          <span class="annot annot--r" data-reveal>
            <i class="lead-line"></i>
            {tr('land.brief_annot_r')}
          </span>

          <article class="brief-doc" data-reveal="scale">
            <header class="brief-doc__meta">
              <Lockup size={19} />
              <span class="mono" style="color:var(--ink-4)">
                {tr('land.brief_meta', { n: 4 })}
              </span>
            </header>

            <h3 class="subject">
              {tr('land.brief_subject')} <em>{tr('land.brief_subject_em')}</em>
            </h3>
            <p class="sub">{BRIEF.sub}</p>

            <div class="brief-body">
              <section>
                <h4>{tr('land.h_takeaways')}</h4>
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
                <h4>{tr('land.h_concepts')}</h4>
                <dl>
                  {BRIEF.concepts.map((c) => (
                    <>
                      <dt>{c.t}</dt>
                      <dd>{c.d}</dd>
                    </>
                  ))}
                </dl>
              </section>

              <section>
                <h4>{tr('land.h_facts')}</h4>
                <ul>
                  {BRIEF.facts.map((f) => (
                    <li>
                      <span>{f}</span>
                    </li>
                  ))}
                  <li>
                    <span>
                      {tr('land.c_f4')} <span class="src-tag">{tr('land.c_f4_tag')}</span>
                    </span>
                  </li>
                </ul>
              </section>

              <section>
                <h4>{tr('land.h_process')}</h4>
                <ul>
                  {BRIEF.process.map((p) => (
                    <li>
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section class="cheat-block">
                <h4 class="serif-accent">{tr('land.h_cheat')}</h4>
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
}

/* ═════════════════════════════════════════════════════ bento tools */
const Bento = () => {
  const tr = useT()
  const MINDMAP = mindmapContent(tr)
  const nodeById = (id: string) => (id === 'root' ? MINDMAP.root : MINDMAP.nodes.find((n) => n.id === id)!)

  return (
    <section class="section" id="tools" aria-labelledby="tools-h">
      <div class="shell">
        <div class="sec-head">
          <span class="kicker" data-reveal>
            <i class="rule"></i>
            {tr('land.bento_kicker')}
          </span>
          <h2 id="tools-h" class="display grad-text" data-reveal style="--rd:60ms">
            {tr('land.bento_h_1')} <span class="thin serif-accent">{tr('land.bento_h_2')}</span>
          </h2>
        </div>

        <div class="bento">
          {/* ---- flashcards */}
          <article class="tile t-flash" data-reveal="scale" data-tile>
            <div class="tile__head">
              <h3>{tr('land.tab_flashcards')}</h3>
              <span class="tile__count" id="bento-fc-count">
                {tr('site.fc_count', { n: 3, total: 12 })}
              </span>
            </div>
            <p>{tr('land.flash_p')}</p>
            <div class="flash-stage">
              <button class="flash" type="button" id="bento-flash" data-flipped="false" aria-pressed="false">
                <span class="flash__face">
                  <span class="flash__q">{tr('land.flash_q')}</span>
                  <span class="flash__foot">
                    <span>{tr('land.flash_reveal')}</span>
                    <Mark size={14} showRing={false} />
                  </span>
                </span>
                <span class="flash__face flash__face--back">
                  <span class="flash__q">{tr('land.flash_a')}</span>
                  <span class="flash__foot">
                    <span>{tr('land.flash_src')}</span>
                    <Mark size={14} showRing={false} />
                  </span>
                </span>
              </button>
            </div>
          </article>

          {/* ---- quiz */}
          <article class="tile t-quiz" data-reveal="scale" style="--rd:70ms" data-tile>
            <div class="tile__head">
              <h3>{tr('land.tab_quiz')}</h3>
              <IcQuiz width="16" height="16" style="color:var(--ink-4)" />
            </div>
            <p>{tr('land.quiz_p')}</p>
            <div class="quiz" id="bento-quiz" data-right="2">
              <p class="quiz__q">{tr('land.quiz_q')}</p>
              <button class="quiz__opt" type="button" data-i="0">
                <i>A</i>
                {tr('land.quiz_a')}
              </button>
              <button class="quiz__opt" type="button" data-i="1">
                <i>B</i>
                {tr('land.quiz_b')}
              </button>
              <button class="quiz__opt" type="button" data-i="2">
                <i>C</i>
                {tr('land.quiz_c')}
              </button>
              <p class="quiz__fb" id="bento-quiz-fb"></p>
            </div>
          </article>

          {/* ---- report */}
          <article class="tile t-report" data-reveal="scale" style="--rd:140ms" data-tile>
            <div class="tile__head">
              <h3>{tr('land.tab_report')}</h3>
            </div>
            <p>{tr('land.report_p')}</p>
            <div class="report" aria-hidden="true">
              <h5>{tr('land.report_h')}</h5>
              <div class="rl" style="width:96%"></div>
              <div class="rl" style="width:88%"></div>
              <div class="rl" style="width:92%"></div>
              <div class="rl" style="width:64%"></div>
              <p class="rk">{tr('land.report_k')}</p>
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
              <h3>{tr('land.tab_mindmap')}</h3>
              <IcMap width="16" height="16" style="color:var(--ink-4)" />
            </div>
            <p>{tr('land.map_p')}</p>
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
              <h3>{tr('land.tab_chat')}</h3>
              <IcChat width="16" height="16" style="color:var(--ink-4)" />
            </div>
            <p>{tr('land.chat_p')}</p>
            <div class="chat">
              <div class="bubble bubble--me" style="--i:0">
                {tr('land.chat_me')}
              </div>
              <div class="bubble bubble--ai" style="--i:1">
                {tr('land.chat_ai_1')}
                <b>{tr('land.chat_ai_b')}</b>
                {tr('land.chat_ai_2')}
                <span class="cite-chip">
                  <Icon name="play" class="cite-chip__ic" width="10" height="10" />
                  {tr('land.chat_cite')}
                </span>
              </div>
              <form class="chat__input" onsubmit="return false">
                <input type="text" placeholder={tr('land.chat_placeholder')} aria-label={tr('land.chat_placeholder')} />
                <button class="icon-btn" type="button" aria-label={tr('land.chat_send')}>
                  <IcSend />
                </button>
              </form>
            </div>
          </article>
        </div>

        <p class="bento-note" data-reveal>
          <b>{tr('land.bento_note_b')}</b> {tr('land.bento_note')}
        </p>
      </div>
    </section>
  )
}

/* ═════════════════════════════════════════════════════ sources strip */
const SourcesStrip = () => {
  const tr = useT()
  const items = [
    { Icon: IcPdf, key: 'land.src_pdf', fmt: '.pdf' },
    { Icon: IcDoc, key: 'land.src_docx', fmt: '.docx' },
    { Icon: IcText, key: 'land.src_txt', fmt: '.txt' },
    { Icon: IcImage, key: 'land.src_png', fmt: '.png' },
    { Icon: IcImage, key: 'land.src_jpg', fmt: '.jpg' },
    { Icon: IcYouTube, key: 'land.src_yt', fmt: 'url' },
    { Icon: IcText, key: 'land.src_paste', fmt: '⌘V' }
  ] as const
  return (
    <section class="marq" id="sources" aria-label={tr('land.marq_aria')}>
      <div class="marq__track">
        {[0, 1].map(() =>
          items.map((it) => (
            <span class="marq__item">
              <it.Icon />
              {tr(it.key)}
              <span class="fmt">{it.fmt}</span>
            </span>
          ))
        )}
      </div>
    </section>
  )
}

/* ═════════════════════════════════════════════════════ use cases */
const Cases = () => {
  const tr = useT()
  return (
    <section class="section" id="cases" aria-labelledby="cases-h">
      <div class="shell">
        <div class="sec-head">
          <span class="kicker" data-reveal>
            <i class="rule"></i>
            {tr('land.cases_kicker')}
          </span>
          <h2 id="cases-h" class="display grad-text" data-reveal style="--rd:60ms">
            {tr('land.cases_h_1')} <span class="thin serif-accent">{tr('land.cases_h_2')}</span>
          </h2>
        </div>

        <div class="cases">
          <article class="case" data-reveal="scale">
            <p class="case__who">{tr('land.case1_who')}</p>
            <blockquote>
              {tr('land.case1_q')} <em>{tr('land.case1_q_em')}</em>
            </blockquote>
            <div class="case__ba">
              <span class="before">{tr('land.case1_before')}</span>
              <IcArrow />
              <span class="after">{tr('land.case1_after')}</span>
            </div>
          </article>

          <article class="case" data-reveal="scale" style="--rd:90ms">
            <p class="case__who">{tr('land.case2_who')}</p>
            <blockquote>
              {tr('land.case2_q')} <em>{tr('land.case2_q_em')}</em>
            </blockquote>
            <div class="case__ba">
              <span class="before">{tr('land.case2_before')}</span>
              <IcArrow />
              <span class="after">{tr('land.case2_after')}</span>
            </div>
          </article>

          <article class="case" data-reveal="scale" style="--rd:180ms">
            <p class="case__who">{tr('land.case3_who')}</p>
            <blockquote>
              {tr('land.case3_q')} <em>{tr('land.case3_q_em')}</em>
            </blockquote>
            <div class="case__ba">
              <span class="before">{tr('land.case3_before')}</span>
              <IcArrow />
              <span class="after">{tr('land.case3_after')}</span>
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}

/* ═════════════════════════════════════════════════════ about */
const About = () => {
  const tr = useT()
  return (
    <section class="section about" id="about" aria-labelledby="about-h">
      <div class="shell about__grid">
        <div class="about__intro" data-reveal>
          <span class="kicker">
            <i class="rule"></i>
            {tr('land.about_kicker')}
          </span>
          <h2 id="about-h" class="display grad-text">
            {tr('land.about_h_1')} <span class="thin serif-accent">{tr('land.about_h_2')}</span>
          </h2>
          <p class="lead">{tr('land.about_lead')}</p>
          <p>{tr('land.about_p')}</p>
        </div>
        <div class="about__details">
          <article class="about-card" data-reveal="scale">
            <p class="about-card__label">{tr('land.about_goal_label')}</p>
            <h3>{tr('land.about_goal_h')}</h3>
            <p>{tr('land.about_goal_p')}</p>
          </article>
          <article class="about-card" data-reveal="scale" style="--rd:80ms">
            <p class="about-card__label">{tr('land.about_team_label')}</p>
            <div class="team-list">
              <div>
                <strong>Emad Khan</strong>
                <span>{tr('land.about_roll', { n: '202403040' })}</span>
              </div>
              <div>
                <strong>Shreyas Kharat</strong>
                <span>{tr('land.about_roll', { n: '202403041' })}</span>
              </div>
            </div>
          </article>
          <article class="about-card about-card--wide" data-reveal="scale" style="--rd:140ms">
            <p class="about-card__label">{tr('land.about_tech_label')}</p>
            <h3>{tr('land.about_tech_h')}</h3>
            <p>{tr('land.about_tech_p')}</p>
          </article>
        </div>
      </div>
    </section>
  )
}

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
