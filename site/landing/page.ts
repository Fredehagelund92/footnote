import { ring } from '../shared/ground.ts'
import * as meaning from './meaning.ts'
import { dot, spark, type SparkState } from './spark.ts'

/*
  The landing page below its first screen (landing/pages/index.astro): the definitions window, the
  tour of real screens, the week picked along the Orders line, the thread that becomes a note, the
  two chats with Claude, what arrives as it scrolls into view, and the light that follows the
  pointer over a window. With reduced motion nothing arrives, walks or plays: everything is there,
  the tour and the doors wait for a press, the line waits for a drag or a key, and the two chats
  are finished.
*/

export function page() {
  const moving = document.documentElement.classList.contains('anim')
  definitions()
  scrub(moving)
  const tour = walk(moving)
  said(moving)
  chats(moving)
  arrive(moving, tour)
  if (moving) glow()
}

/** Pressing a metric, in the list or in a tree, opens it. */
function definitions() {
  const root = document.querySelector<HTMLElement>('#def')
  if (!root) return
  const list = [...root.querySelectorAll<HTMLButtonElement>('.side button[data-m]')]
  const parts = [...root.querySelectorAll<HTMLElement>('[data-metric]')]
  root.addEventListener('click', (e) => {
    const button =
      e.target instanceof Element ? e.target.closest<HTMLElement>('button[data-m]') : null
    if (!button) return
    const key = button.dataset.m!
    for (const b of list) b.setAttribute('aria-pressed', String(b.dataset.m === key))
    for (const part of parts) part.hidden = part.dataset.metric !== key
    if (!list.includes(button as HTMLButtonElement))
      root.querySelector('.def-main:not([hidden]) h3')?.scrollIntoView({ block: 'nearest' })
  })
}

/**
 * Meaning, not numbers: the question asks about the week picked on the Orders line, by a drag, a
 * press or the arrow keys, and what Footnote matches and what the agent says follow it. Once in
 * view, with motion, the cursor walks from late June over the stop to mid August, then waits; a
 * touch or a key ends the walk. Without motion it opens on mid August as the page was built.
 */
function scrub(moving: boolean) {
  const root = document.querySelector<HTMLElement>('#sb')
  if (!root) return
  const $ = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const chart = $('.sb-chart')
  const range = $<HTMLInputElement>('.sb-range')
  const cursor = $('.sb-cur')
  const point = $('.sb-pt')
  const flag = $('.sb-flag')
  const says = $('.sb-says')
  const live = $('#sb-live')
  let shown = meaning.opening

  /** Week i on the chart and in words; `told` also says it to a screen reader. */
  function show(i: number, told = false) {
    const at = meaning.at(i)
    cursor.style.left = `${at.x * 100}%`
    point.style.top = `${at.y * 100}%`
    const edge = at.x * 100
    flag.style.transform = `translateX(${edge < 8 ? -10 : edge > 92 ? -90 : -50}%)`
    if (i === shown) return
    const was = meaning.week(shown)
    const week = meaning.week(i)
    shown = i
    flag.textContent = week.day.replace(/ \d{4}$/, '')
    root!.classList.toggle('in-note', week.applies)
    $('.sb-date').textContent = week.day
    range.setAttribute('aria-valuetext', `Week of ${week.day}`)
    $('.sb-move').textContent = week.move
    $('.sb-dates').classList.toggle('ok', week.applies)
    $('.sb-dtext').textContent = week.dates
    $('.sb-hit').hidden = !week.applies
    $('.sb-miss').hidden = week.applies
    says.textContent = week.says
    if (week.applies) {
      const ref = document.createElement('span')
      ref.className = 'ref'
      ref.setAttribute('role', 'img')
      ref.setAttribute('aria-label', 'Footnote 1')
      ref.textContent = '1'
      says.append(ref)
    }
    if (told)
      live.textContent = `${week.applies ? 'Checked' : 'Not found'}. Your agent says: ${week.says}`
    if (moving && was.applies !== week.applies) {
      says.classList.remove('swap')
      void says.offsetWidth
      says.classList.add('swap')
      if (week.applies) light()
    }
  }

  /** The ring where the line falls, of the chart's own dots. */
  function light() {
    const at = meaning.at(meaning.stop)
    for (const dot of ring(
      at.x * chart.clientWidth,
      at.y * chart.clientHeight,
      chart.clientWidth,
      chart.clientHeight,
    )) {
      const lit = document.createElement('i')
      lit.className = 'sb-lit'
      lit.setAttribute('aria-hidden', 'true')
      lit.style.left = `${dot.x}px`
      lit.style.top = `${dot.y}px`
      lit.style.setProperty('--t', `${dot.delay}ms`)
      lit.style.setProperty('--a', String(dot.strength))
      chart.append(lit)
      lit.addEventListener('animationend', () => lit.remove())
    }
  }

  let glide = 0
  let used = false
  function end() {
    cancelAnimationFrame(glide)
    glide = 0
    root!.classList.remove('glide')
  }
  range.addEventListener('input', () => {
    end()
    used = true
    root.classList.add('used')
    show(Number(range.value), true)
  })
  const touched = () => {
    used = true
    end()
  }
  range.addEventListener('pointerdown', touched)
  range.addEventListener('keydown', touched)
  root.classList.toggle('in-note', meaning.week(shown).applies)
  if (!moving) return

  range.value = String(meaning.walkFrom)
  show(meaning.walkFrom)
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      seen.disconnect()
      window.setTimeout(() => {
        if (used) return
        const from = meaning.walkFrom
        const to = meaning.opening
        const t0 = performance.now()
        root.classList.add('glide')
        const tick = (now: number) => {
          const k = Math.min(1, (now - t0) / 2200)
          const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2
          const i = Math.round(from + (to - from) * e)
          range.value = String(i)
          show(i)
          if (k < 1) glide = requestAnimationFrame(tick)
          else end()
        }
        glide = requestAnimationFrame(tick)
      }, 500)
    },
    { threshold: 0.35 },
  )
  seen.observe(root)
}

/**
 * The tour: one real screen of the app per tab, the arrow keys moving between them. While it is
 * on screen and nobody has touched it, it walks by itself; hover or focus holds it, a press ends it.
 */
function walk(moving: boolean) {
  const tour = document.querySelector<HTMLElement>('#tour')
  if (!tour) return undefined
  const tabs = [...tour.querySelectorAll<HTMLButtonElement>('[role=tab]')]
  const shot = tour.querySelector<HTMLElement>('#shot')!
  const [light, dark] = [...shot.querySelectorAll('img')]
  let auto = moving
  let hold = false
  let seen = false
  let turn = 0
  if (moving)
    for (const tab of tabs)
      for (const src of [tab.dataset.light!, tab.dataset.dark!]) new Image().src = src

  function pick(tab: HTMLButtonElement, focus = false) {
    for (const t of tabs) {
      const on = t === tab
      t.setAttribute('aria-selected', String(on))
      t.tabIndex = on ? 0 : -1
    }
    const set = () => {
      light!.src = tab.dataset.light!
      dark!.src = tab.dataset.dark!
      light!.alt = dark!.alt = tab.dataset.alt!
      shot.classList.remove('swap')
    }
    if (moving) {
      shot.classList.add('swap')
      window.setTimeout(set, 200)
    } else set()
    if (focus) tab.focus()
  }
  function arm() {
    clearTimeout(turn)
    tour!.classList.remove('run')
    if (!auto || hold || !seen) return
    void tour!.offsetWidth
    tour!.classList.add('run')
    turn = window.setTimeout(() => {
      const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true')
      pick(tabs[(i + 1) % tabs.length]!)
      arm()
    }, 6000)
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      auto = false
      arm()
      pick(tab)
    })
    tab.addEventListener('keydown', (e) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : step && i + step
      if (to === undefined) return
      e.preventDefault()
      auto = false
      arm()
      pick(tabs[(to + tabs.length) % tabs.length]!, true)
    })
  })
  const holding = (on: boolean) => () => {
    hold = on
    arm()
  }
  tour.addEventListener('pointerenter', holding(true))
  tour.addEventListener('pointerleave', holding(false))
  tour.addEventListener('focusin', holding(true))
  tour.addEventListener('focusout', holding(false))
  return {
    root: tour,
    seen(on: boolean) {
      seen = on
      arm()
    },
  }
}

/**
 * The thread that becomes a note (#said-demo, landing/components/Said.astro): its two doors are
 * tabs, the arrow keys moving between them, and each shows its own way into the draft. With motion
 * the window plays once as it scrolls into view: each part arrives at its `data-at`, in ms, and a
 * button is pressed at its `data-press`. A door picked after that plays the draft's pane again.
 */
function said(moving: boolean) {
  const root = document.querySelector<HTMLElement>('#said-demo')
  if (!root) return
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role=tab]')]
  const draft = root.querySelector<HTMLElement>('.p-draft')!
  const timers = new Map<HTMLElement, number>()
  let played = false
  const play = (scope: HTMLElement, from: number) => parts(scope, from, timers)
  function pick(tab: HTMLButtonElement, focus = false) {
    const changed = tab.getAttribute('aria-selected') !== 'true'
    for (const t of tabs) {
      const on = t === tab
      t.setAttribute('aria-selected', String(on))
      t.tabIndex = on ? 0 : -1
      root!.querySelector<HTMLElement>(`#${t.getAttribute('aria-controls')}`)!.hidden = !on
    }
    if (focus) tab.focus()
    if (moving && played && changed)
      play(draft, Number(draft.querySelector<HTMLElement>('[data-at]')!.dataset.at))
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => pick(tab))
    tab.addEventListener('keydown', (e) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : step && i + step
      if (to === undefined) return
      e.preventDefault()
      pick(tabs[(to + tabs.length) % tabs.length]!, true)
    })
  })
  if (!moving) return
  const flow = root.querySelector<HTMLElement>('.flow')!
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries[0]!.isIntersecting) return
      seen.disconnect()
      played = true
      // A beat after the window itself has arrived.
      play(flow, -400)
    },
    { threshold: 0.3 },
  )
  seen.observe(flow)
}

/**
 * Plays the parts in `scope` again from `from` ms, those before it at once: each part with a
 * `data-at` arrives (`on`) and each with a `data-press` is pressed at that many ms.
 */
function parts(scope: HTMLElement, from: number, timers: Map<HTMLElement, number>) {
  const steps = [
    ...[...scope.querySelectorAll<HTMLElement>('[data-at]')].map((el) => ({
      el,
      at: Number(el.dataset.at),
      mark: 'on',
    })),
    ...[...scope.querySelectorAll<HTMLElement>('[data-press]')].map((el) => ({
      el,
      at: Number(el.dataset.press),
      mark: 'pressed',
    })),
  ]
  for (const { el, mark } of steps) {
    clearTimeout(timers.get(el))
    el.classList.remove(mark)
  }
  void scope.offsetWidth
  for (const { el, at, mark } of steps)
    timers.set(
      el,
      window.setTimeout(() => el.classList.add(mark), Math.max(0, at - from)),
    )
}

/**
 * The two chats (#ag, landing/components/Chats.astro): the same question asked of Claude without
 * Footnote and with it. With motion they play once as they scroll into view, and the replay button
 * plays them again: the question is typed and sent in both, then each chat runs at the pace of its
 * real run (`data-ms`), so the one with Footnote finishes first. The Claude mark steps through its
 * frames (landing/spark.ts) and stays in place; a running tool's name shimmers and its calls count
 * up; Footnote's reply unfolds, its line lands and the dots between the chats light in a ring; the
 * answers stream in, and each one's sentence that matters is marked. Without motion it is finished.
 */
function chats(moving: boolean) {
  const root = document.querySelector<HTMLElement>('#ag')
  if (!root || !moving) return
  const $ = (scope: ParentNode, selector: string) => scope.querySelector<HTMLElement>(selector)!
  const panes = {
    without: $(root, '[data-pane="without"]'),
    with: $(root, '[data-pane="with"]'),
  }
  type Pane = keyof typeof panes
  const field = $(root, '.ag-ring')
  const bodies = [...root.querySelectorAll<HTMLElement>('.ag-body')]
  const bar = $(root, '.ag-progress i')
  const replay = $(root, '.ag-replay')
  const length = Number(root.dataset.length)
  const thinking = Number(root.dataset.thinking)
  const question = $(panes.with, '[data-k="ask"]').textContent ?? ''
  let timers: number[] = []
  let sparks: Partial<Record<Pane, number>> = {}
  let playing = false
  const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms))
  const on = (el: Element, mark = 'on') => el.classList.add(mark)

  // The answers arrive a word at a time, so each word is its own element.
  for (const say of root.querySelectorAll<HTMLElement>('[data-stream]')) {
    const walk = (node: Node) => {
      // A copy of the list, as the loop replaces its nodes.
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType !== Node.TEXT_NODE) {
          walk(child)
          continue
        }
        const words = document.createDocumentFragment()
        for (const part of (child.textContent ?? '').split(/(\s+)/)) {
          if (!part) continue
          if (!part.trim()) {
            words.append(part)
            continue
          }
          const w = document.createElement('span')
          w.className = 'ag-w'
          w.textContent = part
          words.append(w)
        }
        child.replaceWith(words)
      }
    }
    walk(say)
  }

  /** Both chats keep the height they end at, side by side the taller one's, so nothing jumps. */
  function fit() {
    if (playing) return
    const folds = [...root!.querySelectorAll('.ag-fold')]
    root!.classList.add('still')
    for (const el of folds) el.classList.add('open')
    for (const body of bodies) body.style.minHeight = ''
    const heights = bodies.map((body) => body.scrollHeight)
    const side = getComputedStyle($(root!, '.ag-wins')).gridTemplateColumns.split(' ').length > 1
    bodies.forEach((body, i) => {
      body.style.minHeight = `${side ? Math.max(...heights) : heights[i]}px`
    })
    for (const el of folds) if (!el.closest('.played')) el.classList.remove('open')
    void root!.offsetWidth
    root!.classList.remove('still')
  }

  /** The Claude mark in a state: its frames, one every few tens of ms; entrance then `then`. */
  function mark(pane: Pane, state: SparkState, then?: SparkState) {
    const el = $(panes[pane], '.ag-spark')
    const path = el.querySelector('path')!
    const centre = el.querySelector('circle')!
    window.clearInterval(sparks[pane])
    on(el)
    const { ms, once, d } = spark[state]
    let i = 0
    const show = () => {
      path.setAttribute('d', d[i]!)
      centre.setAttribute('r', dot(state, i))
    }
    show()
    if (!ms) return
    sparks[pane] = window.setInterval(() => {
      i += 1
      if (i === d.length) {
        if (once) {
          window.clearInterval(sparks[pane])
          if (then) mark(pane, then)
          return
        }
        i = 0
      }
      show()
    }, ms)
  }

  function type(pane: Pane) {
    const composer = $(panes[pane], '.ag-composer')
    const typed = $(composer, '.ag-typed')
    on(composer, 'focus')
    $(composer, '.ag-ph').hidden = true
    let ms = 0
    for (let i = 1; i <= question.length; i++) {
      ms += 22 + ((i * 7) % 4) * 6
      at(ms, () => (typed.textContent = question.slice(0, i)))
    }
  }
  function send(pane: Pane) {
    const composer = $(panes[pane], '.ag-composer')
    const button = $(composer, '.ag-send')
    button.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(.86)' }, { transform: 'scale(1)' }],
      {
        duration: 200,
        easing: 'cubic-bezier(0.165, 0.84, 0.44, 1)',
      },
    )
    composer.classList.remove('focus')
    $(composer, '.ag-typed').textContent = ''
    $(composer, '.ag-ph').hidden = false
    on(button, 'busy')
    on($(panes[pane], '[data-k="ask"]'))
  }
  /** A tool row runs for `ms`, its calls counting up, then rests with its chevron. */
  function tool(pane: Pane, key: string, ms: number) {
    const row = $(panes[pane], `[data-k="${key}"]`)
    row.classList.add('on', 'run')
    const count = row.querySelector<HTMLElement>('[data-count]')
    const n = Number(count?.dataset.count ?? 1)
    for (let i = 1; i <= n; i++)
      at(((i - 1) * ms) / n, () => {
        if (count) count.textContent = `${i} ${i === 1 ? 'call' : 'calls'}`
      })
    at(ms, () => {
      row.classList.remove('run')
      on(row, 'done')
    })
  }
  /** An answer's words, in uneven bursts as a model writes. */
  function stream(pane: Pane, key: string) {
    const say = $(panes[pane], `[data-k="${key}"]`)
    on(say)
    mark(pane, 'writing')
    let ms = 0
    for (const [i, w] of [...say.querySelectorAll('.ag-w')].entries()) {
      ms += 52 * (0.6 + ((i * 7) % 5) * 0.2)
      at(ms, () => on(w))
    }
  }
  /** Footnote's line lands: the dots between the two chats light in a ring beside it. */
  function land(el: HTMLElement) {
    const box = field.getBoundingClientRect()
    const spot = el.getBoundingClientRect()
    // The field is centred, so its columns sit half a width from its left, not half a pitch.
    const shift = ((box.width / 2) % 28) - 14
    for (const lit of ring(
      spot.left - box.left - shift,
      spot.top + spot.height / 2 - box.top,
      box.width,
      box.height,
    )) {
      const dotEl = document.createElement('i')
      dotEl.className = 'ag-lit'
      dotEl.style.left = `${lit.x + shift}px`
      dotEl.style.top = `${lit.y}px`
      dotEl.style.setProperty('--t', `${lit.delay}ms`)
      dotEl.style.setProperty('--a', String(lit.strength))
      field.append(dotEl)
      dotEl.addEventListener('animationend', () => dotEl.remove())
    }
  }
  function rest(pane: Pane) {
    $(panes[pane], '.ag-send').classList.remove('busy')
    mark(pane, 'idle')
  }

  function reset() {
    timers.forEach(clearTimeout)
    timers = []
    Object.values(sparks).forEach((id) => window.clearInterval(id))
    sparks = {}
    root!.classList.add('still')
    root!.classList.remove('played')
    for (const el of root!.querySelectorAll('.on, .run, .done, .open, .busy, .focus'))
      el.classList.remove('on', 'run', 'done', 'open', 'busy', 'focus')
    for (const el of root!.querySelectorAll<HTMLElement>('.ag-typed')) el.textContent = ''
    for (const el of root!.querySelectorAll<HTMLElement>('.ag-ph')) el.hidden = false
    for (const el of root!.querySelectorAll<HTMLElement>('[data-count]')) el.textContent = '1 call'
    field.replaceChildren()
    void root!.offsetWidth
    root!.classList.remove('still')
  }

  function play() {
    reset()
    playing = true
    const done = (pane: Pane) => thinking + Number(panes[pane].dataset.ms)
    bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration: length,
      easing: 'linear',
      fill: 'forwards',
    })
    const steps: [number, () => void][] = [
      [700, () => (type('without'), type('with'))],
      [thinking - 400, () => (send('without'), send('with'))],
      [
        thinking,
        () => (mark('without', 'entrance', 'thinking'), mark('with', 'entrance', 'thinking')),
      ],
      [
        thinking + 500,
        () => (
          tool('without', 'figs', done('without') - 8200 - thinking - 500),
          tool('with', 'fn', 1300)
        ),
      ],
      // With Footnote: the reply unfolds, its line lands, then the figures, then the answer.
      [
        thinking + 1900,
        () => (on($(panes.with, '[data-k="fn"]'), 'open'), on($(panes.with, '.ag-fold'), 'open')),
      ],
      [thinking + 2300, () => (on($(panes.with, '.ag-check')), land($(panes.with, '.ag-check')))],
      [thinking + 2800, () => on($(panes.with, '.ag-note'))],
      [thinking + 3100, () => tool('with', 'figs', 900)],
      [thinking + 4200, () => stream('with', 'say0')],
      [done('with') - 900, () => on($(panes.with, '[data-k="say0"] .ag-hl'))],
      [done('with'), () => rest('with')],
      // Without it: the figures, many calls, then an answer with no reason in it.
      [done('without') - 7500, () => stream('without', 'say0')],
      [done('without') - 5200, () => on($(panes.without, '[data-k="say0"] .ag-hl'))],
      [done('without') - 4200, () => stream('without', 'say1')],
      [done('without'), () => rest('without')],
      [length, () => ((playing = false), root!.classList.add('played'))],
    ]
    for (const [ms, fn] of steps) at(ms, fn)
  }

  fit()
  // Refit when the width changes; the heights it sets change only the height.
  let width = root.clientWidth
  new ResizeObserver(() => {
    if (root.clientWidth === width) return
    width = root.clientWidth
    fit()
  }).observe(root)
  reset()
  replay.addEventListener('click', play)
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries[0]!.isIntersecting) return
      seen.disconnect()
      play()
    },
    { threshold: 0.3 },
  )
  seen.observe(root)
}

/** What scrolls into view arrives once. The statement's words come up to full strength in reading order. */
function arrive(moving: boolean, tour: ReturnType<typeof walk>) {
  const statement = document.querySelector<HTMLElement>('#state')
  if (statement && moving) {
    let n = 0
    // A copy of the list, as the loop replaces its nodes.
    for (const node of Array.from(statement.childNodes)) {
      if (node.nodeType !== Node.TEXT_NODE && node.nodeName !== 'B') continue
      const words = document.createDocumentFragment()
      for (const w of (node.textContent ?? '').split(/(\s+)/)) {
        if (!w.trim()) {
          words.append(w)
          continue
        }
        const span = document.createElement('span')
        span.className = 'sw'
        span.style.setProperty('--i', String(n++))
        span.textContent = w
        words.append(span)
      }
      if (node.nodeType === Node.TEXT_NODE) node.replaceWith(words)
      else {
        node.textContent = ''
        node.appendChild(words)
      }
    }
  }
  const parts = [...document.querySelectorAll<HTMLElement>('.rv')]
  if (!moving) {
    for (const part of parts) part.classList.add('in')
    return
  }
  const seen = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        e.target.classList.add('in')
        seen.unobserve(e.target)
      }
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.12 },
  )
  for (const part of parts) seen.observe(part)
  if (tour)
    new IntersectionObserver((entries) => tour.seen(entries[0]!.isIntersecting), {
      threshold: 0.4,
    }).observe(tour.root)
}

/** A light that follows the pointer over a window: a soft pool inside, a brighter stretch of its hairline. */
function glow() {
  for (const el of document.querySelectorAll<HTMLElement>('.glow'))
    el.addEventListener('pointermove', (e) => {
      const box = el.getBoundingClientRect()
      el.style.setProperty('--mx', `${e.clientX - box.left}px`)
      el.style.setProperty('--my', `${e.clientY - box.top}px`)
    })
}
