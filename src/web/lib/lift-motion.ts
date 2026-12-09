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
 * A pane folding or unfolding, translate and opacity only: its content slides out of its edge and
 * fades, or comes back the same way, and whatever sits beside it follows into the room it leaves
 * or gives up, from where it was (`shift`, in px) to where it is. In `--dur-3` on `--ease-out`.
 * The pane's width has already changed by then; nothing is resized frame by frame.
 */
export function slidePane(
  content: HTMLElement,
  side: 'left' | 'right',
  folding: boolean,
  follower: HTMLElement | null,
  shift: number,
) {
  const style = getComputedStyle(content)
  const options = {
    duration: msOf(style.getPropertyValue('--dur-3')),
    easing: style.getPropertyValue('--ease-out'),
  }
  if (!options.duration) return
  const away = `${side === 'left' ? '-' : ''}100% 0`
  const out = [
    { translate: '0 0', opacity: 1 },
    { translate: away, opacity: 0 },
  ]
  // The content keeps showing outside its pane's new, narrower edge while it slides.
  content.style.overflow = 'visible'
  const slide = content.animate(folding ? out : out.reverse(), options)
  void slide.finished.then(
    () => (content.style.overflow = ''),
    () => (content.style.overflow = ''),
  )
  if (follower && shift)
    follower.animate([{ translate: `${shift}px 0` }, { translate: '0 0' }], options)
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
