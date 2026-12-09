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
 * The thread of the chat being left, fading out in `--dur-1` where it was: a picture of it (a copy
 * that nothing can reach), since the chat itself is gone the moment the new one starts. `host`
 * outlives the old thread and holds the copy until it has faded.
 */
export function ghostThread(thread: HTMLElement, host: HTMLElement) {
  const at = thread.getBoundingClientRect()
  const copy = thread.cloneNode(true) as HTMLElement
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('*')])
    for (const name of el.getAttributeNames())
      if (name === 'id' || name === 'role' || name.startsWith('data-') || name === 'for')
        el.removeAttribute(name)
  // It keeps the reading width its container gives it, and the place it was scrolled to.
  const ghost = document.createElement('div')
  ghost.className = '@container'
  ghost.setAttribute('aria-hidden', 'true')
  ghost.inert = true
  copy.style.height = '100%'
  ghost.append(copy)
  Object.assign(ghost.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: `${at.width}px`,
    height: `${at.height}px`,
    pointerEvents: 'none',
  })
  host.append(ghost)
  copy.scrollTop = thread.scrollTop
  // Where it sits is in the window's terms, whatever holds a fixed box.
  const origin = ghost.getBoundingClientRect()
  ghost.style.left = `${at.left - origin.left}px`
  ghost.style.top = `${at.top - origin.top}px`
  const style = getComputedStyle(thread)
  const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: msOf(style.getPropertyValue('--dur-1')),
    easing: style.getPropertyValue('--ease-out'),
    fill: 'forwards',
  })
  const gone = () => ghost.remove()
  void fade.finished.then(gone, gone)
}

/**
 * The box going back up under the question of a new chat, the way it came down: from where it was
 * docked to its place in `--dur-3` on `--ease-move`, the shadow it lost coming back over the same
 * time, and the greeting fading in over `--dur-fade`.
 */
export function liftFrom(
  box: HTMLElement,
  from: number,
  shadowed: HTMLElement | null,
  greeting: HTMLElement | null,
) {
  const style = getComputedStyle(box)
  const time = msOf(style.getPropertyValue('--dur-3'))
  if (!time) return
  box.animate(
    [
      { transform: `translateY(${from - box.getBoundingClientRect().top}px)` },
      { transform: 'none' },
    ],
    { duration: time, easing: style.getPropertyValue('--ease-move') },
  )
  if (shadowed)
    shadowed.animate([{ boxShadow: 'none' }, { boxShadow: getComputedStyle(shadowed).boxShadow }], {
      duration: time,
      easing: style.getPropertyValue('--ease-move'),
    })
  greeting?.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: msOf(style.getPropertyValue('--dur-fade')),
    easing: style.getPropertyValue('--ease-out'),
  })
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
