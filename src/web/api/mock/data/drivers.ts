import { driverTitle } from '@domain/drivers'
import type { DriverWay } from '@domain/item'
import { withWhen, type Fact, type StoredFact } from '@/model/items'

/**
 * What ?demo=drivers adds to Context: drivers people wrote about the demo's metrics (FR-150), what
 * moves each metric as its owner says, with a source. Most are published; one in Norway needs a
 * recheck, and one is Jon Abara's draft. Net revenue moves Gross margin and Return on ad spend and
 * has drivers of its own, so its page's What moves it opens a step deeper there. Invented, as the
 * rest of the demo. The service's demo says the same, minus the draft (db/seed/fixtures/drivers.ts);
 * tests/web/mock/demo-drivers.test.ts holds the two alike.
 */
type Written = {
  id: string
  from: string
  to: string
  way: DriverWay
  /** Part of how the metric it moves is calculated. */
  part?: boolean
  domain: Fact['domain']
  why: string
  source: string
  quote: string
  /** Where it holds: none is every market. */
  where?: string[]
  valid?: Fact['valid']
  status?: Fact['status']
  checkedBy?: string
  checkedOn?: string
}

const written: Written[] = [
  {
    id: 'itm_drv_shipping_orders',
    from: 'On-time shipping rate',
    to: 'Orders',
    way: 'same',
    domain: 'sales',
    why: 'When parcels arrive late, fewer people order again within the month.',
    source: 'https://wiki.example/ops/late-parcels',
    quote: 'Repeat orders fell in the four weeks after each late delivery.',
  },
  {
    id: 'itm_drv_conversion_orders',
    from: 'Conversion rate',
    to: 'Orders',
    way: 'same',
    part: true,
    domain: 'sales',
    why: 'Orders are the visits that end in a paid order, so a higher conversion rate means more orders.',
    source: 'https://wiki.example/data/definitions/orders',
    quote: 'Orders counts every visit that ends in a completed, paid order.',
  },
  {
    id: 'itm_drv_discount_orders_norway',
    from: 'Discount cost',
    to: 'Orders',
    way: 'same',
    domain: 'sales',
    why: 'Price promotions in Norway lift orders while they run.',
    source: 'https://wiki.example/sales/norway-promotions',
    quote: 'Orders in Norway rose in every week a price promotion ran in 2025.',
    where: ['Norway'],
    valid: { from: '2025-01-01' },
    status: 'Needs a recheck',
    checkedOn: '14 Jul 2026',
  },
  {
    id: 'itm_drv_new_customers_orders',
    from: 'New customers',
    to: 'Orders',
    way: 'same',
    domain: 'sales',
    why: 'First orders are about a third of all orders, so more new customers bring more orders.',
    source: 'https://wiki.example/sales/order-mix',
    quote: 'First orders made up 31 percent of orders in 2025.',
    status: 'Draft',
  },
  {
    id: 'itm_drv_gross_sales_net',
    from: 'Gross sales',
    to: 'Net revenue',
    way: 'same',
    part: true,
    domain: 'sales',
    why: 'Net revenue starts from gross sales: every sale before anything is taken off.',
    source: 'https://wiki.example/data/definitions/net-revenue',
    quote: 'Net revenue = gross sales - returns - discounts - VAT - payment fees.',
  },
  {
    id: 'itm_drv_returns_net',
    from: 'Returns',
    to: 'Net revenue',
    way: 'opposite',
    part: true,
    domain: 'sales',
    why: 'Each return is taken off net revenue in the month the goods come back.',
    source: 'https://wiki.example/data/definitions/net-revenue',
    quote: 'Net revenue = gross sales - returns - discounts - VAT - payment fees.',
  },
  {
    id: 'itm_drv_discount_net',
    from: 'Discount cost',
    to: 'Net revenue',
    way: 'opposite',
    part: true,
    domain: 'sales',
    why: 'Discounts are taken off net revenue, so a deeper discount lowers it.',
    source: 'https://wiki.example/data/definitions/net-revenue',
    quote: 'Net revenue = gross sales - returns - discounts - VAT - payment fees.',
  },
  {
    id: 'itm_drv_net_margin',
    from: 'Net revenue',
    to: 'Gross margin',
    way: 'same',
    part: true,
    domain: 'sales',
    why: 'Gross margin is net revenue less the cost of the goods sold.',
    source: 'https://wiki.example/data/definitions/gross-margin',
    quote: 'Gross margin = net revenue - cost of goods sold.',
  },
  {
    id: 'itm_drv_discount_margin_sweden',
    from: 'Discount cost',
    to: 'Gross margin',
    way: 'opposite',
    domain: 'sales',
    why: 'Promotions in Sweden are paid from our margin, not by the suppliers.',
    source: 'https://wiki.example/sales/sweden-promotions',
    quote: 'Swedish suppliers do not share the cost of price promotions.',
    where: ['Sweden'],
  },
  {
    id: 'itm_drv_net_roas',
    from: 'Net revenue',
    to: 'Return on ad spend',
    way: 'same',
    part: true,
    domain: 'paid_media',
    why: 'Return on ad spend is net revenue from paid media divided by marketing spend.',
    source: 'https://wiki.example/marketing/definitions/roas',
    quote: 'ROAS = net revenue from paid media / marketing spend.',
    checkedBy: 'Priya Nair',
  },
  {
    id: 'itm_drv_spend_roas',
    from: 'Marketing spend',
    to: 'Return on ad spend',
    way: 'opposite',
    part: true,
    domain: 'paid_media',
    why: 'Return on ad spend is net revenue from paid media divided by marketing spend.',
    source: 'https://wiki.example/marketing/definitions/roas',
    quote: 'ROAS = net revenue from paid media / marketing spend.',
    checkedBy: 'Priya Nair',
  },
  {
    id: 'itm_drv_spend_new_customers',
    from: 'Marketing spend',
    to: 'New customers',
    way: 'same',
    domain: 'customer_value',
    why: 'The spring hold-out test showed that paid campaigns bring new customers within two weeks.',
    source: 'https://wiki.example/marketing/spring-holdout-2026',
    quote: 'Markets with paid campaigns gained 18 percent more new customers than the hold-out.',
    checkedBy: 'Noor Haddad',
  },
  {
    id: 'itm_drv_shipping_repeat',
    from: 'On-time shipping rate',
    to: 'Repeat purchase rate',
    way: 'same',
    domain: 'customer_value',
    why: 'A late first parcel makes a second order less likely.',
    source: 'https://wiki.example/customers/late-first-parcel',
    quote: 'Customers whose first parcel was late ordered again half as often.',
    checkedBy: 'Noor Haddad',
  },
  {
    id: 'itm_drv_shipping_support',
    from: 'On-time shipping rate',
    to: 'Support contacts',
    way: 'opposite',
    domain: 'sales',
    why: 'Support logs show that one in three contacts asks where a parcel is.',
    source: 'https://wiki.example/support/contact-reasons-2026',
    quote: 'Where is my parcel: 34 percent of contacts in the first half of 2026.',
  },
]

/** The drivers ?demo=drivers adds, as Context lists them. */
export function demoDrivers(): Fact[] {
  return written.map((d): Fact => {
    const status = d.status ?? 'Live'
    const stored: StoredFact = {
      id: d.id,
      title: driverTitle(d.from, d.to, d.way),
      summary: d.why,
      domain: d.domain,
      kind: 'driver',
      where: d.where ?? [],
      valid: d.valid ?? {},
      status,
      checkedBy: status === 'Draft' ? '' : (d.checkedBy ?? 'Jon Abara'),
      checkedOn: status === 'Draft' ? '' : (d.checkedOn ?? '3 Oct 2026'),
      ...(status === 'Draft' ? { by: 'Jon Abara' } : {}),
      ...(status === 'Needs a recheck' ? { outOfDate: 'Its check date passed on 12 Oct.' } : {}),
      // Every driver has a check date (FR-127): 90 days on from its last check; a draft's is set
      // when it is published.
      ...(status === 'Draft'
        ? {}
        : { checkBy: status === 'Needs a recheck' ? '2026-10-12' : '2027-01-01' }),
      source: d.source,
      quote: d.quote,
      dontConclude: '',
      moves: { from: d.from, to: d.to, way: d.way, part: !!d.part },
    }
    return withWhen(stored)
  })
}
