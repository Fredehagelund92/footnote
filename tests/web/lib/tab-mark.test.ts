// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The tab works too (src/web/lib/tab-mark.ts): while any working mark runs, the tab's tile steps
// its loose dot round; when the last one stops it rests on the page's own icons, or, if the tab
// was out of sight, shows the done dot until the tab is seen again.

let hidden = false
let reduce = false

beforeEach(() => {
  vi.useFakeTimers()
  hidden = false
  reduce = false
  document.head.innerHTML =
    '<link rel="icon" href="/favicon.ico?v=3" sizes="32x32" />' +
    '<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=3" />' +
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=3" />'
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  window.matchMedia = (() => ({ matches: reduce })) as unknown as typeof window.matchMedia
  // jsdom draws nothing: each frame is named by the order tab-mark.ts draws them in.
  const names = ['step0', 'step1', 'step2', 'step3', 'step4', 'done']
  let drawn = 0
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    new Proxy({}, { get: () => () => {}, set: () => true }) as CanvasRenderingContext2D,
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(
    () => `data:${names[drawn++]}`,
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.resetModules()
})

/** The tab-mark module, fresh for each test. */
const load = () => import('@/lib/tab-mark')

/** What the tab shows: both icon links agree, so one name, or the two hrefs if they do not. */
function tab() {
  const [ico, svg] = Array.from(document.querySelectorAll('link[rel="icon"]'), (l) =>
    l.getAttribute('href'),
  )
  return ico === svg ? ico?.replace('data:', '') : `${ico} ${svg}`
}

const setHidden = (value: boolean) => {
  hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('the tab works too', () => {
  it('steps the loose dot round every 300 ms while a mark runs, then rests on the page icons', async () => {
    const { holdTabMark, TAB_STEP_MS } = await load()
    const release = holdTabMark()
    expect(tab()).toBe('step0')
    vi.advanceTimersByTime(TAB_STEP_MS)
    expect(tab()).toBe('step1')
    vi.advanceTimersByTime(TAB_STEP_MS * 4)
    expect(tab()).toBe('step0')
    release()
    await Promise.resolve()
    expect(tab()).toBe('/favicon.ico?v=3 /favicon.svg?v=3')
    const [ico, svg] = document.querySelectorAll('link[rel="icon"]')
    expect(ico?.hasAttribute('type')).toBe(false)
    expect(svg?.getAttribute('type')).toBe('image/svg+xml')
    expect(document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href')).toBe(
      '/apple-touch-icon.png?v=3',
    )
    vi.advanceTimersByTime(TAB_STEP_MS * 3)
    expect(tab()).toBe('/favicon.ico?v=3 /favicon.svg?v=3')
  })

  it('keeps working while any mark runs, and does not start over when one hands over to the next', async () => {
    const { holdTabMark, TAB_STEP_MS } = await load()
    const first = holdTabMark()
    const second = holdTabMark()
    vi.advanceTimersByTime(TAB_STEP_MS * 2)
    first()
    first()
    await Promise.resolve()
    expect(tab()).toBe('step2')
    // The same render: one mark stops as the next one starts.
    second()
    const third = holdTabMark()
    await Promise.resolve()
    vi.advanceTimersByTime(TAB_STEP_MS)
    expect(tab()).toBe('step3')
    third()
    await Promise.resolve()
    expect(tab()).toBe('/favicon.ico?v=3 /favicon.svg?v=3')
  })

  it('shows the done dot when the work ends out of sight, until the tab is seen again', async () => {
    const { holdTabMark } = await load()
    const release = holdTabMark()
    setHidden(true)
    release()
    await Promise.resolve()
    expect(tab()).toBe('done')
    vi.advanceTimersByTime(60_000)
    setHidden(true)
    expect(tab()).toBe('done')
    setHidden(false)
    expect(tab()).toBe('/favicon.ico?v=3 /favicon.svg?v=3')
  })

  it('shows no done dot when the work ends in sight', async () => {
    const { holdTabMark } = await load()
    const release = holdTabMark()
    setHidden(true)
    setHidden(false)
    release()
    await Promise.resolve()
    expect(tab()).toBe('/favicon.ico?v=3 /favicon.svg?v=3')
  })

  it('takes the done dot down when new work starts, and works again', async () => {
    const { holdTabMark, TAB_STEP_MS } = await load()
    setHidden(true)
    holdTabMark()()
    await Promise.resolve()
    expect(tab()).toBe('done')
    const release = holdTabMark()
    expect(tab()).toBe('step0')
    setHidden(false)
    vi.advanceTimersByTime(TAB_STEP_MS)
    expect(tab()).toBe('step1')
    release()
    await Promise.resolve()
    expect(tab()).toBe('/favicon.ico?v=3 /favicon.svg?v=3')
  })

  it('with reduced motion, keeps the tile still and shows only the done dot', async () => {
    reduce = true
    const { holdTabMark, TAB_STEP_MS } = await load()
    const release = holdTabMark()
    vi.advanceTimersByTime(TAB_STEP_MS * 3)
    expect(tab()).toBe('/favicon.ico?v=3 /favicon.svg?v=3')
    setHidden(true)
    release()
    await Promise.resolve()
    expect(tab()).toBe('done')
    setHidden(false)
    expect(tab()).toBe('/favicon.ico?v=3 /favicon.svg?v=3')
  })

  it('stays at rest, and does not throw, where the browser cannot draw the tile', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new TypeError('g.roundRect is not a function')
    })
    const { holdTabMark, TAB_STEP_MS } = await load()
    const release = holdTabMark()
    vi.advanceTimersByTime(TAB_STEP_MS * 3)
    expect(tab()).toBe('/favicon.ico?v=3 /favicon.svg?v=3')
    setHidden(true)
    expect(() => release()).not.toThrow()
    await Promise.resolve()
    expect(tab()).toBe('/favicon.ico?v=3 /favicon.svg?v=3')
  })
})
