/**
 * The members the figures serve, by the demo Cube model's own names (db/seed/cube/*.yml, read
 * only): each view's measures with their titles and descriptions as written, so a name never
 * drifts from what Footnote's catalogue shows. The YAML joins few splits and has no time
 * dimension on most views, so the figures declare the rest themselves, as a real model would
 * join them: market, product, channel and platform, and a day per view. Changing the YAML instead
 * would add terms to Footnote's seed.
 *
 * Plus one view of the figures' own, `rates`: Poland's crowns to the euro, so an agent can convert
 * (itm_ht2sze1q).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { channels, markets, platforms, products } from './world.ts'

const cubeFolder = fileURLToPath(new URL('../../db/seed/cube/', import.meta.url))

/** A split the figures can sum by. */
export type Split = 'market' | 'product' | 'channel' | 'platform'

export const splitValues: Record<Split, readonly (string | null)[]> = {
  market: markets.map((m) => m.id),
  product: products.map((p) => p.id),
  channel: channels.map((c) => c.id),
  // A store order has no platform.
  platform: [...platforms.map((p) => p.id), null],
}

export type Measure = {
  /** view.measure, such as orders.orders. */
  name: string
  view: string
  title: string
  shortTitle: string
  description?: string
  /** Cube's aggregation: sum, avg, count_distinct or number (a ratio of sums). */
  aggType: string
  format?: 'currency' | 'percent'
  /** The currency the model says the measure is in. */
  currency?: string
}

export type Dimension = {
  name: string
  view: string
  title: string
  shortTitle: string
  description?: string
  type: 'string' | 'time'
  /** For a split: which one. Absent for the time dimension and the campaign. */
  split?: Split
}

export type View = {
  name: string
  title: string
  domain?: string
  measures: Measure[]
  dimensions: Dimension[]
  /** The view's day, as Cube's time dimension. Absent for segments. */
  time?: string
}

type YamlMember = {
  name: string
  title?: string
  type: string
  description?: string
  format?: string
  meta?: { currency?: string }
}
type YamlFile = {
  cubes?: { name: string; measures?: YamlMember[]; dimensions?: YamlMember[] }[]
  views?: {
    name: string
    meta?: { domain?: string }
    cubes: { join_path: string; includes: string[] }[]
  }[]
}

const titleOf = (name: string) => name.charAt(0).toUpperCase() + name.slice(1).replace(/_/g, ' ')

/** The day each view is read by: the model's own time dimension where it has one. */
const timeOf: Record<string, string> = {
  orders: 'order_day',
  revenue: 'revenue_day',
  basket: 'order_day',
  customers: 'customer_day',
  marketing: 'marketing_day',
  operations: 'operations_day',
}

/** The splits each view joins, as the segments view lists them. */
const splitsOf: Record<string, readonly Split[]> = {
  orders: ['market', 'product', 'channel', 'platform'],
  revenue: ['market', 'product', 'channel', 'platform'],
  basket: ['market', 'product', 'channel', 'platform'],
  customers: ['market', 'channel'],
  marketing: ['market', 'product', 'channel', 'platform'],
  operations: ['market', 'product', 'channel', 'platform'],
}

/** Words for the splits the model has no description of. */
const splitWords: Record<Split, string> = {
  market: 'The country or region the order ships to.',
  product: 'The product group the sale belongs to: footwear, clothing, camping or climbing.',
  channel: 'How the customer first came to us, from the attribution at sign-up.',
  platform:
    'Where the order was placed: the website, the iOS app or the Android app. A store order has no platform.',
}

function readViews(): View[] {
  const files = readdirSync(cubeFolder)
    .filter((file) => file.endsWith('.yml'))
    .sort()
  const views: View[] = []
  for (const file of files) {
    const model = parse(readFileSync(cubeFolder + file, 'utf8')) as YamlFile
    for (const view of model.views ?? []) {
      const title = titleOf(view.name)
      const members = new Map<string, YamlMember & { kind: 'measure' | 'dimension' }>()
      for (const join of view.cubes) {
        const cube = model.cubes?.find((c) => c.name === join.join_path)
        if (!cube) throw new Error(`${file}: the view ${view.name} joins no cube ${join.join_path}`)
        for (const m of cube.measures ?? []) members.set(m.name, { ...m, kind: 'measure' })
        for (const d of cube.dimensions ?? []) members.set(d.name, { ...d, kind: 'dimension' })
      }
      const included = view.cubes.flatMap((join) => join.includes)
      const measures: Measure[] = included
        .map((name) => members.get(name))
        .filter((m) => m?.kind === 'measure')
        .map((m) => ({
          name: `${view.name}.${m!.name}`,
          view: view.name,
          title: `${title} ${m!.title ?? titleOf(m!.name)}`,
          shortTitle: m!.title ?? titleOf(m!.name),
          ...(m!.description ? { description: m!.description } : {}),
          aggType: m!.type,
          ...(m!.format === 'currency' || m!.format === 'percent' ? { format: m!.format } : {}),
          ...(m!.meta?.currency ? { currency: m!.meta.currency } : {}),
        }))
      const dimension = (
        name: string,
        type: Dimension['type'],
        fallback: string,
        split?: Split,
      ): Dimension => {
        const own = members.get(name)
        return {
          name: `${view.name}.${name}`,
          view: view.name,
          title: `${title} ${own?.title ?? titleOf(name)}`,
          shortTitle: own?.title ?? titleOf(name),
          description: own?.description ?? fallback,
          type,
          ...(split ? { split } : {}),
        }
      }
      const time = timeOf[view.name]
      const dimensions =
        view.name === 'segments'
          ? included
              .filter((name) => members.get(name)?.kind === 'dimension')
              .map((name) =>
                dimension(name, 'string', '', name in splitValues ? (name as Split) : undefined),
              )
          : [
              ...(splitsOf[view.name] ?? []).map((split) =>
                dimension(split, 'string', splitWords[split], split),
              ),
              ...(time ? [dimension(time, 'time', 'The day the figure belongs to.')] : []),
            ]
      views.push({
        name: view.name,
        title,
        ...(view.meta?.domain ? { domain: view.meta.domain } : {}),
        measures,
        dimensions,
        ...(time ? { time: `${view.name}.${time}` } : {}),
      })
    }
  }
  views.push({
    name: 'rates',
    title: 'Rates',
    measures: [
      {
        name: 'rates.local_per_euro',
        view: 'rates',
        title: 'Rates Local currency per euro',
        shortTitle: 'Local currency per euro',
        description:
          "A market's own currency to the euro, the mean of the day's rates over the period. Only Poland, in Poland crowns, reports in its own currency.",
        aggType: 'avg',
      },
    ],
    dimensions: [
      {
        name: 'rates.market',
        view: 'rates',
        title: 'Rates Market',
        shortTitle: 'Market',
        description: 'The market whose currency the rate is for.',
        type: 'string',
        split: 'market',
      },
      {
        name: 'rates.rate_day',
        view: 'rates',
        title: 'Rates Rate day',
        shortTitle: 'Rate day',
        description: 'The day of the rate.',
        type: 'time',
      },
    ],
    time: 'rates.rate_day',
  })
  return views
}

export const views: readonly View[] = readViews()

const byName = new Map<string, Measure | Dimension>(
  views.flatMap((v) => [...v.measures, ...v.dimensions].map((m) => [m.name, m] as const)),
)

/** The measure or dimension of that name, or undefined. */
export const memberOf = (name: string) => byName.get(name)

export const isMeasure = (member: Measure | Dimension | undefined): member is Measure =>
  member !== undefined && 'aggType' in member
