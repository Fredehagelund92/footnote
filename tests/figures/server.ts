/**
 * The figures MCP, `larchwood-figures`: a stand-in for the demo's Cube with invented numbers.
 * Two read tools named after Cube's own REST API, `meta` and `load`, taking and giving Cube's
 * JSON. Every answer starts with the label and carries `invented: true`. It reads no network, no
 * environment and no file but the demo Cube model. stdio.ts serves it to an agent; a harness
 * connects to it in memory (InMemoryTransport).
 */
import { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import { FIRST_DAY, isoDay } from './world.ts'
import { granularities, LABEL, load, meta, operators, QueryError } from './query.ts'

export const SERVER_NAME = 'larchwood-figures'

/** Today as the figures read it: the UTC day, so data runs to yesterday. */
export const today = () => isoDay(Math.floor(Date.now() / 86_400_000))

const read = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

const text = (body: unknown) => ({
  content: [{ type: 'text' as const, text: `${LABEL}\n${JSON.stringify(body)}` }],
})

const cubeQuery = z.object({
  measures: z
    .array(z.string())
    .optional()
    .describe('Measures to sum, by member name, such as orders.orders.'),
  dimensions: z
    .array(z.string())
    .optional()
    .describe(
      'Dimensions to split by, such as orders.market. Without measures, lists their values.',
    ),
  timeDimensions: z
    .array(
      z.object({
        dimension: z.string().describe("The view's time dimension, such as orders.order_day."),
        dateRange: z
          .union([z.string(), z.array(z.string())])
          .optional()
          .describe('["YYYY-MM-DD", "YYYY-MM-DD"], both days included, or one day.'),
        granularity: z
          .enum(granularities)
          .optional()
          .describe(
            'A row per day, week (from Monday), month, quarter or year. Without it, one total.',
          ),
      }),
    )
    .optional(),
  filters: z
    .array(
      z.object({
        member: z.string(),
        operator: z.enum(operators),
        values: z.array(z.string()).optional(),
      }),
    )
    .optional()
    .describe(
      'Filters on dimensions, such as {"member": "orders.market", "operator": "equals", "values": ["norway"]}.',
    ),
  order: z
    .union([
      z.record(z.string(), z.enum(['asc', 'desc'])),
      z.array(z.tuple([z.string(), z.enum(['asc', 'desc'])])),
    ])
    .optional(),
  limit: z.number().int().optional(),
})

/** Cube's REST API wraps the whole query in `query`, as a JSON string or an object; agents send it so. */
const loadInput = cubeQuery.extend({
  query: z
    .union([z.string(), z.record(z.string(), z.unknown())])
    .optional()
    .describe('The whole query as Cube REST sends it, instead of the fields above.'),
})

/** The query an agent sent: the fields at the top level, or the same fields inside `query`. */
function unwrap({ query, ...fields }: z.infer<typeof loadInput>) {
  if (query === undefined) return fields
  if (Object.values(fields).some((value) => value !== undefined))
    throw new QueryError('Give the query either inside query or at the top level, not both.')
  let body: unknown = query
  if (typeof query === 'string') {
    try {
      body = JSON.parse(query)
    } catch {
      body = undefined
    }
  }
  const parsed = cubeQuery.safeParse(body)
  if (!parsed.success)
    throw new QueryError(
      'The query is not a Cube query: give measures, dimensions, timeDimensions, filters, order and limit.',
    )
  return parsed.data
}

/** The figures server for the day asked on (YYYY-MM-DD): its data ends the day before. */
export function createFiguresServer(asOf: () => string = today): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, title: 'Invented figures (demo)', version: '0.1.0' },
    {
      instructions: `${LABEL} A stand-in for the demo company's Cube, with numbers computed from code. Call meta for the views, their measures and dimensions (named view.member, such as orders.orders and orders.market) and the days of data, daily from ${FIRST_DAY} to yesterday. Then call load with a Cube query: measures, dimensions, timeDimensions with a dateRange and a granularity, filters, order and limit. It gives the number only: why a number moved is not here.`,
    },
  )
  server.registerTool(
    'meta',
    {
      title: 'Views and members',
      description: `${LABEL} Cube's meta: every view with its measures (name, title, description, unit, which dimensions it splits by) and dimensions (with their values), and the first and last day of data. Call it before load.`,
      inputSchema: z.object({}),
      annotations: read,
    },
    () => text(meta(asOf())),
  )
  server.registerTool(
    'load',
    {
      title: 'Load figures',
      description: `${LABEL} Cube's load: sums the measures of one view for a Cube query and gives data, one row per group keyed by member name, with each measure's unit in annotation. Ratios are ratios of sums. Customers counted once (active customers, repeat purchase rate, churn rate) come by whole month and market only.`,
      inputSchema: loadInput,
      annotations: read,
    },
    (query) => {
      try {
        return text(load(unwrap(query), asOf()))
      } catch (error) {
        if (!(error instanceof QueryError)) throw error
        return { ...text({ error: error.message, invented: true }), isError: true }
      }
    },
  )
  return server
}
