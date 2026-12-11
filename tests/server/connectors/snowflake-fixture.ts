import { parse, stringify } from 'yaml'
import { fixtureYaml } from './snowflake-server.ts'

/*
  The invented semantic views of tests/fixtures/snowflake, in the forms the conformance kit reads:
  as they are, in another form with the same meaning, with one calculation changed, and with a view
  the connector reads only in part.
*/

/** The good views: the file each is in, the name Snowflake stores it by, and its YAML. */
export const goodViews = () => [
  {
    file: 'tpch_rev_analysis.yaml',
    name: 'TPCH_REV_ANALYSIS',
    yaml: fixtureYaml('views/tpch_rev_analysis.yaml'),
  },
  { file: 'shop_returns.yaml', name: 'SHOP_RETURNS', yaml: fixtureYaml('views/shop_returns.yaml') },
]

/** The same views and the published example whose derived metric reads what it does not define. */
export const partialViews = () => [
  ...goodViews(),
  {
    file: 'revenue_analysis.yaml',
    name: 'REVENUE_ANALYSIS',
    yaml: fixtureYaml('partial/revenue_analysis.yaml'),
  },
]

/** SQL with its layout and the case of its unquoted words changed: the same calculation. */
function respaced(expression: string): string {
  return (expression.match(/'(?:[^']|'')*'|"(?:[^"]|"")*"|[^'"]+/g) ?? [])
    .map((part) =>
      /^['"]/.test(part)
        ? part
        : part
            .toUpperCase()
            .replace(/\s*([(),*+/-])\s*/g, ' $1  ')
            .replace(/\s+$/, ''),
    )
    .join('')
}

/** Every key in reverse order, every list of members reversed, names and SQL written otherwise. */
function rewritten(value: unknown, key = ''): unknown {
  if (Array.isArray(value))
    return [...(value as unknown[])].reverse().map((entry) => rewritten(entry, key))
  if (typeof value === 'object' && value !== null)
    return Object.fromEntries(
      Object.entries(value)
        .reverse()
        .map(([k, v]) => [k, rewritten(v, k)]),
    )
  if (typeof value !== 'string') return value
  if (key === 'expr') return respaced(value)
  if (key === 'name' && /^[A-Z_][A-Z0-9_]*$/.test(value)) return value.toLowerCase()
  if (key === 'name' && /^[a-z_][a-z0-9_]*$/.test(value)) return value.toUpperCase()
  // Built for another environment: a database is never part of a meaning.
  if (key === 'database') return 'ANOTHER_INVENTED_DB'
  return value
}

/** A view's YAML with the same meaning in another form. */
export const reformattedYaml = (yaml: string) =>
  `# Exported again, from another environment.\n${stringify(rewritten(parse(yaml)), { defaultStringType: 'QUOTE_DOUBLE', indent: 4 })}`

export const reformattedViews = () =>
  goodViews().map((view) => ({ ...view, yaml: reformattedYaml(view.yaml) }))

/** The views with one fact worked out another way: the price after discount now adds tax. */
export const changedViews = () =>
  goodViews().map((view) => ({
    ...view,
    yaml: view.yaml.replace(
      'expr: l_extendedprice * (1 - l_discount)',
      'expr: l_extendedprice * (1 - l_discount) * (1 + l_tax)',
    ),
  }))

/** The refs that change moves: the metric built on the fact, and the metric built on that. */
export const changedRefs = [
  'snowflake:tpch_rev_analysis.orders/total_revenue',
  'snowflake:tpch_rev_analysis.revenue_per_customer',
]

/**
 * What the views hold that must never cross into a definition or a warning: their SQL, sample
 * values, verified queries, instructions and where their tables live.
 */
export const calculations = [
  'l_extendedprice',
  'c_mktsegment',
  'COUNT(c_custkey)',
  "o_orderpriority = '1-URGENT'",
  'AUTOMOBILE',
  'SEMANTIC_VIEW(',
  'Always round revenue',
  'financial questions',
  'SNOWFLAKE_SAMPLE_DATA',
  'TPCH_SF1',
  'amount_eur * exchange_rate',
  "status = 'closed'",
  'example_db',
  'Example Analyst',
]

/** Snowflake's other export of a view (Open Semantic Interchange), which this does not read. */
export const otherExportYaml = `version: 0.1.1
semantic_model:
  - name: tpch_rev_analysis
    datasets:
      - name: orders
        source: SNOWFLAKE_SAMPLE_DATA.TPCH_SF1.ORDERS
`
