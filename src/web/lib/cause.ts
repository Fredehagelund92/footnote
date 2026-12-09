// What the person did last: a press with the pointer, a key, or a move through the history. Kept from
// the start, before the router listens, so a move through the history is seen before the page
// changes by it. The page glides to its place only after a press (lib/lift-motion.ts).

let last: { by: 'pointer' | 'key' | 'history'; at: number } = { by: 'key', at: 0 }
const note = (by: typeof last.by) => () => (last = { by, at: performance.now() })
addEventListener('pointerdown', note('pointer'), true)
addEventListener('keydown', note('key'), true)
addEventListener('popstate', note('history'), true)

/** Whether a press with the pointer, a moment ago, is what changed the page. */
export const pressedJustNow = () => last.by === 'pointer' && performance.now() - last.at < 1500
