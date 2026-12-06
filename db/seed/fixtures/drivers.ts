import type { DriverWay } from '../../../src/domain/item.ts'

/*
  What moves the demo's metrics, as their owners wrote it (FR-150): the drivers a visitor meets under
  What moves it on a metric's page and in Context. The demo's present publishes each through the
  service (story.ts), as the owner of the domain of the metric it moves would, each with a check date
  90 days on: the service counts a check date from the day of publishing, so none starts past due. Net revenue moves
  Gross margin and Return on ad spend and has drivers of its own, so its page's tree opens a step
  deeper there; Orders has three, one only in Norway.

  The mock's ?demo=drivers (src/web/api/mock/data/drivers.ts) tells the same story with the same
  words, and tests/web/mock/demo-drivers.test.ts holds the two alike. A driver says which way and
  never how much, so no figure stands in a summary. Every name, address and quote is invented; an
  `.example` address never resolves (docs/design/demo-world.md, section 10.4).
*/

export type DemoDriver = {
  /** The metric that moves and the metric it moves, by the vocabulary's ids. */
  from: string
  to: string
  way: DriverWay
  /** Part of how the metric it moves is calculated. */
  part?: true
  /** The domain of the metric it moves. */
  areaId: string
  /** Who writes and publishes it: the owner of that domain, by the demo people's sign-in names. */
  by: string
  /** Why its owner believes it, in one or two plain sentences. */
  summary: string
  source: string
  quote: string
  /** Where it holds, by market ids: none is every market. */
  markets?: string[]
  /** The first day it holds from: none is always. */
  since?: string
}

export const demoDrivers: readonly DemoDriver[] = [
  {
    from: 'on_time_shipping_rate',
    to: 'orders',
    way: 'same',
    areaId: 'area_sales',
    by: 'jon',
    summary: 'When parcels arrive late, fewer people order again within the month.',
    source: 'https://wiki.example/ops/late-parcels',
    quote: 'Repeat orders fell in the four weeks after each late delivery.',
  },
  {
    from: 'conversion_rate',
    to: 'orders',
    way: 'same',
    part: true,
    areaId: 'area_sales',
    by: 'jon',
    summary:
      'Orders are the visits that end in a paid order, so a higher conversion rate means more orders.',
    source: 'https://wiki.example/data/definitions/orders',
    quote: 'Orders counts every visit that ends in a completed, paid order.',
  },
  {
    from: 'discount_cost',
    to: 'orders',
    way: 'same',
    areaId: 'area_sales',
    by: 'jon',
    summary: 'Price promotions in Norway lift orders while they run.',
    source: 'https://wiki.example/sales/norway-promotions',
    quote: 'Orders in Norway rose in every week a price promotion ran in 2025.',
    markets: ['norway'],
    since: '2025-01-01',
  },
  {
    from: 'gross_sales',
    to: 'net_revenue',
    way: 'same',
    part: true,
    areaId: 'area_sales',
    by: 'jon',
    summary: 'Net revenue starts from gross sales: every sale before anything is taken off.',
    source: 'https://wiki.example/data/definitions/net-revenue',
    quote: 'Net revenue = gross sales - returns - discounts - VAT - payment fees.',
  },
  {
    from: 'returns',
    to: 'net_revenue',
    way: 'opposite',
    part: true,
    areaId: 'area_sales',
    by: 'jon',
    summary: 'Each return is taken off net revenue in the month the goods come back.',
    source: 'https://wiki.example/data/definitions/net-revenue',
    quote: 'Net revenue = gross sales - returns - discounts - VAT - payment fees.',
  },
  {
    from: 'discount_cost',
    to: 'net_revenue',
    way: 'opposite',
    part: true,
    areaId: 'area_sales',
    by: 'jon',
    summary: 'Discounts are taken off net revenue, so a deeper discount lowers it.',
    source: 'https://wiki.example/data/definitions/net-revenue',
    quote: 'Net revenue = gross sales - returns - discounts - VAT - payment fees.',
  },
  {
    from: 'net_revenue',
    to: 'gross_margin',
    way: 'same',
    part: true,
    areaId: 'area_sales',
    by: 'jon',
    summary: 'Gross margin is net revenue less the cost of the goods sold.',
    source: 'https://wiki.example/data/definitions/gross-margin',
    quote: 'Gross margin = net revenue - cost of goods sold.',
  },
  {
    from: 'discount_cost',
    to: 'gross_margin',
    way: 'opposite',
    areaId: 'area_sales',
    by: 'jon',
    summary: 'Promotions in Sweden are paid from our margin, not by the suppliers.',
    source: 'https://wiki.example/sales/sweden-promotions',
    quote: 'Swedish suppliers do not share the cost of price promotions.',
    markets: ['sweden'],
  },
  {
    from: 'net_revenue',
    to: 'return_on_ad_spend',
    way: 'same',
    part: true,
    areaId: 'area_paid_media',
    by: 'priya',
    summary: 'Return on ad spend is net revenue from paid media divided by marketing spend.',
    source: 'https://wiki.example/marketing/definitions/roas',
    quote: 'ROAS = net revenue from paid media / marketing spend.',
  },
  {
    from: 'marketing_spend',
    to: 'return_on_ad_spend',
    way: 'opposite',
    part: true,
    areaId: 'area_paid_media',
    by: 'priya',
    summary: 'Return on ad spend is net revenue from paid media divided by marketing spend.',
    source: 'https://wiki.example/marketing/definitions/roas',
    quote: 'ROAS = net revenue from paid media / marketing spend.',
  },
  {
    from: 'marketing_spend',
    to: 'new_customers',
    way: 'same',
    areaId: 'area_customer_value',
    by: 'noor',
    summary:
      'The spring hold-out test showed that paid campaigns bring new customers within two weeks.',
    source: 'https://wiki.example/marketing/spring-holdout-2026',
    quote: 'Markets with paid campaigns gained 18 percent more new customers than the hold-out.',
  },
  {
    from: 'on_time_shipping_rate',
    to: 'repeat_purchase_rate',
    way: 'same',
    areaId: 'area_customer_value',
    by: 'noor',
    summary: 'A late first parcel makes a second order less likely.',
    source: 'https://wiki.example/customers/late-first-parcel',
    quote: 'Customers whose first parcel was late ordered again half as often.',
  },
  {
    from: 'on_time_shipping_rate',
    to: 'support_contacts',
    way: 'opposite',
    areaId: 'area_sales',
    by: 'jon',
    summary: 'Support logs show that one in three contacts asks where a parcel is.',
    source: 'https://wiki.example/support/contact-reasons-2026',
    quote: 'Where is my parcel: 34 percent of contacts in the first half of 2026.',
  },
]
