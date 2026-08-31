/* ============================================================
   EDUSION — landing behaviour
   One physics. Everything choreographed to meaning.
   ============================================================ */
(function () {
  'use strict'

  const RM = window.matchMedia('(prefers-reduced-motion: reduce)')
  const reduced = () => RM.matches
  const $ = (s, r) => (r || document).querySelector(s)
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s))

  /* ── 1. hero load choreography ─────────────────────────── */
  requestAnimationFrame(() => document.body.classList.add('is-loaded'))

  /* ── 2. nav: stuck state + sliding indicator ────────────── */
  const navWrap = $('#nav-wrap')
  const indicator = $('#nav-indicator')
  const navLinks = $$('[data-nav]')

  let lastStuck = null
  const onScroll = () => {
    const stuck = window.scrollY > 40
    if (stuck !== lastStuck) {
      navWrap && navWrap.classList.toggle('is-stuck', stuck)
      lastStuck = stuck
    }
  }
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })

  const moveIndicator = (el) => {
    if (!indicator || !el) return
    const parent = el.parentElement
    const pr = parent.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    indicator.style.width = r.width + 'px'
    indicator.style.transform = `translate(${r.left - pr.left}px, -50%)`
    indicator.style.opacity = '1'
  }
  const clearIndicator = () => {
    if (!indicator) return
    const active = navLinks.find((l) => l.getAttribute('aria-current') === 'true')
    if (active) moveIndicator(active)
    else indicator.style.opacity = '0'
  }
  navLinks.forEach((l) => {
    l.addEventListener('mouseenter', () => moveIndicator(l))
    l.addEventListener('focus', () => moveIndicator(l))
  })
  const navList = $('#nav-links')
  navList && navList.addEventListener('mouseleave', clearIndicator)

  /* active-section tracking */
  const sectionIds = navLinks.map((l) => l.dataset.nav)
  const sections = sectionIds.map((id) => document.getElementById(id)).filter(Boolean)
  if (sections.length && 'IntersectionObserver' in window) {
    const secObs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return
          navLinks.forEach((l) => l.setAttribute('aria-current', String(l.dataset.nav === e.target.id)))
          clearIndicator()
        })
      },
      { rootMargin: '-45% 0px -50% 0px' }
    )
    sections.forEach((s) => secObs.observe(s))
  }
  window.addEventListener('resize', clearIndicator)

  /* ── 3. reveals ─────────────────────────────────────────── */
  if ('IntersectionObserver' in window) {
    const revObs = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return
          e.target.classList.add('is-in')
          obs.unobserve(e.target)
        })
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.08 }
    )
    $$('[data-reveal]').forEach((el) => revObs.observe(el))

    /* tiles + steps get their own once-only in-view class for internal staggers */
    const innerObs = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return
          e.target.classList.add('is-in')
          obs.unobserve(e.target)
        })
      },
      { threshold: 0.22 }
    )
    $$('[data-tile], [data-step]').forEach((el) => innerObs.observe(el))
  } else {
    $$('[data-reveal]').forEach((el) => el.classList.add('is-in'))
    $$('[data-tile], [data-step]').forEach((el) => el.classList.add('is-in'))
  }

  /* ── 4. hero living cursor: types two lines, then stops ── */
  const typeTarget = $('#hero-type-text')
  if (typeTarget) {
    const line =
      'Editing efficiency in vitro exceeds 80%. In vivo it collapses outside liver and eye — cargo arrival is the limit.'
    if (reduced()) {
      typeTarget.textContent = line
      const c = $('#hero-type .caret')
      c && c.remove()
    } else {
      let i = 0
      const tick = () => {
        typeTarget.textContent = line.slice(0, ++i)
        if (i < line.length) setTimeout(tick, 18 + Math.random() * 26)
        else
          setTimeout(() => {
            const c = $('#hero-type .caret')
            c && (c.style.animation = 'none') && void 0
            if (c) c.style.opacity = '0.35'
          }, 900)
      }
      setTimeout(tick, 1750)
    }
  }

  /* ── 5. compression: particle + replay ──────────────────── */
  const arc = $('#cmp-arc')
  const replay = $('#cmp-replay')
  if (replay && arc) {
    replay.addEventListener('click', () => {
      const stage = $('#cmp-stage')
      arc.classList.remove('replaying')
      // force reflow so the animation restarts cleanly
      void arc.offsetWidth
      arc.classList.add('replaying')
      if (stage) {
        stage.classList.remove('is-in')
        void stage.offsetWidth
        stage.classList.add('is-in')
      }
    })
  }

  /* "Watch it compress" → scroll to the stage and run it once */
  const watch = $('[data-watch]')
  if (watch) {
    watch.addEventListener('click', () => {
      const stage = $('#cmp-stage')
      const target = document.getElementById('compress')
      if (target) target.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' })
      setTimeout(
        () => {
          if (!stage) return
          stage.classList.remove('is-in')
          void stage.offsetWidth
          stage.classList.add('is-in')
          if (arc) {
            arc.classList.remove('replaying')
            void arc.offsetWidth
            arc.classList.add('replaying')
          }
        },
        reduced() ? 60 : 620
      )
    })
  }

  /* ── 6. bento flashcard ─────────────────────────────────── */
  const flash = $('#bento-flash')
  if (flash) {
    let n = 3
    flash.addEventListener('click', () => {
      const flipped = flash.dataset.flipped === 'true'
      flash.dataset.flipped = String(!flipped)
      flash.setAttribute('aria-pressed', String(!flipped))
      if (!flipped) {
        const count = $('#bento-fc-count')
        if (count && n < 12) count.textContent = ++n + ' / 12'
      }
    })
  }

  /* ── 7. bento quiz ──────────────────────────────────────── */
  const quiz = $('#bento-quiz')
  if (quiz) {
    const right = Number(quiz.dataset.right)
    const fb = $('#bento-quiz-fb')
    const opts = $$('.quiz__opt', quiz)
    opts.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (quiz.dataset.done) return
        quiz.dataset.done = '1'
        const i = Number(btn.dataset.i)
        btn.dataset.state = i === right ? 'right' : 'wrong'
        if (i !== right) opts[right].dataset.state = 'right'
        if (fb) {
          fb.textContent =
            i === right
              ? 'Correct. ApoE corona → hepatocyte LDL receptor. Over 90% of dose in 30 minutes.'
              : 'Liver. ApoE adsorbs in circulation and routes the particle to hepatocytes.'
          fb.classList.add('on')
        }
      })
    })
  }

  /* ── 8. mind map edge highlight ─────────────────────────── */
  const map = $('#bento-map')
  if (map) {
    const edges = $$('.map-edge', map)
    $$('.map-node', map).forEach((node) => {
      const id = node.dataset.node
      const on = () =>
        edges.forEach((e) => {
          const [a, b] = (e.dataset.edge || '').split(':')
          e.classList.toggle('hot', a === id || b === id)
        })
      const off = () => edges.forEach((e) => e.classList.remove('hot'))
      node.addEventListener('mouseenter', on)
      node.addEventListener('focus', on)
      node.addEventListener('mouseleave', off)
      node.addEventListener('blur', off)
    })
  }

  /* ── 9. elegant cursor (desktop, pointer-fine only) ─────── */
  if (matchMedia('(hover:hover) and (pointer:fine)').matches && !reduced()) {
    const dot = $('.cursor-dot')
    const ring = $('.cursor-ring')
    if (dot && ring) {
      let tx = 0,
        ty = 0,
        rx = 0,
        ry = 0,
        raf = null
      const loop = () => {
        rx += (tx - rx) * 0.16
        ry += (ty - ry) * 0.16
        ring.style.transform = `translate(${rx}px, ${ry}px)`
        raf = requestAnimationFrame(loop)
      }
      window.addEventListener(
        'pointermove',
        (e) => {
          tx = e.clientX
          ty = e.clientY
          dot.style.transform = `translate(${tx}px, ${ty}px)`
          if (!document.body.classList.contains('cursor-live')) document.body.classList.add('cursor-live')
          if (!raf) loop()
        },
        { passive: true }
      )
      document.addEventListener('pointerover', (e) => {
        const t = e.target
        const hot = t && t.closest && t.closest('a, button, .flash, .map-node, [role="button"]')
        document.body.classList.toggle('cursor-hot', !!hot)
      })
      document.addEventListener('pointerleave', () => document.body.classList.remove('cursor-live'))
    }
  }

  /* ── 10. smooth anchor scroll with nav offset ───────────── */
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]')
    if (!a) return
    const id = a.getAttribute('href').slice(1)
    if (!id) return
    const el = document.getElementById(id)
    if (!el) return
    e.preventDefault()
    el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' })
    history.replaceState(null, '', '#' + id)
  })
})()
