// The tab works too: while a working mark runs anywhere on the page, the browser tab's tile runs the
// same mark, its loose dot stepping round the five arm places, 300 ms on each. A hidden tab's timer
// runs about once a second, so there it steps once a second. If the work ends while the tab is out
// of sight, a small blue dot waits on the tile until the tab is seen again. At rest the page's own
// icon links (favicon.ico and favicon.svg, `?v=3`) are back. With reduced motion the tile stays
// still and only the dot shows. See docs/design/logo.md and motion.md.

/** As the working mark: 300 ms on each arm place. */
export const TAB_STEP_MS = 300

/**
 * The logo's five arm places on its 48 grid (docs/design/logo.md), clockwise from the one that has
 * come loose: where each arm ends, and where its dot sits when it is the loose one. The working mark
 * (reading.tsx) and the tab draw from the same places.
 */
export const ARMS = [
  { x: 32.2, y: 35.3, dotX: 32.8, dotY: 36.1 },
  { x: 15.8, y: 35.3, dotX: 15.2, dotY: 36.1 },
  { x: 10.7, y: 19.7, dotX: 9.7, dotY: 19.4 },
  { x: 24, y: 10, dotX: 24, dotY: 9 },
  { x: 37.3, y: 19.7, dotX: 38.3, dotY: 19.4 },
]

/**
 * One 32 pixel frame of the tile as favicon.svg draws it (#111111, corners 8, the symbol at
 * `translate(4 4) scale(0.5)`), with the dot at `loose`, and the done dot when `done`. Null where
 * the browser cannot draw.
 */
function frame(loose: number, done: boolean): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const g = canvas.getContext('2d')
  if (!g) return null
  g.fillStyle = '#111111'
  g.beginPath()
  g.roundRect(0, 0, 32, 32, 8)
  g.fill()
  g.translate(4, 4)
  g.scale(0.5, 0.5)
  g.strokeStyle = g.fillStyle = '#ffffff'
  g.lineWidth = 10
  g.lineCap = 'round'
  ARMS.forEach((a, i) => {
    g.beginPath()
    if (i === loose) {
      g.arc(a.dotX, a.dotY, 4.5, 0, Math.PI * 2)
      g.fill()
    } else {
      g.moveTo(24, 24)
      g.lineTo(a.x, a.y)
      g.stroke()
    }
  })
  if (done) {
    // Not the logo: a dot in the tile's corner, Footnote blue as dark mode draws it on #111111.
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = '#7aa2f0'
    g.beginPath()
    g.arc(26, 6, 5, 0, Math.PI * 2)
    g.fill()
  }
  return canvas.toDataURL('image/png')
}

/** The five steps and the done tile, drawn once, the first time the tab works. */
let drawn: { steps: string[]; done: string } | null | undefined
function pictures() {
  if (drawn === undefined) {
    try {
      const steps = ARMS.map((_, i) => frame(i, false))
      const done = frame(0, true)
      drawn = done && steps.every(Boolean) ? { steps: steps as string[], done } : null
    } catch {
      // A browser without roundRect or canvas cannot draw the tab: it stays at rest.
      drawn = null
    }
  }
  return drawn
}

/** The page's icon links as they were before the tab worked, to put back at rest. */
let saved: { link: HTMLLinkElement; href: string | null; type: string | null }[] | null = null

function show(src: string) {
  saved ??= Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'), (link) => ({
    link,
    href: link.getAttribute('href'),
    type: link.getAttribute('type'),
  }))
  for (const { link } of saved) {
    link.type = 'image/png'
    link.href = src
  }
}

function rest() {
  for (const { link, href, type } of saved ?? []) {
    for (const [name, value] of [
      ['href', href],
      ['type', type],
    ] as const)
      if (value === null) link.removeAttribute(name)
      else link.setAttribute(name, value)
  }
  saved = null
}

/** How many working marks run now. */
let held = 0
/** Whether the tab is working: from the first mark that runs until the last one stops. */
let working = false
let timer: ReturnType<typeof setInterval> | undefined

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function seen() {
  if (document.hidden) return
  document.removeEventListener('visibilitychange', seen)
  rest()
}

function start() {
  working = true
  document.removeEventListener('visibilitychange', seen)
  const p = pictures()
  if (!p || still()) return rest()
  let step = 0
  const next = () => {
    const src = p.steps[step++ % p.steps.length]
    if (src) show(src)
  }
  next()
  timer = setInterval(next, TAB_STEP_MS)
}

function stop() {
  working = false
  clearInterval(timer)
  const p = pictures()
  if (p && document.hidden) {
    show(p.done)
    document.addEventListener('visibilitychange', seen)
  } else rest()
}

/**
 * The tab works while one working mark runs: call this as the mark starts, and what it returns as
 * the mark stops. One mark that hands over to the next in the same render keeps the tab working.
 */
export function holdTabMark(): () => void {
  held += 1
  if (!working) start()
  let released = false
  return () => {
    if (released) return
    released = true
    held -= 1
    if (held === 0)
      queueMicrotask(() => {
        if (held === 0 && working) stop()
      })
  }
}
