import { describe, expect, it } from 'vitest'
import {
  mapDefinitions,
  parseSemanticManifest,
} from '../../../src/connectors/dbt-metricflow/mapping.ts'
import { arithmeticInputs, columnsOf } from '../../../src/domain/definition-helpers.ts'
import { conversionsOf, type ConversionMember } from '../../../src/domain/conversions.ts'
import {
  exampleShape,
  partnerManifest,
  stemsOf,
  summedOf,
} from '../connectors/partner-conversions-fixture.ts'

/*
  A metric's calculation names (CON-207): the columns a calculation reads, and the conversions the
  family finder works out from the names a source sends, never from words (FR-142). Every name is
  invented.
*/

describe('the columns a calculation reads', () => {
  it('names each column once, in the order it first appears', () => {
    expect(columnsOf('SUM(amount_eur * exchange_rate_usd)')).toEqual([
      'amount_eur',
      'exchange_rate_usd',
    ])
    expect(columnsOf('amount_eur')).toEqual(['amount_eur'])
    expect(columnsOf('amount - discount - amount')).toEqual(['amount', 'discount'])
  })

  it('leaves out functions, keywords, literals, numbers and casts', () => {
    expect(
      columnsOf("CASE WHEN plan = 'PAID' AND NOT is_test THEN 0.6 * amount ELSE NULL END"),
    ).toEqual(['plan', 'is_test', 'amount'])
    expect(columnsOf('count(distinct user_id)')).toEqual(['user_id'])
    expect(columnsOf("SUM(x) FILTER (WHERE stage != 'FORECAST')")).toEqual(['x', 'stage'])
    expect(columnsOf('amount::numeric(10, 2) / nullif(units, 0)')).toEqual(['amount', 'units'])
    expect(columnsOf('CAST(amount AS double precision)')).toEqual(['amount'])
    expect(
      columnsOf("extract(year from booked_at) = 2026 and booked_at > date '2026-01-01'"),
    ).toEqual(['booked_at'])
    expect(columnsOf('1')).toEqual([])
  })

  it('leaves out bare functions such as current_date, and the date part after interval or a number', () => {
    expect(columnsOf('SUM(CASE WHEN created_at >= current_date THEN amount END)')).toEqual([
      'created_at',
      'amount',
    ])
    expect(columnsOf('current_timestamp - booked_at > localtimestamp - current_user')).toEqual([
      'booked_at',
    ])
    expect(columnsOf('created_at > now() - interval 1 day')).toEqual(['created_at'])
    expect(columnsOf('created_at > now() - interval day')).toEqual(['created_at'])
    expect(columnsOf('day + amount')).toEqual(['day', 'amount'])
  })

  it('takes a qualified or quoted name as its column, and leaves templates and comments out', () => {
    expect(columnsOf('orders.amount + "Tax Rate" + "tax_rate"')).toEqual(['amount', 'tax_rate'])
    expect(columnsOf("{{ Dimension('order__channel') }} = 'web' -- per channel\n and x")).toEqual([
      'x',
    ])
    expect(columnsOf('a /* b */ + c')).toEqual(['a', 'c'])
  })
})

describe("what a Cube measure's own calculation reads (C2)", () => {
  it('reads plain column arithmetic: its columns, and the measures it takes as written', () => {
    expect(arithmeticInputs('{CUBE}.amount_eur * {CUBE}.exchange_rate_usd')).toEqual({
      measures: [],
      columns: ['amount_eur', 'exchange_rate_usd'],
    })
    expect(arithmeticInputs('${CUBE}.amount_eur')).toEqual({
      measures: [],
      columns: ['amount_eur'],
    })
    expect(arithmeticInputs('amount_eur')).toEqual({ measures: [], columns: ['amount_eur'] })
    expect(arithmeticInputs('({revenue} - {CUBE.refunds}) / 100.0')).toEqual({
      measures: ['revenue', 'refunds'],
      columns: [],
    })
    expect(arithmeticInputs('{CUBE}.amount * 1e3')).toEqual({ measures: [], columns: ['amount'] })
    expect(arithmeticInputs('{CUBE}.amount * 2.5E-3')).toEqual({
      measures: [],
      columns: ['amount'],
    })
    expect(arithmeticInputs('{orders.revenue} * fx_rate')).toEqual({
      measures: ['orders.revenue'],
      columns: ['fx_rate'],
    })
  })

  it('reads the names inside NULLIF, COALESCE, ROUND and CAST, nested as written', () => {
    // A guarded ratio reads both of its measures.
    expect(arithmeticInputs('{net_revenue} / NULLIF({marketing_spend}, 0)')).toEqual({
      measures: ['net_revenue', 'marketing_spend'],
      columns: [],
    })
    expect(arithmeticInputs('COALESCE({revenue}, 0) - COALESCE({CUBE.refunds}, 0)')).toEqual({
      measures: ['revenue', 'refunds'],
      columns: [],
    })
    expect(arithmeticInputs('round({net_revenue} / {marketing_spend}, 2)')).toEqual({
      measures: ['net_revenue', 'marketing_spend'],
      columns: [],
    })
    expect(
      arithmeticInputs('100.0 * CAST({orders} AS DOUBLE PRECISION) / NULLIF({sessions}, 0)'),
    ).toEqual({ measures: ['orders', 'sessions'], columns: [] })
    expect(
      arithmeticInputs(
        'ROUND(CAST(COALESCE({orders.revenue}, 0) AS DECIMAL(18, 4)) / NULLIF(COALESCE({orders.order_count}, 0), 0), 2)',
      ),
    ).toEqual({ measures: ['orders.revenue', 'orders.order_count'], columns: [] })
    expect(arithmeticInputs('COALESCE({CUBE}.amount_eur, 0) * ${CUBE}.fx_rate')).toEqual({
      measures: [],
      columns: ['amount_eur', 'fx_rate'],
    })
    expect(arithmeticInputs('-ROUND({gross_margin}, 1)')).toEqual({
      measures: ['gross_margin'],
      columns: [],
    })
  })

  it('reads nothing of any other calculation: a function, a keyword, a literal or a qualified column', () => {
    for (const sql of [
      'SUM({CUBE}.amount_eur)',
      'ABS({revenue}) / {orders}',
      'CASE WHEN {sessions} > 0 THEN {orders} / {sessions} END',
      'NULLIF({sessions}, 0, 1)',
      'NULLIF({sessions})',
      'ROUND({revenue}, 2, 1)',
      'COALESCE()',
      'COALESCE({revenue}, NULL)',
      "COALESCE({revenue}, '0')",
      'CAST({orders} AS numeric',
      'CAST({orders} AS DECIMAL(scale))',
      'CAST({orders})',
      'ROUND {revenue}',
      'NULLIF(orders.amount, 0)',
      '{revenue} / ',
      '({revenue}',
      '(({revenue}))) + (',
      `${'('.repeat(60)}{revenue}${')'.repeat(60)}`,
      "CASE WHEN currency = 'EUR' THEN amount END",
      'amount_eur * 1.1 + bonus IS NULL',
      'orders.amount_eur * fx_rate',
      "{CUBE}.amount || 'x'",
      'amount_eur, fx_rate',
      '1',
      '',
    ])
      expect(arithmeticInputs(sql), sql).toBeNull()
  })
})

const member = (
  name: string,
  calc: { refs?: string[]; columns?: string[] } | null,
): ConversionMember => ({
  ref: `dbt:${name}`,
  name,
  calc: calc && { refs: calc.refs ?? [], columns: calc.columns ?? [] },
})

describe('a conversion', () => {
  const eur = member('partners.commission_eur', { columns: ['commission_eur'] })
  const usd = member('partners.commission_usd', {
    columns: ['commission_eur', 'exchange_rate_usd'],
  })

  it('is the metric that reads another’s inputs and one column more, named in another currency', () => {
    expect(conversionsOf([usd, eur])).toEqual([
      {
        from: 'dbt:partners.commission_eur',
        to: 'dbt:partners.commission_usd',
        by: 'exchange_rate_usd',
        currencies: ['EUR', 'USD'],
      },
    ])
  })

  it('is none when the names differ by more than a currency, or the inputs by more than a column', () => {
    const forecast = member('partners.forecast_commission_eur', {
      columns: ['is_forecast', 'commission_eur'],
    })
    const line = member('partners.commission_retail_eur', { columns: ['commission_eur', 'retail'] })
    const twice = member('partners.commission_gbp', {
      columns: ['commission_eur', 'exchange_rate_usd', 'exchange_rate_gbp'],
    })
    expect(conversionsOf([eur, forecast, line, twice])).toEqual([])
  })

  it('is none across views, and none when two metrics could each be the one it is converted from', () => {
    const elsewhere = member('payouts.commission_usd', { columns: [...usd.calc!.columns] })
    expect(conversionsOf([eur, elsewhere])).toEqual([])
    const sek = member('partners.commission_sek', { columns: ['commission_eur'] })
    expect(conversionsOf([eur, sek, usd]).map((c) => c.to)).toEqual([])
  })

  it('finds the 37 twins of the example project’s shape, and no forecast or product line', async () => {
    const read = await mapDefinitions(
      parseSemanticManifest(JSON.stringify(partnerManifest(exampleShape)))!,
    )
    expect(read.complete).toBe(true)
    const members = read.definitions.map((d) => ({
      ref: d.ref,
      name: d.name,
      calc: d.calc ?? null,
    }))
    const found = conversionsOf(members)
    const twins = [...stemsOf(exampleShape), ...summedOf(exampleShape)]
    expect(found).toHaveLength(37)
    expect(found.map((c) => [c.from, c.to, c.by]).sort()).toEqual(
      twins
        .map((stem) => [
          `dbt:partner_results.${stem}_eur`,
          `dbt:partner_results.${stem}_usd`,
          'exchange_rate_usd',
        ])
        .sort(),
    )
  })
})

describe('a view of thousands of metrics', () => {
  it('finds its conversions by lookup, not by comparing each pair', () => {
    const members = Array.from({ length: 2_500 }, (_, n) => [
      member(`orders.amount_${n}_eur`, { columns: [`amount_${n}_eur`] }),
      member(`orders.amount_${n}_usd`, { columns: [`amount_${n}_eur`, 'exchange_rate_usd'] }),
    ]).flat()
    const started = performance.now()
    const found = conversionsOf(members)
    // Each pair compared would be 25 million comparisons, seconds even on a quiet machine.
    expect(performance.now() - started).toBeLessThan(2_000)
    expect(found).toHaveLength(2_500)
    expect(found[0]).toMatchObject({
      from: 'dbt:orders.amount_0_eur',
      to: 'dbt:orders.amount_0_usd',
    })
  })
})
