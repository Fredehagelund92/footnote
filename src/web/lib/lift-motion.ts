import { pressedJustNow } from '@/lib/cause'

/** A CSS time in milliseconds: the build writes 220ms as .22s. */
const msOf = (time: string) => parseFloat(time) * (time.trim().endsWith('ms') ? 1 : 1000)

/**
 * Chips closing the gap a removed one left: notes where the chips of `root` are, and answers what
 * moves each from there to where it is by then, in `--dur-3` on `--ease-move`, translate only.
 */
export function holdChips(root: HTMLElement | null) {
  const chips = [...(root?.querySelectorAll<HTMLElement>('[data-chip]') ?? [])]
  const was = chips
    .filter((c) => !c.hasAttribute('data-leaving'))
    .map((c) => [c, c.getBoundingClientRect()] as const)
  return () => closeGap(was)
}

function closeGap(was: Iterable<readonly [HTMLElement, DOMRect]>) {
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

// The page gliding when a side panel opens or closes beside it (docs/design/motion.md): the layout
// changes at once, as it always did, and the page then moves from where it was to where it is, by
// translate alone, so nothing is resized frame by frame. Only a press with the pointer glides; a key,
// and Back and Forward, change the page at once (`pressedJustNow`, lib/cause.ts).

/**
 * The page moving to its place from `by` px away: opening, in `--dur-3` on the panel curve; closing,
 * a step shorter, in `--dur-2` on ease-out. With reduced motion the tokens are 0 and it is at once.
 */
export function glide(page: HTMLElement, by: number, closing: boolean) {
  const style = getComputedStyle(page)
  const duration = msOf(style.getPropertyValue(closing ? '--dur-2' : '--dur-3'))
  if (!duration) return
  page.animate([{ translate: `${by}px 0` }, { translate: '0 0' }], {
    duration,
    easing: style.getPropertyValue(closing ? '--ease-out' : '--ease-panel'),
  })
}

/** The words of the sidebar coming back with it, fading in over `--dur-1`. */
export function fadeIn(els: Iterable<HTMLElement>) {
  for (const el of els) {
    const style = getComputedStyle(el)
    const duration = msOf(style.getPropertyValue('--dur-1'))
    if (duration)
      el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration,
        easing: style.getPropertyValue('--ease-out'),
      })
  }
}

const panes = new WeakMap<HTMLElement, { folded: boolean; left: number }>()

/**
 * Called after every draw of a pane that can fold: when it has just folded or unfolded, its content
 * slides and fades and what is beside it glides (`slidePane`). `content` is what slides.
 */
export function watchPane(
  pane: HTMLElement,
  content: HTMLElement | null,
  side: 'left' | 'right',
  folded: boolean,
  settled: boolean,
) {
  // What is beside the pane: the next box in the row, past a wrapper that is no box of its own.
  let at: Element = pane
  while (at.parentElement && getComputedStyle(at.parentElement).display === 'contents')
    at = at.parentElement
  const follower = at.nextElementSibling as HTMLElement | null
  const left = follower?.getBoundingClientRect().left ?? 0
  const before = panes.get(pane)
  panes.set(pane, { folded, left })
  if (before && before.folded !== folded && settled && content)
    slidePane(content, side, folded, follower, before.left - left)
}

const pages = new WeakMap<HTMLElement, { beside: boolean; left: number }>()

/**
 * Called after every draw of the shell: when a panel has just opened or closed beside the page, by a
 * press, the page glides from where its first heading was to where it is (`glide`), and as the panel
 * closes the sidebar's words fade in.
 */
export function watchPage(page: HTMLElement, beside: boolean, mobile: boolean) {
  const left = (page.querySelector('h1, h2') ?? page).getBoundingClientRect().left
  const was = pages.get(page)
  pages.set(page, { beside, left })
  if (!was || was.beside === beside || mobile || !pressedJustNow()) return
  if (was.left !== left) glide(page, was.left - left, !beside)
  if (!beside)
    fadeIn(
      document.querySelectorAll<HTMLElement>(
        '[data-sidebar=menu-button] > span:last-child, [data-sidebar=group-label]',
      ),
    )
}

let lifting: number | null = null

/**
 * New chat from a chat with its box docked: where the box was is kept for the new chat to lift it
 * from (`liftNewChat`), and the old thread fades out as a picture of itself.
 */
export function newChat(thread: HTMLElement, box: HTMLElement, host: HTMLElement) {
  const mine = (lifting = box.getBoundingClientRect().top)
  // Not taken within a second (a pane too narrow to lift it): let it go.
  window.setTimeout(() => lifting === mine && (lifting = null), 1000)
  ghostThread(thread, host)
}

/** The box of a new chat going up from where the last one was docked, if one was. */
export function liftNewChat(box: HTMLElement) {
  const from = lifting
  if (from === null) return
  lifting = null
  liftFrom(
    box,
    from,
    box.querySelector<HTMLElement>('.rounded-composer'),
    box.parentElement?.querySelector<HTMLElement>('[data-greeting]') ?? null,
  )
}
