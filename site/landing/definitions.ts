/*
  The landing page's definitions window (landing/components/Definitions.astro): the demo's metrics
  and dimensions as its Definitions page shows them. A metric opens on its definition, What moves
  it and What it moves (the drivers its owners wrote), and the notes about it; a dimension opens on
  its values and the notes that name them.
  Names, groups, definitions and other names are the demo's (docs/design/demo-world.md, sections 4
  to 6, and the Cube model). The drivers are the 13 the demo publishes (db/seed/fixtures/drivers.ts),
  so every metric a tree names can open. The notes are some of the demo's own, with their kind and
  where they apply: hand-written story notes (db/seed/fixtures/story-facts.ts, db/seed/story.ts,
  their kind the template's in docs/design/demo-world.md section 9), facts about any value
  (db/seed/fixtures/items.ts) and items about the other dimensions
  (db/seed/fixtures/dimension-items.ts). The demo holds dozens of notes about each metric, so the
  window gives no count. test/landing.test.ts holds every part to the data it comes from.
*/

/** How a context item shows its kind: Event, Warning, Rule or Guide (docs/product.md section 7). */
export type Kind = 'event' | 'issue' | 'note' | 'guide'

export type Note = {
  title: string
  kind: Kind
  /** The metric it is about, by key. */
  metric: string
  /** The values it applies to, by name. */
  values: readonly string[]
  /** A dimension it applies to with any value, by name. */
  any?: string
}

export type Metric = {
  key: string
  name: string
  group: string
  /** Another name analysts use for it. */
  aka?: string
  /** What the Cube model says it means; none when the model says nothing. */
  definition: string | null
}

/** What moves a metric, as its owner wrote it: which way, never how much (FR-150). */
export type Driver = {
  /** The metric that moves, and the metric it moves, by key. */
  from: string
  to: string
  way: 'same' | 'opposite'
  /** Part of how the metric it moves is calculated. */
  part?: true
  /** The one market it holds in; none is every market. */
  where?: string
  /** Why its owner believes it. */
  why: string
}

export type Dimension = {
  key: string
  name: string
  definition: string
  /** Its values, each with the other names people use for it. */
  values: readonly { name: string; aka?: string }[]
  /** Titles of some of the notes that name its values. */
  notes: readonly string[]
}

export const metrics: readonly Metric[] = [
  {
    key: 'orders',
    name: 'Orders',
    group: 'Payments',
    definition:
      'The value of orders customers completed and paid for, in euros at the daily rate. Cancelled orders and failed payments are left out.',
  },
  {
    key: 'net_revenue',
    name: 'Net revenue',
    group: 'Revenue',
    aka: 'Net sales',
    definition:
      'Gross sales after returns, discounts, VAT and payment fees, in euros. The figure finance reports each month.',
  },
  {
    key: 'gross_margin',
    name: 'Gross margin',
    group: 'Basket',
    aka: 'Margin rate',
    definition:
      'Net revenue minus what the goods cost us, as a share of net revenue, for orders shipped.',
  },
  {
    key: 'discount_cost',
    name: 'Discount cost',
    group: 'Marketing',
    definition:
      'The value of the discounts and gift vouchers customers used, in euros, on the day they used them.',
  },
  {
    key: 'return_on_ad_spend',
    name: 'Return on ad spend',
    group: 'Marketing',
    definition:
      'Net revenue attributed to paid media divided by paid media spend. Attribution is the last click within 30 days.',
  },
  {
    key: 'gross_sales',
    name: 'Gross sales',
    group: 'Revenue',
    aka: 'GMV',
    definition:
      'The value of every order at full price, in euros, before returns, discounts and VAT.',
  },
  {
    key: 'returns',
    name: 'Returns',
    group: 'Payments',
    definition:
      'The value of products customers sent back, in euros at the daily rate, on the day the payment provider confirmed the refund.',
  },
  {
    key: 'conversion_rate',
    name: 'Conversion rate',
    group: 'Marketing',
    definition: 'The share of new accounts that place a first paid order within 30 days.',
  },
  {
    key: 'on_time_shipping_rate',
    name: 'On-time shipping rate',
    group: 'Operations',
    definition: null,
  },
  {
    key: 'marketing_spend',
    name: 'Marketing spend',
    group: 'Marketing',
    definition:
      'Money paid to media, partners and agencies, in euros, on the day the cost was booked. Discounts are not marketing spend.',
  },
  {
    key: 'new_customers',
    name: 'New customers',
    group: 'Customers',
    definition:
      'Customers who created an account in the period and confirmed it. Test and staff accounts are left out.',
  },
  {
    key: 'repeat_purchase_rate',
    name: 'Repeat purchase rate',
    group: 'Customers',
    definition:
      'The share of customers active in the previous month who are active again this month.',
  },
  {
    key: 'support_contacts',
    name: 'Support contacts',
    group: 'Operations',
    definition: 'Chats, emails and calls to customer service that someone on our team answered.',
  },
]

export const drivers: readonly Driver[] = [
  {
    from: 'on_time_shipping_rate',
    to: 'orders',
    way: 'same',
    why: 'When parcels arrive late, fewer people order again within the month.',
  },
  {
    from: 'conversion_rate',
    to: 'orders',
    way: 'same',
    part: true,
    why: 'Orders are the visits that end in a paid order, so a higher conversion rate means more orders.',
  },
  {
    from: 'discount_cost',
    to: 'orders',
    way: 'same',
    where: 'Norway',
    why: 'Price promotions in Norway lift orders while they run.',
  },
  {
    from: 'gross_sales',
    to: 'net_revenue',
    way: 'same',
    part: true,
    why: 'Net revenue starts from gross sales: every sale before anything is taken off.',
  },
  {
    from: 'returns',
    to: 'net_revenue',
    way: 'opposite',
    part: true,
    why: 'Each return is taken off net revenue in the month the goods come back.',
  },
  {
    from: 'discount_cost',
    to: 'net_revenue',
    way: 'opposite',
    part: true,
    why: 'Discounts are taken off net revenue, so a deeper discount lowers it.',
  },
  {
    from: 'net_revenue',
    to: 'gross_margin',
    way: 'same',
    part: true,
    why: 'Gross margin is net revenue less the cost of the goods sold.',
  },
  {
    from: 'discount_cost',
    to: 'gross_margin',
    way: 'opposite',
    where: 'Sweden',
    why: 'Promotions in Sweden are paid from our margin, not by the suppliers.',
  },
  {
    from: 'net_revenue',
    to: 'return_on_ad_spend',
    way: 'same',
    part: true,
    why: 'Return on ad spend is net revenue from paid media divided by marketing spend.',
  },
  {
    from: 'marketing_spend',
    to: 'return_on_ad_spend',
    way: 'opposite',
    part: true,
    why: 'Return on ad spend is net revenue from paid media divided by marketing spend.',
  },
  {
    from: 'marketing_spend',
    to: 'new_customers',
    way: 'same',
    why: 'The spring hold-out test showed that paid campaigns bring new customers within two weeks.',
  },
  {
    from: 'on_time_shipping_rate',
    to: 'repeat_purchase_rate',
    way: 'same',
    why: 'A late first parcel makes a second order less likely.',
  },
  {
    from: 'on_time_shipping_rate',
    to: 'support_contacts',
    way: 'opposite',
    why: 'Support logs show that one in three contacts asks where a parcel is.',
  },
]

export const notes: readonly Note[] = [
  {
    title: 'Online sales to Norway stopped on 4 August 2026',
    kind: 'event',
    metric: 'orders',
    values: ['Norway'],
  },
  {
    title: 'Orders lags by one day in the source tool',
    kind: 'note',
    metric: 'orders',
    values: ['Germany'],
  },
  {
    title: 'Data for Orders before 19 January 2026 is not reliable',
    kind: 'note',
    metric: 'orders',
    values: ['Sweden'],
  },
  {
    title: 'Orders is reported in local currency before conversion',
    kind: 'note',
    metric: 'orders',
    values: ['Poland'],
  },
  {
    title: 'Orders are booked in the currency of each market',
    kind: 'note',
    metric: 'orders',
    values: [],
    any: 'Market',
  },
  {
    title: 'Comparing net revenue across markets with different tax rules',
    kind: 'guide',
    metric: 'net_revenue',
    values: [],
    any: 'Market',
  },
  {
    title: 'What to rule out before explaining a jump in Gross margin',
    kind: 'guide',
    metric: 'gross_margin',
    values: ['Spain'],
  },
  {
    title: 'Regulator paused price promotions in Italy on 18 April 2026',
    kind: 'event',
    metric: 'discount_cost',
    values: ['Italy'],
  },
  {
    title: 'New VAT rate applied in Norway from 3 August 2025',
    kind: 'event',
    metric: 'discount_cost',
    values: ['Norway'],
  },
  {
    title: 'Autumn Gear Up campaigns started a week early on 15 September 2025',
    kind: 'event',
    metric: 'discount_cost',
    values: [],
    any: 'Campaign',
  },
  {
    title: 'Paid search stopped bidding on brand terms on 14 September 2026',
    kind: 'event',
    metric: 'return_on_ad_spend',
    values: ['Paid search', 'Organic'],
  },
  {
    title: 'Festival Season campaign in Germany started on 3 August 2026',
    kind: 'event',
    metric: 'return_on_ad_spend',
    values: ['Germany', 'Germany Festival Season 2026 Social'],
  },
  {
    title: 'How to read return on ad spend for one campaign',
    kind: 'guide',
    metric: 'return_on_ad_spend',
    values: [],
    any: 'Campaign',
  },
  {
    title: 'Online sales to Norway stopped on 4 August 2026',
    kind: 'event',
    metric: 'gross_sales',
    values: ['Norway'],
  },
  {
    title: 'Checklist before you report a change in Gross sales',
    kind: 'guide',
    metric: 'gross_sales',
    values: ['Netherlands'],
  },
  {
    title: 'Returns changed definition on 28 April 2026',
    kind: 'note',
    metric: 'returns',
    values: ['Norway'],
  },
  {
    title: 'Comparing Paid search spend with Email spend',
    kind: 'guide',
    metric: 'marketing_spend',
    values: ['Paid search', 'Email'],
  },
  {
    title: "Spring campaigns reuse last year's names",
    kind: 'note',
    metric: 'marketing_spend',
    values: [],
    any: 'Campaign',
  },
  {
    title: 'Marketplace partner reporting for Norway is down',
    kind: 'issue',
    metric: 'new_customers',
    values: ['Norway', 'Marketplace'],
  },
  {
    title: 'Android sign-ups before app version 4.2 have no channel',
    kind: 'note',
    metric: 'new_customers',
    values: ['Android'],
    any: 'Channel',
  },
  {
    title: 'The iOS app started asking for sign-in at checkout on 15 September 2026',
    kind: 'event',
    metric: 'new_customers',
    values: ['iOS'],
  },
  {
    title: 'Before you compare Repeat purchase rate by platform',
    kind: 'guide',
    metric: 'repeat_purchase_rate',
    values: ['Web', 'iOS', 'Android'],
  },
]

export const dimensions: readonly Dimension[] = [
  {
    key: 'market',
    name: 'Market',
    definition: 'The country or region the order ships to.',
    values: [
      { name: 'Norway', aka: 'Norge' },
      { name: 'Spain', aka: 'Espana' },
      { name: 'Poland', aka: 'Polska' },
      { name: 'France' },
      { name: 'Germany', aka: 'Deutschland' },
      { name: 'United Kingdom', aka: 'Great Britain, UK' },
      { name: 'Netherlands' },
      { name: 'Italy' },
      { name: 'Canada' },
      { name: 'United States', aka: 'USA, United States of America' },
      { name: 'Sweden' },
      { name: 'Mexico' },
    ],
    notes: [
      'Online sales to Norway stopped on 4 August 2026',
      'Orders lags by one day in the source tool',
      'Returns changed definition on 28 April 2026',
      'Regulator paused price promotions in Italy on 18 April 2026',
      'Marketplace partner reporting for Norway is down',
      'Comparing net revenue across markets with different tax rules',
    ],
  },
  {
    key: 'channel',
    name: 'Channel',
    definition: 'How the customer first came to us, from the attribution at sign-up.',
    values: [
      { name: 'Marketplace', aka: 'Marketplaces' },
      { name: 'Paid search' },
      { name: 'Email' },
      { name: 'Organic' },
    ],
    notes: [
      'Paid search stopped bidding on brand terms on 14 September 2026',
      'Comparing Paid search spend with Email spend',
      'Marketplace partner reporting for Norway is down',
      'Android sign-ups before app version 4.2 have no channel',
    ],
  },
  {
    key: 'platform',
    name: 'Platform',
    definition: 'Where the order was placed: the website, the iOS app or the Android app.',
    values: [{ name: 'Web' }, { name: 'iOS' }, { name: 'Android' }],
    notes: [
      'The iOS app started asking for sign-in at checkout on 15 September 2026',
      'Android sign-ups before app version 4.2 have no channel',
      'Before you compare Repeat purchase rate by platform',
    ],
  },
]

/** What the window's list holds, in order: the rest open from a tree. */
export const listed = {
  metrics: ['orders', 'net_revenue', 'gross_margin', 'discount_cost', 'return_on_ad_spend'],
  dimensions: ['market', 'channel', 'platform'],
} as const

export const metricOf = (key: string) => metrics.find((m) => m.key === key)!
export const notesAbout = (key: string) => notes.filter((n) => n.metric === key)
/** The drivers of a metric: what moves it. */
export const driversOf = (key: string) => drivers.filter((d) => d.to === key)
/** What a metric moves. */
export const movedBy = (key: string) => drivers.filter((d) => d.from === key)
