import type { AskedMark } from '@contract/gaps'
import { DEMO_TODAY } from '@/lib/today'
import { MARKETS, seeded } from './many'
import { metrics } from './world'
import { browserDemo } from '../browser-demo'

/**
 * What agents asked that nothing is written for, as Context by time marks it: the open gaps, each
 * with its topic and the last day agents asked. Never a question or who asked. A count under five
 * is null, read as "Fewer than 5". Who may set one aside is decided when it is read.
 */
export type AskedSeed = Omit<AskedMark, 'canManage'>

const DAY = 86_400_000
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
const today = Date.parse(`${DEMO_TODAY}T00:00:00Z`)
const daysAgo = (n: number) => iso(today - n * DAY)

/**
 * The demo's own: the two the Inbox has cards for, and a few small ones near today. In the browser
 * demo agents found what the seeded demo has written for orders in Spain, so it has no gap.
 */
export const askedSeeds: AskedSeed[] = [
  ...(browserDemo
    ? []
    : [
        {
          id: '7f0c8f8e-4f0b-4d1c-9a51-5d2f3c1a0001',
          title: 'Orders in Spain, October 2026',
          areaIds: ['sales'],
          metrics: ['Orders'],
          values: [{ dimension: 'Market', name: 'Spain' }],
          day: daysAgo(1),
          times: 9,
          atLeast: false,
        },
      ]),
  {
    id: '7f0c8f8e-4f0b-4d1c-9a51-5d2f3c1a0002',
    title: 'Orders in Germany, November 2026',
    areaIds: ['sales'],
    metrics: ['Orders'],
    values: [{ dimension: 'Market', name: 'Germany' }],
    day: daysAgo(3),
    times: 6,
    atLeast: false,
  },
  {
    id: '7f0c8f8e-4f0b-4d1c-9a51-5d2f3c1a0003',
    title: 'Returns in Norway, October 2026',
    areaIds: ['sales'],
    metrics: ['Returns'],
    values: [{ dimension: 'Market', name: 'Norway' }],
    day: daysAgo(4),
    times: null,
    atLeast: false,
  },
  {
    id: '7f0c8f8e-4f0b-4d1c-9a51-5d2f3c1a0004',
    title: 'Return on ad spend in Norway, September 2026',
    areaIds: ['paid_media'],
    metrics: ['Return on ad spend'],
    values: [{ dimension: 'Market', name: 'Norway' }],
    day: daysAgo(26),
    times: 7,
    atLeast: false,
  },
  {
    id: '7f0c8f8e-4f0b-4d1c-9a51-5d2f3c1a0005',
    title: 'Conversion rate, October 2026',
    areaIds: ['marketing'],
    metrics: ['Conversion rate'],
    values: [],
    day: daysAgo(9),
    times: null,
    atLeast: false,
  },
]

/** What ?demo=many adds: 320 over the 40 markets, from 2024 to today, by the same seed. */
export function manyAsked(n = 320): AskedSeed[] {
  const r = seeded(104_729)
  const pick = <T>(list: readonly T[]) => list[Math.floor(r() * list.length)]!
  const first = Date.UTC(2024, 0, 15)
  const withDomain = metrics.filter((m) => m.domain)
  const out: AskedSeed[] = []
  for (let i = 0; i < n; i++) {
    const m = pick(withDomain)
    const market = r() < 0.85 ? pick(MARKETS) : undefined
    // More of them lately: what is asked and not written is mostly recent.
    const day = today - Math.floor(Math.pow(r(), 2.2) * ((today - first) / DAY)) * DAY
    const month = new Date(day).toLocaleDateString('en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
    const times = r() < 0.4 ? null : 5 + Math.floor(r() * 30)
    out.push({
      id: `7f0c8f8e-4f0b-4d1c-9a51-${String(100_000_000_000 + i)}`,
      title: `${m.name}${market ? ` in ${market}` : ''}, ${month}`,
      areaIds: [m.domain!],
      metrics: [m.name],
      values: market ? [{ dimension: 'Market', name: market }] : [],
      day: iso(day),
      times,
      atLeast: false,
    })
  }
  return out
}
