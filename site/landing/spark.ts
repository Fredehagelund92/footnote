/*
  The Claude mark in the two chats (landing/components/Chats.astro), drawn by us as twelve arms
  round a dot, not Anthropic's artwork. It moves as the mark in Claude's own app does, in stepped
  frames rather than a tween: it grows in from a dot, swells and shrinks while Claude thinks, and
  moves each arm in and out on its own while Claude writes, at 70 to 90 ms a frame. Every frame is
  worked out here from a fixed seed, so each play is the same.
*/

/** Each arm: its angle in degrees and its length, on a 24 by 24 box round (12, 12). */
const arms = [
  [0, 10],
  [31, 8.6],
  [58, 9.7],
  [92, 8.3],
  [118, 10.1],
  [151, 8.8],
  [179, 9.5],
  [211, 8.4],
  [238, 10],
  [272, 8.9],
  [298, 9.3],
  [331, 8.5],
] as const

/** The same numbers from the same seed, every time. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One frame: every arm as a line from the centre, scaled, and with `swing` each moving on its own. */
function frame(scale: number, rand: () => number, swing: boolean) {
  return arms
    .map(([deg, len]) => {
      const k = swing ? 0.55 + rand() * 0.5 : 0.94 + rand() * 0.12
      const a = ((deg + (swing ? (rand() - 0.5) * 12 : 0)) * Math.PI) / 180
      const r = Math.max(0.01, len * scale * k)
      return `M12 12L${(12 + Math.cos(a) * r).toFixed(2)} ${(12 + Math.sin(a) * r).toFixed(2)}`
    })
    .join('')
}

const frames = (scales: number[], seed: number, swing: boolean) => {
  const rand = seeded(seed)
  return scales.map((scale) => frame(scale, rand, swing))
}

export type SparkState = 'idle' | 'entrance' | 'thinking' | 'writing'

/** Each state's frames and ms a frame; entrance plays once, the others loop, idle stands still. */
export const spark: Record<SparkState, { ms: number; once?: boolean; d: string[] }> = {
  idle: { ms: 0, d: [frame(1, seeded(1), false)] },
  entrance: { ms: 70, once: true, d: frames([0.08, 0.22, 0.42, 0.68, 0.92, 1], 2, false) },
  thinking: { ms: 90, d: frames([0.2, 0.45, 0.72, 0.95, 1.04, 0.9, 0.68, 0.44, 0.22], 3, false) },
  writing: { ms: 90, d: frames([1, 1, 1, 1, 1, 1, 1, 1], 4, true) },
}

/** The centre dot's radius in a frame: small while it grows in, then whole. */
export const dot = (state: SparkState, i: number) =>
  state === 'entrance' ? (0.8 + i * 0.32).toFixed(2) : '2.4'
