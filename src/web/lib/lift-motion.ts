/** A CSS time in milliseconds: the build writes 220ms as .22s. */
const msOf = (time: string) => parseFloat(time) * (time.trim().endsWith('ms') ? 1 : 1000)

/**
 * Chips closing the gap a removed one left: each moves from where it was to where it is, in
 * `--dur-3` on `--ease-move`, translate only.
 */
export function closeGap(was: Iterable<[HTMLElement, DOMRect]>) {
  for (const [el, from] of was) {
    const now = el.getBoundingClientRect()
    const dx = from.left - now.left
    const dy = from.top - now.top
    if (!dx && !dy) continue
    const style = getComputedStyle(el)
    el.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
      duration: msOf(style.getPropertyValue('--dur-3')),
      easing: style.getPropertyValue('--ease-move'),
    })
  }
}

/**
 * The docked box moving to its place from where it was, under the question: in `--dur-3` on
 * `--ease-move` (docs/design/motion.md). Loaded once the box is lifted, so the first page doesn't carry it.
 */
export function dockFrom(el: HTMLElement, from: number) {
  const style = getComputedStyle(el)
  el.animate(
    [
      { transform: `translateY(${from - el.getBoundingClientRect().top}px)` },
      { transform: 'none' },
    ],
    {
      duration: msOf(style.getPropertyValue('--dur-3')),
      easing: style.getPropertyValue('--ease-move'),
    },
  )
}
