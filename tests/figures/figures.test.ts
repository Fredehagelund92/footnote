import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { describe, expect, it } from 'vitest'
import { views } from './catalogue.ts'
import { formulas, LABEL, load, meta, QueryError, type CubeQuery } from './query.ts'
import { createFiguresServer, SERVER_NAME } from './server.ts'

/*
  The figures MCP (tests/figures/README.md): the members it serves, the same bytes for the same
  query, the label on every answer, and the plain refusals. story.test.ts checks the numbers
  against the story.
*/

const asOf = '2026-10-23'
const root = fileURLToPath(new URL('../../', import.meta.url))
const days = (dimension: string, from: string, to: string, granularity?: string) => [
  { dimension, dateRange: [from, to], ...(granularity ? { granularity } : {}) },
]
const market = (view: string, ...values: string[]) => [
  { member: `${view}.market`, operator: 'equals', values },
]

/** A fixed set of queries over every view. Their digest freezes the world: a change shows here. */
const pinned: CubeQuery[] = [
  {
    measures: ['orders.orders', 'orders.returns'],
    dimensions: ['orders.market'],
    timeDimensions: days('orders.order_day', '2025-01-01', '2026-10-22', 'month'),
  },
  {
    measures: ['revenue.net_revenue', 'revenue.gross_sales', 'revenue.units_sold'],
    dimensions: ['revenue.product', 'revenue.platform'],
    timeDimensions: days('revenue.revenue_day', '2025-01-01', '2026-10-22', 'quarter'),
  },
  {
    measures: [
      'basket.average_order_value',
      'basket.units_per_order',
      'basket.gross_margin',
      'basket.online_share',
    ],
    dimensions: ['basket.market'],
    timeDimensions: days('basket.order_day', '2025-01-01', '2026-10-22', 'week'),
  },
  {
    measures: [
      'customers.active_customers',
      'customers.repeat_purchase_rate',
      'customers.churn_rate',
    ],
    dimensions: ['customers.market'],
    timeDimensions: days('customers.customer_day', '2025-01-01', '2026-10-22', 'month'),
  },
  {
    measures: [
      'customers.new_customers',
      'customers.first_time_buyers',
      'customers.customer_lifetime_value',
    ],
    dimensions: ['customers.market'],
    timeDimensions: days('customers.customer_day', '2025-01-01', '2026-10-22', 'week'),
  },
  {
    measures: [
      'marketing.discount_cost',
      'marketing.marketing_spend',
      'marketing.cost_per_acquisition',
      'marketing.return_on_ad_spend',
      'marketing.conversion_rate',
    ],
    dimensions: ['marketing.market', 'marketing.channel'],
    timeDimensions: days('marketing.marketing_day', '2025-01-01', '2026-10-22', 'month'),
  },
  {
    measures: ['operations.support_contacts', 'operations.on_time_shipping_rate'],
    dimensions: ['operations.market'],
    timeDimensions: days('operations.operations_day', '2025-01-01', '2026-10-22', 'month'),
  },
  {
    measures: ['rates.local_per_euro'],
    dimensions: ['rates.market'],
    timeDimensions: days('rates.rate_day', '2025-01-01', '2026-10-22', 'day'),
  },
  { dimensions: ['segments.market', 'segments.platform'] },
]

const digest = (queries: readonly CubeQuery[], day = asOf) =>
  createHash('sha256')
    .update(JSON.stringify(queries.map((query) => load(query, day))))
    .digest('hex')
    .slice(0, 16)

/** The text of a tool's answer, as an agent reads it. */
const answerText = (result: unknown) => {
  const content = (result as { content: { type: string; text: string }[] }).content
  expect(content).toHaveLength(1)
  return content[0]!.text
}

describe('the members', () => {
  it('are the demo Cube model’s, each with a formula, and Poland’s rates', () => {
    const measures = views.flatMap((v) => v.measures.map((m) => m.name))
    expect(measures).toHaveLength(23)
    expect(new Set(measures)).toEqual(new Set(Object.keys(formulas)))
    expect(views.map((v) => v.name)).toEqual([
      'basket',
      'customers',
      'marketing',
      'operations',
      'orders',
      'revenue',
      'segments',
      'rates',
    ])
    const orders = views.find((v) => v.name === 'orders')!
    expect(orders.measures[0]).toMatchObject({
      name: 'orders.orders',
      title: 'Orders Orders',
      shortTitle: 'Orders',
      currency: 'EUR',
    })
    expect(orders.dimensions.map((d) => d.name)).toEqual([
      'orders.market',
      'orders.product',
      'orders.channel',
      'orders.platform',
      'orders.order_day',
    ])
  })

  it('come in Cube’s meta, with the days of data', () => {
    const read = meta(asOf)
    expect(read.days).toEqual({ first: '2025-01-01', last: '2026-10-22' })
    expect(read.invented).toBe(true)
    const marketing = read.cubes.find((c) => c.name === 'marketing')!
    expect(marketing.meta).toEqual({ domain: 'area_marketing' })
    expect(marketing.measures.find((m) => m.name === 'marketing.marketing_spend')?.meta).toEqual({
      unit: 'EUR',
      splitBy: ['marketing.market', 'marketing.channel'],
    })
  })
})

describe('a query', () => {
  it('gives the same bytes every time, and the pinned digest', () => {
    expect(digest(pinned)).toBe(digest(pinned))
    // A change to the world shows here. Change the digest in the same change, on purpose.
    expect(digest(pinned)).toBe('1da7e95ee164b70d')
  })

  it('keeps every earlier number when the data runs longer', () => {
    // Up to the day before Germany's and Spain's short last day of 22 October.
    const earlier = pinned.map((query) => ({
      ...query,
      ...(query.timeDimensions
        ? {
            timeDimensions: query.timeDimensions.map((t) => ({
              ...t,
              dateRange: [[(t.dateRange as string[])[0]!, '2026-09-01'].sort()[0]!, '2026-09-30'],
            })),
          }
        : {}),
    }))
    expect(digest(earlier, '2026-12-05')).toBe(digest(earlier, asOf))
  })

  it('sums the widest split, every cell by month over all the data, in under a second', () => {
    const widest: CubeQuery = {
      measures: ['orders.orders', 'orders.returns'],
      dimensions: ['orders.market', 'orders.product', 'orders.channel', 'orders.platform'],
      timeDimensions: days('orders.order_day', '2025-01-01', '2026-10-22', 'month'),
      limit: 50_000,
    }
    load(widest, asOf)
    const start = performance.now()
    const result = load(widest, asOf)
    expect(performance.now() - start).toBeLessThan(1000)
    // 22 months, 12 markets, 4 products, 4 channels, and 4 places less Norway's stores.
    expect(result.data).toHaveLength(22 * (12 * 4 * 4 * 4 - 16))
  })

  it.each([
    [
      'a distinct count by week',
      {
        measures: ['customers.active_customers'],
        timeDimensions: days('customers.customer_day', '2026-07-01', '2026-07-31', 'week'),
      },
      /kept by month and market only/,
    ],
    [
      'a distinct count by channel',
      {
        measures: ['customers.churn_rate'],
        dimensions: ['customers.channel'],
        timeDimensions: days('customers.customer_day', '2026-07-01', '2026-07-31'),
      },
      /can't be split or filtered by channel/,
    ],
    [
      'two views',
      { measures: ['orders.orders', 'revenue.net_revenue'] },
      /Members of one view per query/,
    ],
    ['a member that is not there', { measures: ['orders.count'] }, /no member orders.count/],
    [
      'a value that is not there',
      { measures: ['orders.orders'], filters: market('orders', 'atlantis') },
      /no value "atlantis"/,
    ],
    [
      'a relative range',
      {
        measures: ['orders.orders'],
        timeDimensions: [{ dimension: 'orders.order_day', dateRange: 'last week' }],
      },
      /Relative ranges/,
    ],
  ])('refuses %s, plainly', (_what, query, message) => {
    expect(() => load(query as CubeQuery, asOf)).toThrow(QueryError)
    expect(() => load(query as CubeQuery, asOf)).toThrow(message)
  })

  it('lists the values of dimensions without measures, and a store order has no platform', () => {
    const result = load({ dimensions: ['segments.platform'] }, asOf)
    expect(result.data).toEqual([
      { 'segments.platform': 'web' },
      { 'segments.platform': 'ios' },
      { 'segments.platform': 'android' },
      { 'segments.platform': null },
    ])
  })
})

describe('the MCP', () => {
  const connect = async () => {
    const [client, server] = InMemoryTransport.createLinkedPair()
    await createFiguresServer(() => asOf).connect(server)
    const agent = new Client({ name: 'figures-test', version: '1.0.0' })
    await agent.connect(client)
    return agent
  }

  it('names itself, says it is invented, and has two read tools named after Cube’s API', async () => {
    const agent = await connect()
    expect(agent.getServerVersion()).toMatchObject({
      name: SERVER_NAME,
      title: 'Invented figures (demo)',
    })
    expect(agent.getInstructions()).toMatch(new RegExp(`^${LABEL}`))
    const { tools } = await agent.listTools()
    expect(tools.map((t) => t.name)).toEqual(['meta', 'load'])
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true)
      expect(tool.description).toMatch(new RegExp(`^${LABEL}`))
    }
    await agent.close()
  })

  it('labels every answer, refusals too, and marks each invented', async () => {
    const agent = await connect()
    const answers = [
      await agent.callTool({ name: 'meta', arguments: {} }),
      await agent.callTool({
        name: 'load',
        arguments: {
          measures: ['orders.orders'],
          filters: market('orders', 'norway'),
          timeDimensions: days('orders.order_day', '2026-10-01', '2026-10-22'),
        },
      }),
      await agent.callTool({
        name: 'load',
        arguments: { measures: ['orders.orders', 'revenue.net_revenue'] },
      }),
    ]
    for (const answer of answers) {
      const [label, json] = answerText(answer).split('\n')
      expect(label).toBe(LABEL)
      expect(JSON.parse(json!)).toMatchObject({ invented: true })
    }
    expect(answers[2]!.isError).toBe(true)
    // The same bytes the query code gives: an answer key and the MCP cannot disagree.
    expect(answerText(answers[1]).split('\n')[1]).toBe(
      JSON.stringify(
        load(
          {
            measures: ['orders.orders'],
            filters: market('orders', 'norway'),
            timeDimensions: days('orders.order_day', '2026-10-01', '2026-10-22'),
          },
          asOf,
        ),
      ),
    )
    await agent.close()
  })

  it('takes the query wrapped as Cube’s REST API sends it, as a JSON string or an object', async () => {
    // Real agents sent this shape first in 7 of 18 runs, and got "Name at least one measure".
    const agent = await connect()
    const query = {
      measures: ['orders.orders'],
      filters: market('orders', 'norway'),
      timeDimensions: days('orders.order_day', '2026-07-01', '2026-10-22', 'month'),
    }
    const direct = answerText(await agent.callTool({ name: 'load', arguments: query }))
    const asString = await agent.callTool({
      name: 'load',
      arguments: { query: JSON.stringify(query) },
    })
    const asObject = await agent.callTool({ name: 'load', arguments: { query } })
    expect(asString.isError).toBeFalsy()
    expect(answerText(asString)).toBe(direct)
    expect(answerText(asObject)).toBe(direct)
    const refusals = [
      await agent.callTool({ name: 'load', arguments: { query: '{"measures": [' } }),
      await agent.callTool({
        name: 'load',
        arguments: { query, measures: ['orders.returns'] },
      }),
    ]
    for (const refusal of refusals) {
      expect(refusal.isError).toBe(true)
      expect(answerText(refusal).split('\n')[0]).toBe(LABEL)
    }
    expect(answerText(refusals[0])).toMatch(/not a Cube query/)
    expect(answerText(refusals[1])).toMatch(/inside query or at the top level/)
    await agent.close()
  })

  it('runs on stdio, as an agent starts it', async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ['tests/figures/stdio.ts'],
      cwd: root,
      stderr: 'pipe',
    })
    const agent = new Client({ name: 'figures-test', version: '1.0.0' })
    await agent.connect(transport)
    const { tools } = await agent.listTools()
    expect(tools.map((t) => t.name)).toEqual(['meta', 'load'])
    const answer = await agent.callTool({
      name: 'load',
      arguments: { dimensions: ['orders.market'], limit: 1 },
    })
    expect(answerText(answer)).toBe(
      `${LABEL}\n${JSON.stringify(load({ dimensions: ['orders.market'], limit: 1 }, asOf))}`,
    )
    await agent.close()
  }, 20_000)
})
