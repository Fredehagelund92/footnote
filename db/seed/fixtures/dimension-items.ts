import type { ItemKind } from '../../../src/domain/item.ts'

/*
  Context about the dimensions other than Market (Product, Channel, Platform and Campaign), written
  by hand, so the demo does not teach that context is only about where. Some name a market beside
  another dimension. The generated library is all markets; these take the last places of a library of
  100 items or more (items.ts), and the mock world has the same 18 items by id (src/web/api/mock/
  data/world.ts). tests/web/mock/dimension-items.test.ts holds the two alike.

  Every name, event and address is invented; an `.example` address never resolves. Dates stay before
  the fixture "today" (reference-data.ts). No title or summary has a percent sign or a causal word
  (docs/design/demo-world.md, sections 1 and 10.3). None is an issue: the seed's issues are the seven in
  items.ts, and a test counts them.
*/

export type DimensionItem = {
  /** An id as the service takes it: `itm_` and 8 to 16 letters or digits. The mock uses it too. */
  id: string
  kind: ItemKind
  areaId: string
  /** The person who wrote and last checked it, by the seeded people's names. */
  by: string
  title: string
  summary: string
  /** A guide's steps. */
  body?: string
  /** What it applies to, by the vocabulary's ids. */
  metrics: string[]
  /** Dimensions it applies to with any value of them. */
  dimensions?: string[]
  values?: { dimension: string; value: string }[]
  /** The first day it applies, and the first day it no longer does (null: no end). */
  start: string
  end: string | null
  /** An archived item stays, retired, with the one that replaced it naming it. */
  retired?: true
  version: number
  /** The day it was first published, when it has more than one version. */
  created?: string
  /** The day of its last check: its source's date, and the day its current version took effect. */
  checked: string
  source: string
  quote: string
  notToConclude: string
  /** The item whose current version replaces this one's, and the one it names as disagreeing. */
  replaces?: string
  disagreesWith?: string
}

export const dimensionItems: readonly DimensionItem[] = [
  // Product
  {
    id: 'itm_returnswindow',
    kind: 'note',
    areaId: 'area_sales',
    by: 'Sofia Brandt',
    title: 'Returns window is 60 days for Footwear and 30 days for Climbing',
    summary:
      'Customers can send Footwear back for 60 days after it arrives, and Climbing gear for 30 days. A first-time buyer of Footwear is final after 60 days.',
    metrics: ['first_time_buyers'],
    values: [
      { dimension: 'product', value: 'footwear' },
      { dimension: 'product', value: 'climbing' },
    ],
    start: '2026-02-02',
    end: null,
    version: 3,
    created: '2026-01-26',
    checked: '2026-10-02',
    source: 'https://wiki.example/returns/window-by-product',
    quote:
      'From 2 February 2026 Footwear may be returned within 60 days. All other products keep 30 days.',
    notToConclude:
      "Footwear returns that come in after 30 days aren't late. They are inside the window.",
    replaces: 'itm_returnsall30',
    disagreesWith: 'itm_footwearfirst',
  },
  {
    id: 'itm_returnsall30',
    kind: 'note',
    areaId: 'area_sales',
    by: 'Sofia Brandt',
    title: 'Returns window is 30 days for every product',
    summary:
      'Customers can send any product back for 30 days after it arrives. A first-time buyer is final after 30 days.',
    metrics: ['first_time_buyers'],
    start: '2025-01-01',
    end: '2026-02-02',
    retired: true,
    version: 2,
    created: '2025-01-20',
    checked: '2025-03-09',
    source: 'https://wiki.example/returns/window',
    quote: 'Returns are accepted for 30 days after the order arrives, for every product group.',
    notToConclude: "Footwear returns after 30 days weren't late from February 2026.",
  },
  {
    id: 'itm_footwearfirst',
    kind: 'note',
    areaId: 'area_customer_value',
    by: 'Alex Moreau',
    title: 'Footwear first-time buyers are final after 30 days',
    summary:
      'A Footwear first-time buyer is final 30 days after the order arrives, once the returns window has closed. Read Footwear First-time buyers only for weeks older than 30 days.',
    metrics: ['first_time_buyers'],
    values: [{ dimension: 'product', value: 'footwear' }],
    start: '2025-09-15',
    end: null,
    version: 1,
    checked: '2026-09-14',
    source: 'https://wiki.example/customers/first-time-buyers-final',
    quote: 'A first order counts as final when its returns window has closed: 30 days.',
    notToConclude:
      "A Footwear first-time buyer isn't lost when the order comes back inside 30 days.",
    disagreesWith: 'itm_returnswindow',
  },
  {
    id: 'itm_climbingsplit',
    kind: 'event',
    areaId: 'area_sales',
    by: 'Jon Abara',
    title: 'Climbing gear started its own product group on 1 June 2026',
    summary:
      'Ropes, harnesses and carabiners moved from Camping to Climbing on 1 June 2026. Average order value in Camping before that day includes them, and in Climbing does not.',
    metrics: ['average_order_value'],
    values: [
      { dimension: 'product', value: 'camping' },
      { dimension: 'product', value: 'climbing' },
    ],
    start: '2026-06-01',
    end: null,
    version: 1,
    checked: '2026-09-18',
    source: 'https://wiki.example/merchandising/product-groups-2026-06-01',
    quote: 'From 1 June 2026, ropes, harnesses and carabiners belong to the Climbing group.',
    notToConclude:
      "A change in Camping Average order value in June 2026 isn't a change in what campers spend.",
  },
  {
    id: 'itm_giftsetunits',
    kind: 'note',
    areaId: 'area_sales',
    by: 'Sofia Brandt',
    title: 'Clothing gift sets count as one unit per order',
    summary:
      'A Clothing gift set counts as one unit in Units per order, whatever pieces it holds. Its pieces are not counted on their own.',
    metrics: ['units_per_order'],
    values: [{ dimension: 'product', value: 'clothing' }],
    start: '2025-09-01',
    end: null,
    version: 1,
    checked: '2026-08-11',
    source: 'https://wiki.example/data/definitions/units-per-order',
    quote: 'A set is sold under one product number, so the set is one unit in the basket.',
    notToConclude: "Fewer Clothing units per order in December isn't fewer pieces bought.",
  },
  {
    id: 'itm_marketcamping',
    kind: 'note',
    areaId: 'area_sales',
    by: 'Jon Abara',
    title: 'Camping on Marketplace is priced by the marketplace',
    summary:
      'Camping gear sold through Marketplace is priced by the marketplace. Average order value for it is the marketplace price, not ours.',
    metrics: ['average_order_value'],
    values: [
      { dimension: 'product', value: 'camping' },
      { dimension: 'channel', value: 'marketplace' },
    ],
    start: '2025-05-12',
    end: null,
    version: 1,
    checked: '2026-09-25',
    source: 'https://wiki.example/payments/marketplace-pricing',
    quote:
      'Marketplace listings are priced by the marketplace and we receive the order at that price.',
    notToConclude: "A low Average order value for Camping on Marketplace isn't a discount we gave.",
  },
  // Channel
  {
    id: 'itm_emailwindow',
    kind: 'note',
    areaId: 'area_marketing',
    by: 'Tomas Eriksen',
    title: 'Email first-time buyers count after a 7-day click window',
    summary:
      'A first-time buyer counts for Email when they clicked a link in one of our emails in the 7 days before their first order. An older click counts for Organic.',
    metrics: ['first_time_buyers'],
    values: [
      { dimension: 'channel', value: 'email' },
      { dimension: 'channel', value: 'organic' },
    ],
    start: '2026-01-12',
    end: null,
    version: 2,
    created: '2026-01-12',
    checked: '2026-10-01',
    source: 'https://wiki.example/marketing/email-attribution',
    quote:
      'Email gets credit for a first order placed up to 7 days after a click on one of its links.',
    notToConclude: "Email first-time buyers aren't everyone who opened an email.",
  },
  {
    id: 'itm_marketfirstde',
    kind: 'note',
    areaId: 'area_customer_value',
    by: 'Noor Haddad',
    title: 'Marketplace orders are left out of first-time buyers in Germany',
    summary:
      'First-time buyers in Germany leaves out customers who bought through a marketplace. The marketplace keeps their details, so we cannot tell a new customer from a returning one.',
    metrics: ['first_time_buyers'],
    values: [
      { dimension: 'channel', value: 'marketplace' },
      { dimension: 'market', value: 'germany' },
    ],
    start: '2025-11-03',
    end: null,
    version: 1,
    checked: '2026-09-08',
    source: 'https://wiki.example/data/definitions/first-time-buyers',
    quote:
      'Marketplace orders carry no customer account, so they are not matched to a first order.',
    notToConclude: "Germany's first-time buyers aren't every new person who bought from us.",
  },
  {
    id: 'itm_brandbidstop',
    kind: 'event',
    areaId: 'area_paid_media',
    by: 'Priya Nair',
    title: 'Paid search stopped bidding on brand terms on 14 September 2026',
    summary:
      'Paid search stopped bidding on our own brand name on 14 September 2026. Brand searches come in as Organic from that day, and Paid search spend is lower.',
    metrics: ['return_on_ad_spend'],
    values: [
      { dimension: 'channel', value: 'paid_search' },
      { dimension: 'channel', value: 'organic' },
    ],
    start: '2026-09-14',
    end: null,
    version: 1,
    checked: '2026-09-28',
    source: 'https://wiki.example/paid-media/brand-terms-2026-09-14',
    quote: 'Brand keywords were paused in every search account on 14 September 2026.',
    notToConclude: "More Organic orders after 14 September 2026 don't mean more people found us.",
  },
  {
    id: 'itm_searchvsemail',
    kind: 'guide',
    areaId: 'area_marketing',
    by: 'Tomas Eriksen',
    title: 'Comparing Paid search spend with Email spend',
    summary:
      'Comparing Paid search with Email by day gives the wrong picture. Paid search spend is booked the day after the click, and Email spend on the day it is sent.',
    body: '1. Move Paid search back by one day before you compare.\n2. Compare weeks, not single days.\n3. Leave out the week a sale starts.',
    metrics: ['marketing_spend'],
    values: [
      { dimension: 'channel', value: 'paid_search' },
      { dimension: 'channel', value: 'email' },
    ],
    start: '2025-01-01',
    end: null,
    version: 1,
    checked: '2026-09-30',
    source: 'https://wiki.example/marketing/spend-calendar',
    quote:
      'Paid search costs are booked the day after the click. Email costs are booked on send day.',
    notToConclude:
      "A day with high Paid search spend and low Email spend isn't a move between channels.",
  },
  // Platform
  {
    id: 'itm_androidnochan',
    kind: 'note',
    areaId: 'area_marketing',
    by: 'Tomas Eriksen',
    title: 'Android sign-ups before app version 4.2 have no channel',
    summary:
      'Android sign-ups before app version 4.2 on 12 August 2026 have no channel. Leave them out when you split New customers by Channel.',
    metrics: ['new_customers'],
    dimensions: ['channel'],
    values: [{ dimension: 'platform', value: 'android' }],
    start: '2025-01-01',
    end: '2026-08-13',
    version: 1,
    checked: '2026-09-03',
    source: 'https://wiki.example/data/changelog/2026-08-12',
    quote: 'Android app 4.2 sends the sign-up channel with every sign-up. Earlier versions do not.',
    notToConclude:
      'Android sign-ups before 12 August 2026 are real customers with no channel to split by.',
  },
  {
    id: 'itm_iossignin',
    kind: 'event',
    areaId: 'area_customer_value',
    by: 'Alex Moreau',
    title: 'The iOS app started asking for sign-in at checkout on 15 September 2026',
    summary:
      'The iOS app started asking customers to sign in before checkout on 15 September 2026. Guest orders on iOS ended that day, and every iOS order from then has an account.',
    metrics: ['new_customers'],
    values: [{ dimension: 'platform', value: 'ios' }],
    start: '2026-09-15',
    end: null,
    version: 1,
    checked: '2026-10-01',
    source: 'https://wiki.example/apps/ios-release-notes-2026-09-15',
    quote: 'iOS 8.12: guest checkout is removed. Customers sign in or create an account first.',
    notToConclude:
      "More New customers on iOS from 15 September 2026 aren't more people. Guests became accounts.",
  },
  {
    id: 'itm_repeatplatform',
    kind: 'guide',
    areaId: 'area_customer_value',
    by: 'Noor Haddad',
    title: 'Before you compare Repeat purchase rate by platform',
    summary:
      'Before you compare Repeat purchase rate on Web, iOS and Android, know that it follows the customer. Someone who ordered on Web in May and on iOS in June is a repeat customer.',
    metrics: ['repeat_purchase_rate'],
    values: [
      { dimension: 'platform', value: 'web' },
      { dimension: 'platform', value: 'ios' },
      { dimension: 'platform', value: 'android' },
    ],
    start: '2025-08-01',
    end: null,
    version: 1,
    checked: '2026-09-22',
    source: 'https://wiki.example/customers/repeat-purchase',
    quote: 'Repeat purchase rate is counted per customer across every platform they order on.',
    notToConclude:
      "A low rate for one platform isn't weaker loyalty. Customers move between platforms.",
  },
  {
    id: 'itm_androidus',
    kind: 'event',
    areaId: 'area_customer_value',
    by: 'Alex Moreau',
    title: 'The Android app opened in the United States on 2 September 2026',
    summary:
      'The Android app opened in the United States on 2 September 2026. Before that day, United States app customers came from the iOS app only.',
    metrics: ['active_customers'],
    values: [
      { dimension: 'platform', value: 'android' },
      { dimension: 'market', value: 'united_states' },
    ],
    start: '2026-09-02',
    end: null,
    version: 1,
    checked: '2026-09-24',
    source: 'https://wiki.example/apps/android-united-states-2026-09-02',
    quote: 'The Android app is available in the United States from 2 September 2026.',
    notToConclude: "A new Android line in the United States isn't a new market.",
  },
  // Campaign
  {
    id: 'itm_springnames',
    kind: 'note',
    areaId: 'area_marketing',
    by: 'Tomas Eriksen',
    title: "Spring campaigns reuse last year's names",
    summary:
      "Spring Sale campaigns come back each year with last year's name in the ad platforms. Group campaigns by launch date, not by name, when you read Marketing spend across years.",
    metrics: ['marketing_spend'],
    dimensions: ['campaign'],
    start: '2025-03-03',
    end: null,
    version: 2,
    created: '2025-03-10',
    checked: '2026-09-15',
    source: 'https://wiki.example/marketing/campaign-naming',
    quote:
      'Ad platforms keep one name for a recurring campaign. The launch date tells the years apart.',
    notToConclude: "Spend on a campaign name in two years isn't one campaign's spend.",
  },
  {
    id: 'itm_gearupearly',
    kind: 'event',
    areaId: 'area_marketing',
    by: 'Tomas Eriksen',
    title: 'Autumn Gear Up campaigns started a week early on 15 September 2025',
    summary:
      'Autumn Gear Up campaigns started a week early on 15 September 2025 and ended on 12 October 2025. Discount cost for those four weeks does not compare with other years.',
    metrics: ['discount_cost'],
    dimensions: ['campaign'],
    start: '2025-09-15',
    end: '2025-10-13',
    version: 1,
    checked: '2026-09-05',
    source: 'https://wiki.example/marketing/campaigns/autumn-gear-up-2025',
    quote: 'Autumn Gear Up 2025 went live on 15 September, a week before the usual start.',
    notToConclude: "Higher Discount cost in September 2025 isn't a deeper discount.",
  },
  {
    id: 'itm_festivalde',
    kind: 'event',
    areaId: 'area_paid_media',
    by: 'Priya Nair',
    title: 'Festival Season campaign in Germany started on 3 August 2026',
    summary:
      "Germany Festival Season 2026 Social started on 3 August 2026 and ended on 16 August 2026. Its Return on ad spend isn't final until 30 days after its last sign-up.",
    metrics: ['return_on_ad_spend'],
    values: [
      { dimension: 'market', value: 'germany' },
      { dimension: 'campaign', value: 'germany_festival_season_2026_social' },
    ],
    start: '2026-08-03',
    end: '2026-08-17',
    version: 1,
    checked: '2026-10-02',
    source: 'https://wiki.example/paid-media/festival-season-2026',
    quote: 'Germany Festival Season 2026 Social: live 3 to 16 August 2026.',
    notToConclude: "A low return in Germany in August 2026 isn't this campaign's result yet.",
  },
  {
    id: 'itm_welcomeback',
    kind: 'note',
    areaId: 'area_marketing',
    by: 'Tomas Eriksen',
    title: 'Welcome Back campaigns have no cost per acquisition',
    summary:
      'Welcome Back campaigns go to customers whose last order was over a year ago. Cost per acquisition does not apply to them: these customers have ordered before.',
    metrics: ['cost_per_acquisition'],
    dimensions: ['campaign'],
    start: '2026-02-16',
    end: null,
    version: 1,
    checked: '2026-09-10',
    source: 'https://wiki.example/marketing/attribution',
    quote: 'Welcome Back is sent to customers with no order in the last 12 months.',
    notToConclude: "Welcome Back orders aren't first-time buyers.",
  },
]

/** The pairs the owners marked as disagreeing, each once (FR-220). */
export const dimensionConflicts = dimensionItems.flatMap((item) =>
  item.disagreesWith && item.id < item.disagreesWith
    ? [[item.id, item.disagreesWith] as const]
    : [],
)

/** The pairs of an item and the item it replaces (FR-218). */
export const dimensionReplaces = dimensionItems.flatMap((item) =>
  item.replaces ? [[item.id, item.replaces] as const] : [],
)
