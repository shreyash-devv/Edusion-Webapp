/* ============================================================
   EDUSION: landing behaviour
   One physics. Everything choreographed to meaning.
   ============================================================ */
(function () {
  'use strict'

  /* translated strings (site.* namespace); falls back to the key if i18n.js is missing */
  var T = (window.EdusionI18n && window.EdusionI18n.t) || function (k) { return k }

  const RM = window.matchMedia('(prefers-reduced-motion: reduce)')
  const reduced = () => RM.matches
  const $ = (s, r) => (r || document).querySelector(s)
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s))

  /* ── 1. hero load choreography ─────────────────────────── */
  requestAnimationFrame(() => document.body.classList.add('is-loaded'))

  /* ── 2. nav: stuck state + active section ─────────────── */
  const navWrap = $('#nav-wrap')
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

  /* active-section tracking; a link can also own extra sections (data-nav-also) */
  const owner = {}
  navLinks.forEach((l) => {
    owner[l.dataset.nav] = l.dataset.nav
    ;(l.dataset.navAlso || '').split(/\s+/).filter(Boolean).forEach((id) => (owner[id] = l.dataset.nav))
  })
  const sections = Object.keys(owner).map((id) => document.getElementById(id)).filter(Boolean)
  if (sections.length && 'IntersectionObserver' in window) {
    const secObs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return
          const key = owner[e.target.id]
          navLinks.forEach((l) => {
            if (l.dataset.nav === key) l.setAttribute('aria-current', 'true')
            else l.removeAttribute('aria-current')
          })
        })
      },
      { rootMargin: '-45% 0px -50% 0px' }
    )
    sections.forEach((s) => secObs.observe(s))
  }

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
    const line = T('site.hero_line')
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

  /* ── 5. compression: auto-play on view, replay, "watch it" ─
     The finished state is the CSS default. Only when motion is allowed do we
     arm the stage (pieces hidden) and play it by adding .is-in. Replaying =
     drop .is-in (snaps back, transitions are off while armed), reflow, re-add. */
  const stage = $('#cmp-stage')
  const replay = $('#cmp-replay')
  let autoObs = null

  const playCompression = () => {
    if (!stage) return
    if (reduced()) {
      stage.classList.remove('is-armed', 'is-in')
      return
    }
    stage.classList.add('is-armed')
    stage.classList.remove('is-in')
    void stage.offsetWidth
    stage.classList.add('is-in')
  }
  const stopAuto = () => {
    if (autoObs) autoObs.disconnect()
    autoObs = null
  }

  if (stage && !reduced() && 'IntersectionObserver' in window) {
    stage.classList.add('is-armed')
    autoObs = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        stopAuto()
        playCompression()
      },
      { threshold: 0.3 }
    )
    autoObs.observe(stage)
  }

  replay &&
    replay.addEventListener('click', () => {
      stopAuto()
      playCompression()
    })

  /* "Watch it compress" → bring the section in under the nav, then play from the start */
  const watch = $('[data-watch]')
  if (watch && stage) {
    watch.addEventListener('click', () => {
      stopAuto()
      const head = $('#compress .sec-head') || stage
      const before = window.scrollY
      head.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' })
      let fired = false
      const go = () => {
        if (fired) return
        fired = true
        window.removeEventListener('scrollend', go)
        playCompression()
      }
      if (reduced() || Math.abs(head.getBoundingClientRect().top) < 2) return go()
      window.addEventListener('scrollend', go)
      setTimeout(go, window.scrollY === before ? 900 : 1100)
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
        if (count && n < 12) count.textContent = T('site.fc_count', { n: ++n, total: 12 })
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
          fb.textContent = T(i === right ? 'site.quiz_right' : 'site.quiz_wrong')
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
