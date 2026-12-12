import { withWhen, type DomainId, type Fact, type Metric, type StoredFact } from '@/model/items'
import type { Invite, Person } from '@/model/people'
import { DEMO_CONTEXT, demoTool } from './integrations'
import { browserDemo } from '../browser-demo'
import { creditMarket, inCreditMarket } from './credit-market'
import seedItems from './seed-items.json' with { type: 'json' }
import { demoDrivers } from './drivers'

// Larchwood Outdoor, Footnote's demo world (docs/design/demo-world.md in the Footnote repository).
// Real countries; invented people, events and .example addresses. Fact text has no causal words
// and no percent sign, and follows the demo world's banned-word list.

/** The workspace's name, as an admin set it in General. Shown where a shared answer says where it is from. */
export const WORKSPACE_NAME = 'Larchwood Outdoor'

export const domains: Record<DomainId, { name: string; owners: string[]; covers: string }> = {
  sales: {
    name: 'Sales',
    owners: ['Jon Abara', 'Sofia Brandt'],
    covers: 'Orders, revenue and the basket: what customers buy and send back, and what we earn.',
  },
  marketing: {
    name: 'Marketing',
    owners: ['Tomas Eriksen'],
    covers:
      'Acquisition and discounts: spend, conversion, cost per acquisition and discount cost by campaign and channel.',
  },
  customer_value: {
    name: 'Customer value',
    owners: ['Noor Haddad', 'Alex Moreau'],
    covers:
      'Customers over their lifetime: new and active customers, first-time buyers, repeat purchases, churn and lifetime value.',
  },
  paid_media: {
    name: 'Paid media',
    owners: ['Priya Nair'],
    covers: 'Paid media buying: return on ad spend by campaign, channel and market.',
  },
  sandbox: {
    name: 'Sandbox',
    owners: ['Jon Abara'],
    covers: 'A place to try context before it goes anywhere.',
  },
}

export const domainIds = Object.keys(domains)

/* ---------- people ---------- */

export const people: Person[] = [
  {
    id: 'per_jon_abara',
    name: 'Jon Abara',
    role: 'Owner of Sales, admin',
    owns: ['sales', 'sandbox'],
    admin: true,
  },
  {
    id: 'per_tomas_eriksen',
    name: 'Tomas Eriksen',
    role: 'Owner of Marketing',
    owns: ['marketing'],
    admin: false,
  },
  {
    id: 'per_ines_duarte',
    name: 'Ines Duarte',
    role: 'Suggests context, owns no domain',
    owns: [],
    admin: false,
  },
  { id: 'per_ravi_kapoor', name: 'Ravi Kapoor', role: 'Admin', owns: [], admin: true },
  {
    id: 'per_maria_lindqvist',
    name: 'Maria Lindqvist',
    role: 'Suggests context, owns no domain',
    owns: [],
    admin: false,
  },
  {
    id: 'per_sofia_brandt',
    name: 'Sofia Brandt',
    role: 'Owner of Sales',
    owns: ['sales'],
    admin: false,
  },
  {
    id: 'per_noor_haddad',
    name: 'Noor Haddad',
    role: 'Owner of Customer value',
    owns: ['customer_value'],
    admin: false,
  },
  {
    id: 'per_alex_moreau',
    name: 'Alex Moreau',
    role: 'Owner of Customer value',
    owns: ['customer_value'],
    admin: false,
  },
  {
    id: 'per_priya_nair',
    name: 'Priya Nair',
    role: 'Owner of Paid media',
    owns: ['paid_media'],
    admin: false,
  },
  {
    id: 'per_lars_dahl',
    name: 'Lars Dahl',
    role: 'Suggests context, owns no domain',
    owns: [],
    admin: false,
  },
  {
    id: 'per_kofi_mensah',
    name: 'Kofi Mensah',
    role: 'Suggests context, owns no domain',
    owns: [],
    admin: false,
  },
  {
    id: 'per_ella_voss',
    name: 'Ella Voss',
    role: 'Suggests context, owns no domain',
    owns: [],
    admin: false,
  },
]

/** The open invites: an admin sent them, and nobody has signed in with them yet. */
export const invites: Invite[] = [
  {
    id: 'inv_aleksandra',
    email: 'aleksandra.konstantinopoulou-whitfield@larchwood.example',
    admin: false,
    willOwn: [],
    sentTo: [],
    sentBy: 'per_jon_abara',
    standing: 'open',
    voidBecause: null,
  },
  {
    id: 'inv_finance_lead',
    email: 'finance.lead@larchwood.example',
    admin: false,
    willOwn: [],
    sentTo: [],
    sentBy: 'per_jon_abara',
    standing: 'open',
    voidBecause: null,
  },
]

/**
 * The people the sign-in picker offers first, each showing a different Inbox: Sofia Brandt owns
 * Sales and is no admin, as an owner who splits a family is (FR-142).
 */
export const signInPeople = [
  'Jon Abara',
  'Tomas Eriksen',
  'Ines Duarte',
  'Ravi Kapoor',
  'Sofia Brandt',
]

export const person = (name: string) => people.find((p) => p.name === name) ?? people[0]

const stored: StoredFact[] = [
  {
    id: 'itm_norway_stop',
    title: 'Online sales to Norway stopped on 4 August 2026',
    summary:
      'A new customs rule stopped all online sales to Norway from 4 August 2026, so orders there fell to almost nothing.',
    body: 'There are no stores in Norway, so the [@ id="term:Webshop" label="Webshop"] was the only way to buy there.\n\n- Parcels already on their way still arrived.\n- Compare [@ id="metric:Orders" label="Orders"] in Norway with itself before or after the stop, never across it.\n\n> Paid campaigns there had stopped before this: [@ id="context:itm_za26xpzv" label="Regulator paused price promotions in Norway on 9 May 2026"].\n\nNot the same as the earlier change in Norway payments: [@ id="context:itm_kh4llvi9" label="Payment provider switched in Norway on 9 July 2025"].',
    domain: 'sales',
    kind: 'event',
    where: ['Orders', 'Norway'],
    valid: { from: '2026-08-04', ongoing: true },
    status: 'Live',
    checkedBy: 'Jon Abara',
    checkedOn: '3 Oct 2026',
    source: 'https://customs.example/norway/notices/2026-08-04',
    quote:
      'Parcels from webshops outside Norway are held at the border from 4 August 2026 until further notice.',
    dontConclude: 'Fewer orders in Norway after 4 August do not mean fewer customers.',
  },
  {
    id: 'itm_za26xpzv',
    title: 'Regulator paused price promotions in Norway on 9 May 2026',
    summary:
      "The Norway regulator paused all price promotions on 9 May 2026 while it writes new pricing rules. Our Norway campaigns were all price promotions, so we haven't run a paid campaign there since.",
    domain: 'marketing',
    kind: 'event',
    where: ['Return on ad spend', 'Norway'],
    valid: { from: '2026-05-09', ongoing: true },
    status: 'Live',
    checkedBy: 'Tomas Eriksen',
    checkedOn: '18 Sep 2026',
    source: 'https://regulator.example/norway/promotions/2026-05-09',
    quote:
      'With effect from 9 May 2026, no retailer may advertise price reductions in Norway until the new code takes effect.',
    dontConclude:
      "Missing return on ad spend in Norway since May 2026 doesn't mean our campaigns there failed.",
  },
  {
    id: 'itm_s90n5xps',
    title: 'Units sold excludes test accounts',
    summary:
      'Units sold in Norway leaves out the 312 accounts our teams use to test the webshop. From 29 May 2026 the test accounts of the new app are left out too.',
    domain: 'sales',
    kind: 'note',
    where: ['Units sold', 'Norway'],
    valid: {},
    status: 'Live',
    checkedBy: 'Jon Abara',
    checkedOn: '2 Jul 2026',
    source: 'https://wiki.example/data/definitions/units-sold',
    quote: 'Accounts with the internal flag are removed from all units sold figures.',
    dontConclude: "Norway units sold didn't fall on 29 May 2026. Test orders stopped counting.",
  },
  {
    id: 'itm_0tmqp7o1',
    title: 'Orders lags by one day in the source tool',
    summary:
      "Germany's payment files reach Cube the morning after, so yesterday's orders are always short. Leave out the last day when you compare Germany weeks.",
    domain: 'sales',
    kind: 'issue',
    where: ['Orders', 'Germany'],
    valid: { ongoing: true },
    status: 'Live',
    checkedBy: 'Sofia Brandt',
    checkedOn: '12 Sep 2026',
    source: 'https://wiki.example/data/freshness',
    quote: 'Germany payment files are loaded the following morning at 07:00.',
    dontConclude: "A low last day for Germany orders isn't a drop.",
    replaces: 'itm_lag_two_days',
  },
  {
    id: 'itm_ra39ow6c',
    title: 'Returns changed definition on 28 April 2026',
    summary:
      "From 28 April 2026, Norway returns count only refunds that reached the customer's bank. Cancelled refunds counted before, so earlier weeks read about 4 percent higher.",
    domain: 'sales',
    kind: 'note',
    where: ['Returns', 'Norway'],
    valid: { from: '2026-04-28' },
    // Past its check date in the mock's own world; the seeded demo moves it with the install day
    // (seed-items.json), so in the browser demo it is not due yet.
    status: browserDemo ? 'Live' : 'Needs a recheck',
    checkedBy: 'Jon Abara',
    checkedOn: '2 Jul 2026',
    source: 'https://wiki.example/data/changelog/2026-04-28',
    quote:
      'Returns are recognised when the bank confirms the refund. Cancelled refunds are excluded.',
    dontConclude:
      "The drop in Norway returns at the end of April 2026 isn't a change in what customers did.",
    ...(browserDemo
      ? { reviewDate: '2026-11-06' }
      : { outOfDate: 'Its check date passed on 2 Oct.', reviewDate: '2026-10-02' }),
  },
  {
    id: 'itm_2a1wp53q',
    title: 'What to rule out before explaining a jump in Orders',
    summary:
      'Before you explain a jump in France orders, check the file dates. The provider sends weekend files together on Monday, and most jumps are those late files, not customers.',
    domain: 'sales',
    kind: 'guide',
    where: ['Orders', 'France'],
    valid: {},
    status: 'Live',
    checkedBy: 'Sofia Brandt',
    checkedOn: '1 Oct 2026',
    source: 'https://wiki.example/payments/france-provider-files',
    quote: 'Files not sent over the weekend follow together on Monday morning.',
    dontConclude: "A Monday jump in France orders isn't real until you've checked the file dates.",
  },
  {
    id: 'itm_spe2w9kh',
    title: 'Payment provider switched in France on 12 May 2026',
    summary:
      "We moved France's card and bank payments to a new provider on 12 May 2026. For the first week some orders were booked twice, and finance took them out again on 19 May.",
    domain: 'sales',
    kind: 'event',
    where: ['Orders', 'France'],
    valid: { from: '2026-05-12', until: '2026-05-19' },
    status: 'Live',
    checkedBy: 'Jon Abara',
    checkedOn: '20 Aug 2026',
    source: 'https://wiki.example/payments/france-provider-change',
    quote:
      'Duplicate settlement records from 12 to 18 May will be reversed in the 19 May settlement file.',
    dontConclude:
      "Higher orders in France from 12 to 18 May 2026 don't mean customers ordered more.",
  },
  {
    id: 'itm_kcy22j54',
    title: 'What to rule out before explaining a jump in Gross margin',
    summary:
      'Before you explain a jump in gross margin in Spain, look at four weeks or more. Margin there swings with clearance sales, so one good weekend for us is no trend.',
    body: "1. Look at four weeks or more, never one weekend.\n2. Check for a few very large orders. One big order at full price can lift a week's margin.\n3. Compare with the average order value for the same weeks.",
    domain: 'sales',
    kind: 'guide',
    where: ['Gross margin', 'Spain'],
    valid: {},
    status: 'Needs a recheck',
    checkedBy: 'Sofia Brandt',
    checkedOn: '30 Sep 2026',
    source: 'https://wiki.example/merchandising/margin-by-market',
    quote:
      'Weekly gross margin in Spain has ranged from 38 to 55 percent over the last two seasons.',
    dontConclude: "A high margin in Spain for one week isn't better pricing.",
    outOfDate:
      'Cube changed the definition of Gross margin on 7 Oct, after this context item was checked.',
  },
  {
    id: 'itm_r6lyl1pc',
    title: 'Data for Orders before 19 January 2026 is not reliable',
    summary:
      'Sweden orders before 19 January 2026 come from the old payment report, which left out bank transfers. Use Sweden orders from 19 January 2026, and compare them only with later months.',
    domain: 'sales',
    kind: 'note',
    where: ['Orders', 'Sweden'],
    valid: { until: '2026-01-19' },
    status: 'Live',
    checkedBy: 'Sofia Brandt',
    checkedOn: '14 Sep 2026',
    source: 'https://wiki.example/data/changelog/2026-01-19',
    quote: 'Bank transfer payments are not included in this report.',
    dontConclude:
      "Sweden orders didn't jump in January 2026. The report started counting bank transfers.",
  },
  // The store credit conflict, in its market (credit-market.ts): Norway here, the United Kingdom in
  // the browser demo, which words it as the seeded demo does (db/seed/story.ts).
  {
    id: 'itm_gift_store_credit',
    title: `${creditMarket.name} orders count store credit`,
    domain: 'sales',
    kind: 'note',
    where: ['Orders', creditMarket.name],
    status: 'Live',
    checkedBy: 'Jon Abara',
    checkedOn: '5 Sep 2026',
    disagreesWith: 'itm_gift_card_only',
    ...(browserDemo
      ? {
          summary:
            'United Kingdom orders include orders paid with store credit and gift cards, on the day the customer pays.',
          valid: { from: '2026-01-01' },
          source: 'https://wiki.example/finance/united-kingdom-orders',
          quote: 'Store credit and gift card payments are booked as orders in the United Kingdom.',
          dontConclude:
            'Higher orders in the United Kingdom after a gift card sale are not new customers.',
        }
      : {
          summary: `Orders ${inCreditMarket} include orders paid with store credit and gift cards, in euros at the daily rate.`,
          valid: {},
          source: 'https://wiki.example/data/definitions/orders',
          quote: 'Store credit and gift card payments are included in order value.',
          dontConclude: `A rise in ${creditMarket.name} orders paid with store credit isn't new money.`,
        }),
  },
  {
    id: 'itm_gift_card_only',
    title: `${creditMarket.name} orders are card and cash payments only`,
    domain: 'sales',
    kind: 'note',
    where: ['Orders', creditMarket.name],
    status: 'Live',
    checkedBy: 'Sofia Brandt',
    checkedOn: '2 Oct 2026',
    disagreesWith: 'itm_gift_store_credit',
    ...(browserDemo
      ? {
          summary:
            'United Kingdom orders count only card and cash payments. Store credit and gift cards are left out.',
          valid: { from: '2026-01-01' },
          source: 'https://wiki.example/payments/united-kingdom-settlement',
          quote: 'United Kingdom settlement files carry card and cash payments only.',
          dontConclude:
            'Orders in the United Kingdom are not the whole value customers spent there.',
        }
      : {
          summary: `Orders ${inCreditMarket} count only card and cash payments. Store credit and gift cards are left out.`,
          valid: {},
          source: `https://wiki.example/finance/${creditMarket.slug}-payment-types`,
          quote: `${creditMarket.name} order value is taken from card and cash settlements.`,
          dontConclude: `Lower ${creditMarket.name} orders than the shop report isn't missing data.`,
        }),
  },
  // Two owners, two domains: Sales and Paid media read net revenue in Spain differently.
  {
    id: 'itm_spain_vat_in',
    title: 'Net revenue in Spain includes VAT',
    summary: 'Net revenue in Spain includes VAT.',
    domain: 'sales',
    kind: 'note',
    where: ['Net revenue', 'Spain'],
    valid: { from: '2026-01-01' },
    status: 'Live',
    checkedBy: 'Jon Abara',
    checkedOn: '12 Oct 2026',
    source: 'https://wiki.example/data/definitions/net-revenue',
    quote: 'Spain reports net revenue with VAT, as the shop shows it.',
    dontConclude: "Spain's net revenue isn't higher than other markets because of VAT alone.",
    disagreesWith: 'itm_spain_vat_out',
  },
  {
    id: 'itm_spain_vat_out',
    title: 'Net revenue in Spain excludes VAT',
    summary: 'Net revenue in Spain excludes VAT.',
    domain: 'paid_media',
    kind: 'note',
    where: ['Net revenue', 'Spain'],
    valid: { from: '2026-01-01' },
    status: 'Live',
    checkedBy: 'Priya Nair',
    checkedOn: '3 Oct 2026',
    source: 'https://wiki.example/paid-media/spain-revenue',
    quote: 'Return on ad spend in Spain is read from net revenue without VAT.',
    dontConclude: "A lower return on ad spend in Spain isn't a change in what campaigns did.",
  },
  // A near copy: the same event, two dates.
  {
    id: 'itm_france_switch_12',
    title: 'Payment provider switched in France on 12 May 2026',
    summary: 'Payment provider switched in France on 12 May 2026.',
    domain: 'sales',
    kind: 'event',
    where: ['Orders', 'France'],
    valid: { from: '2026-05-12' },
    status: 'Live',
    checkedBy: 'Sofia Brandt',
    checkedOn: '12 May 2026',
    source: 'https://wiki.example/payments/france-provider-change',
    quote: 'France payments move to the new provider on 12 May 2026.',
    dontConclude: "Fewer orders in France in May 2026 don't mean fewer customers.",
    disagreesWith: 'itm_france_switch_21',
  },
  {
    id: 'itm_france_switch_21',
    title: 'Payment provider switched in France on 21 May 2026',
    summary: 'Payment provider switched in France on 21 May 2026.',
    domain: 'sales',
    kind: 'event',
    where: ['Orders', 'France'],
    valid: { from: '2026-05-21' },
    status: 'Live',
    checkedBy: 'Sofia Brandt',
    checkedOn: '23 Oct 2026',
    source: 'https://wiki.example/payments/france-go-live',
    quote: 'The new provider took its first France payment on 21 May 2026.',
    dontConclude: "Fewer orders in France in May 2026 don't mean fewer customers.",
    by: 'Kofi Mensah',
  },
  {
    id: 'itm_eprlkrz2',
    origin: {
      tool: demoTool(DEMO_CONTEXT),
      connector: DEMO_CONTEXT,
      folder: 'Marketing / Campaigns',
      doc: 'Norway launch campaign notes',
      read: '20 Oct',
    },
    title: 'Norway launch campaign started on 24 March 2026',
    summary:
      'Marketing started the Norway spring campaign on 24 March 2026. Its ads stopped on 9 May 2026, when the regulator paused price promotions.',
    domain: 'marketing',
    kind: 'event',
    where: ['Return on ad spend', 'Norway'],
    valid: { from: '2026-03-24', until: '2026-05-09' },
    status: 'Live',
    checkedBy: 'Tomas Eriksen',
    checkedOn: '11 Sep 2026',
    source: 'https://wiki.example/marketing/campaigns/norway-spring-2026',
    quote: 'Norway spring campaign: live 24 March 2026. Budget committed until 19 November 2026.',
    dontConclude:
      "Return on ad spend in Norway after 9 May 2026 isn't the campaign's result. Its ads weren't running.",
    // A link to a definition another domain owns: Orders is Sales's metric.
    body: 'Orders from the campaign count under [@ id="metric:Orders" label="Orders"], the metric the Sales team owns.',
  },
  {
    id: 'itm_pfet8zj3',
    title: 'Regulator paused price promotions in Italy on 18 April 2026',
    summary:
      'The Italy regulator paused all price promotions and discount codes from 18 April to 30 May 2026 while it reviewed them. We gave no welcome discounts in Italy in those weeks.',
    domain: 'marketing',
    kind: 'event',
    where: ['Discount cost', 'Italy'],
    valid: { from: '2026-04-18', until: '2026-05-30' },
    status: 'Needs a recheck',
    checkedBy: 'Tomas Eriksen',
    checkedOn: '20 Jun 2026',
    source: 'https://regulator.example/italy/promotions/2026-04-18',
    quote:
      'Price promotions and discount codes in Italy are suspended from 18 April 2026 pending review.',
    dontConclude: "Lower discount cost in Italy in May 2026 isn't a saving we planned.",
    outOfDate: 'Its check date passed on 18 Sep.',
    reviewDate: '2026-09-18',
  },
  {
    id: 'itm_7ini5esz',
    title: 'New VAT rate applied in Norway from 3 August 2025',
    summary:
      'A new VAT rule applied in Norway from 3 August 2025 to 5 June 2026 and taxed discounts as part of the price. We cut welcome discounts in Norway in that time, and discount cost there is lower for those months.',
    domain: 'marketing',
    kind: 'event',
    where: ['Discount cost', 'Norway'],
    valid: { from: '2025-08-03', until: '2026-06-05' },
    status: 'Live',
    checkedBy: 'Tomas Eriksen',
    checkedOn: '1 Sep 2026',
    source: 'https://tax.example/norway/vat/2025-08-03',
    quote: 'From 3 August 2025, discounts given to customers are part of the taxable price.',
    dontConclude:
      "Lower conversion in Norway in those months isn't proven to come from the smaller discounts.",
  },
  {
    id: 'itm_m84x8rur',
    title: 'Payment provider switched in Spain on 21 October 2025',
    summary:
      "Spain payments moved to a new provider on 21 October 2025. It records a first order on the day it's approved, not the day it's made, so first-time buyers land a day later than before.",
    domain: 'customer_value',
    kind: 'event',
    where: ['First-time buyers', 'Spain'],
    valid: { from: '2025-10-21' },
    status: 'Live',
    checkedBy: 'Noor Haddad',
    checkedOn: '15 Sep 2026',
    source: 'https://wiki.example/payments/spain-provider-change',
    quote: 'Orders are reported on the day of approval.',
    dontConclude:
      "Fewer first-time buyers in Spain on 21 October 2025 isn't fewer new customers. They moved to the next day.",
  },
  {
    id: 'itm_p9lchmy0',
    title: 'New customers lags by one day in the source tool',
    summary:
      "New customers in Spain reach Cube the morning after they sign up. Yesterday's count is short until about 10:00, so leave out the last day when you compare weeks.",
    domain: 'customer_value',
    kind: 'issue',
    where: ['New customers', 'Spain'],
    valid: { ongoing: true },
    status: 'Live',
    checkedBy: 'Alex Moreau',
    checkedOn: '8 Oct 2026',
    source: 'https://wiki.example/data/freshness',
    quote: 'Spain sign-ups are loaded in the nightly batch and complete by 10:00 the next day.',
    dontConclude: "A low count for yesterday isn't a drop in sign-ups.",
  },
  {
    id: 'itm_roas_campaign',
    title: 'How to read return on ad spend for one campaign',
    summary:
      'Return on ad spend for one campaign counts orders for 30 days after sign-up. Read a campaign only once its 30 days have passed.',
    domain: 'paid_media',
    kind: 'guide',
    where: ['Return on ad spend'],
    valid: {},
    status: 'Live',
    checkedBy: 'Priya Nair',
    checkedOn: '29 Sep 2026',
    source: 'https://wiki.example/marketing/attribution',
    quote: 'Orders count towards a campaign for 30 days after sign-up.',
    dontConclude: "A low return in a campaign's first weeks isn't its final result.",
  },
  {
    id: 'itm_kh4llvi9',
    title: 'Payment provider switched in Norway on 9 July 2025',
    summary:
      'We moved Norway payments to a new provider on 9 July 2025, and customers had to add their cards again. Support contacts about payments stayed high until 15 December 2025.',
    domain: 'sales',
    kind: 'event',
    where: ['Support contacts', 'Norway'],
    valid: { from: '2025-07-09', until: '2025-12-15' },
    status: 'Archived',
    checkedBy: 'Jon Abara',
    checkedOn: '12 Jan 2026',
    source: 'https://wiki.example/payments/norway-provider-change',
    quote:
      'Customers in Norway will be asked to register their payment card again at their next order.',
    dontConclude:
      "More support contacts in Norway in autumn 2025 don't mean customers were unhappy with our gear.",
  },
  // Replaced by "Orders lags by one day in the source tool" when the loading moved to the morning.
  {
    id: 'itm_lag_two_days',
    title: 'Orders lag by two days in the source tool',
    summary:
      "Germany's payment files reach Cube two days late, so the last two days of orders are always short.",
    domain: 'sales',
    kind: 'issue',
    where: ['Orders', 'Germany'],
    valid: { ongoing: true },
    status: 'Archived',
    checkedBy: 'Sofia Brandt',
    checkedOn: '3 Mar 2026',
    source: 'https://wiki.example/data/freshness',
    // Copied from a wiki page written in Markdown: the app draws its marks.
    quote:
      '**Germany payment files** are loaded two days after the orders. The `payments_daily_by_market_and_provider` export waits for _both_ banks, see the [freshness notes](https://wiki.example/data/freshness).',
    dontConclude: "Low last two days for Germany orders aren't a drop.",
  },
  // Context about the other dimensions, so the demo does not teach that context is only about
  // where: Product, Channel, Platform and Campaign, a few of them with a market beside them. The
  // same items are in the service's demo library (db/seed/fixtures/dimension-items.ts); a test
  // holds the two alike. Dates stay before the library's own "today", 7 October 2026.
  // Product: the Footwear window is 60 days and Sales's old note for every product is archived.
  // Customer value's own Footwear note says 30, and the two owners marked that they disagree.
  {
    id: 'itm_returnswindow',
    title: 'Return window is 60 days for Footwear and 30 days for Climbing',
    summary:
      'Customers can send Footwear back for 60 days after it arrives, and Climbing gear for 30 days. A first-time buyer of Footwear is final after 60 days.',
    domain: 'sales',
    kind: 'note',
    where: ['First-time buyers', 'Footwear', 'Climbing'],
    valid: { from: '2026-02-02' },
    status: 'Live',
    checkedBy: 'Sofia Brandt',
    checkedOn: '2 Oct 2026',
    source: 'https://wiki.example/returns/window-by-product',
    quote:
      'From 2 February 2026 Footwear may be returned within 60 days. All other products keep 30 days.',
    dontConclude:
      "Footwear returns that come in after 30 days aren't late. They are inside the window.",
    replaces: 'itm_returnsall30',
    disagreesWith: 'itm_footwearfirst',
  },
  {
    id: 'itm_returnsall30',
    title: 'Return window is 30 days for every product',
    summary:
      'Customers can send any product back for 30 days after it arrives. A first-time buyer is final after 30 days.',
    domain: 'sales',
    kind: 'note',
    where: ['First-time buyers'],
    valid: { until: '2026-02-01' },
    status: 'Archived',
    checkedBy: 'Sofia Brandt',
    checkedOn: '9 Mar 2025',
    source: 'https://wiki.example/returns/window',
    quote: 'Returns are accepted for 30 days after the order arrives, for every product group.',
    dontConclude: "Footwear returns after 30 days weren't late from February 2026.",
  },
  {
    id: 'itm_footwearfirst',
    title: 'Footwear first-time buyers are final after 30 days',
    summary:
      'A Footwear first-time buyer is final 30 days after the order arrives, once the returns window has closed. Read Footwear First-time buyers only for weeks older than 30 days.',
    domain: 'customer_value',
    kind: 'note',
    where: ['First-time buyers', 'Footwear'],
    valid: { from: '2025-09-15' },
    status: 'Live',
    checkedBy: 'Alex Moreau',
    checkedOn: '14 Sep 2026',
    source: 'https://wiki.example/customers/first-time-buyers-final',
    quote: 'A first order counts as final when its returns window has closed: 30 days.',
    dontConclude:
      "A Footwear first-time buyer isn't lost when the order comes back inside 30 days.",
    disagreesWith: 'itm_returnswindow',
  },
  {
    id: 'itm_climbingsplit',
    title: 'Climbing gear started its own product group on 1 June 2026',
    summary:
      'Ropes, harnesses and carabiners moved from Camping to Climbing on 1 June 2026. Average order value in Camping before that day includes them, and in Climbing does not.',
    domain: 'sales',
    kind: 'event',
    where: ['Average order value', 'Camping', 'Climbing'],
    valid: { from: '2026-06-01' },
    status: 'Live',
    checkedBy: 'Jon Abara',
    checkedOn: '18 Sep 2026',
    source: 'https://wiki.example/merchandising/product-groups-2026-06-01',
    quote: 'From 1 June 2026, ropes, harnesses and carabiners belong to the Climbing group.',
    dontConclude:
      "A change in Camping Average order value in June 2026 isn't a change in what campers spend.",
  },
  {
    id: 'itm_giftsetunits',
    title: 'Clothing gift sets count as one unit per order',
    summary:
      'A Clothing gift set counts as one unit in Units per order, whatever pieces it holds. Its pieces are not counted on their own.',
    domain: 'sales',
    kind: 'note',
    where: ['Units per order', 'Clothing'],
    valid: { from: '2025-09-01' },
    status: 'Live',
    checkedBy: 'Sofia Brandt',
    checkedOn: '11 Aug 2026',
    source: 'https://wiki.example/data/definitions/units-per-order',
    quote: 'A set is sold under one product number, so the set is one unit in the basket.',
    dontConclude: "Fewer Clothing units per order in December isn't fewer pieces bought.",
  },
  {
    id: 'itm_marketcamping',
    title: 'Camping on Marketplace is priced by the marketplace',
    summary:
      'Camping gear sold through Marketplace is priced by the marketplace. Average order value for it is the marketplace price, not ours.',
    domain: 'sales',
    kind: 'note',
    where: ['Average order value', 'Camping', 'Marketplace'],
    valid: { from: '2025-05-12' },
    status: 'Live',
    checkedBy: 'Jon Abara',
    checkedOn: '25 Sep 2026',
    source: 'https://wiki.example/payments/marketplace-pricing',
    quote:
      'Marketplace listings are priced by the marketplace and we receive the order at that price.',
    dontConclude: "A low Average order value for Camping on Marketplace isn't a discount we gave.",
  },
  // Channel. None of these is about Orders or Net revenue: an item with a channel beside a metric
  // is part of the answer to every question about that metric, and the demo's Not found cards
  // (Orders in Spain, Orders in Germany) would read Partial.
  {
    id: 'itm_emailwindow',
    title: 'Email first-time buyers count after a 7-day click window',
    summary:
      'A first-time buyer counts for Email when they clicked a link in one of our emails in the 7 days before their first order. An older click counts for Organic.',
    domain: 'marketing',
    kind: 'note',
    where: ['First-time buyers', 'Email', 'Organic'],
    valid: { from: '2026-01-12' },
    status: 'Live',
    checkedBy: 'Tomas Eriksen',
    checkedOn: '1 Oct 2026',
    source: 'https://wiki.example/marketing/email-attribution',
    quote:
      'Email gets credit for a first order placed up to 7 days after a click on one of its links.',
    dontConclude: "Email first-time buyers aren't everyone who opened an email.",
  },
  {
    id: 'itm_marketfirstde',
    title: 'Marketplace orders are left out of first-time buyers in Germany',
    summary:
      'First-time buyers in Germany leaves out customers who bought through a marketplace. The marketplace keeps their details, so we cannot tell a new customer from a returning one.',
    domain: 'customer_value',
    kind: 'note',
    where: ['First-time buyers', 'Marketplace', 'Germany'],
    valid: { from: '2025-11-03' },
    status: 'Live',
    checkedBy: 'Noor Haddad',
    checkedOn: '8 Sep 2026',
    source: 'https://wiki.example/data/definitions/first-time-buyers',
    quote:
      'Marketplace orders carry no customer account, so they are not matched to a first order.',
    dontConclude: "Germany's first-time buyers aren't every new person who bought from us.",
  },
  {
    id: 'itm_brandbidstop',
    title: 'Paid search stopped bidding on brand terms on 14 September 2026',
    summary:
      'Paid search stopped bidding on our own brand name on 14 September 2026. Brand searches come in as Organic from that day, and Paid search spend is lower.',
    domain: 'paid_media',
    kind: 'event',
    where: ['Return on ad spend', 'Paid search', 'Organic'],
    valid: { from: '2026-09-14', ongoing: true },
    status: 'Live',
    checkedBy: 'Priya Nair',
    checkedOn: '28 Sep 2026',
    source: 'https://wiki.example/paid-media/brand-terms-2026-09-14',
    quote: 'Brand keywords were paused in every search account on 14 September 2026.',
    dontConclude: "More Organic orders after 14 September 2026 don't mean more people found us.",
  },
  {
    id: 'itm_searchvsemail',
    title: 'Comparing Paid search spend with Email spend',
    summary:
      'Comparing Paid search with Email by day gives the wrong picture. Paid search spend is booked the day after the click, and Email spend on the day it is sent.',
    body: '1. Move Paid search back by one day before you compare.\n2. Compare weeks, not single days.\n3. Leave out the week a sale starts.',
    domain: 'marketing',
    kind: 'guide',
    where: ['Marketing spend', 'Paid search', 'Email'],
    valid: {},
    status: 'Live',
    checkedBy: 'Tomas Eriksen',
    checkedOn: '30 Sep 2026',
    source: 'https://wiki.example/marketing/spend-calendar',
    quote:
      'Paid search costs are booked the day after the click. Email costs are booked on send day.',
    dontConclude:
      "A day with high Paid search spend and low Email spend isn't a move between channels.",
  },
  // Platform: two of them name a market too.
  {
    id: 'itm_androidnochan',
    title: 'Android sign-ups before app version 4.2 have no channel',
    summary:
      'Android sign-ups before app version 4.2 on 12 August 2026 have no channel. Leave them out when you split New customers by Channel.',
    domain: 'marketing',
    kind: 'note',
    where: ['New customers', 'Android', 'Channel'],
    valid: { until: '2026-08-12' },
    status: 'Live',
    checkedBy: 'Tomas Eriksen',
    checkedOn: '3 Sep 2026',
    source: 'https://wiki.example/data/changelog/2026-08-12',
    quote: 'Android app 4.2 sends the sign-up channel with every sign-up. Earlier versions do not.',
    dontConclude:
      'Android sign-ups before 12 August 2026 are real customers with no channel to split by.',
  },
  {
    id: 'itm_iossignin',
    title: 'The iOS app started asking for sign-in at checkout on 15 September 2026',
    summary:
      'The iOS app started asking customers to sign in before checkout on 15 September 2026. Guest orders on iOS ended that day, and every iOS order from then has an account.',
    domain: 'customer_value',
    kind: 'event',
    where: ['New customers', 'iOS'],
    valid: { from: '2026-09-15', ongoing: true },
    status: 'Live',
    checkedBy: 'Alex Moreau',
    checkedOn: '1 Oct 2026',
    source: 'https://wiki.example/apps/ios-release-notes-2026-09-15',
    quote: 'iOS 8.12: guest checkout is removed. Customers sign in or create an account first.',
    dontConclude:
      "More New customers on iOS from 15 September 2026 aren't more people. Guests became accounts.",
  },
  {
    id: 'itm_repeatplatform',
    title: 'Before you compare Repeat purchase rate by platform',
    summary:
      'Before you compare Repeat purchase rate on Web, iOS and Android, know that it follows the customer. Someone who ordered on Web in May and on iOS in June is a repeat customer.',
    domain: 'customer_value',
    kind: 'guide',
    where: ['Repeat purchase rate', 'Web', 'iOS', 'Android'],
    valid: { from: '2025-08-01' },
    status: 'Live',
    checkedBy: 'Noor Haddad',
    checkedOn: '22 Sep 2026',
    source: 'https://wiki.example/customers/repeat-purchase',
    quote: 'Repeat purchase rate is counted per customer across every platform they order on.',
    dontConclude:
      "A low rate for one platform isn't weaker loyalty. Customers move between platforms.",
  },
  {
    id: 'itm_androidus',
    title: 'The Android app opened in the United States on 2 September 2026',
    summary:
      'The Android app opened in the United States on 2 September 2026. Before that day, United States app customers came from the iOS app only.',
    domain: 'customer_value',
    kind: 'event',
    where: ['Active customers', 'Android', 'United States'],
    valid: { from: '2026-09-02' },
    status: 'Live',
    checkedBy: 'Alex Moreau',
    checkedOn: '24 Sep 2026',
    source: 'https://wiki.example/apps/android-united-states-2026-09-02',
    quote: 'The Android app is available in the United States from 2 September 2026.',
    dontConclude: "A new Android line in the United States isn't a new market.",
  },
  // Campaign: three about the dimension, one about a single campaign.
  {
    id: 'itm_springnames',
    title: "Spring campaigns reuse last year's names",
    summary:
      "Spring Sale campaigns come back each year with last year's name in the ad platforms. Group campaigns by launch date, not by name, when you read Marketing spend across years.",
    domain: 'marketing',
    kind: 'note',
    where: ['Marketing spend', 'Campaign'],
    valid: { from: '2025-03-03' },
    status: 'Live',
    checkedBy: 'Tomas Eriksen',
    checkedOn: '15 Sep 2026',
    source: 'https://wiki.example/marketing/campaign-naming',
    quote:
      'Ad platforms keep one name for a recurring campaign. The launch date tells the years apart.',
    dontConclude: "Spend on a campaign name in two years isn't one campaign's spend.",
  },
  {
    id: 'itm_gearupearly',
    title: 'Autumn Gear Up campaigns started a week early on 15 September 2025',
    summary:
      'Autumn Gear Up campaigns started a week early on 15 September 2025 and ended on 12 October 2025. Discount cost for those four weeks does not compare with other years.',
    domain: 'marketing',
    kind: 'event',
    where: ['Discount cost', 'Campaign'],
    valid: { from: '2025-09-15', until: '2025-10-12' },
    status: 'Live',
    checkedBy: 'Tomas Eriksen',
    checkedOn: '5 Sep 2026',
    source: 'https://wiki.example/marketing/campaigns/autumn-gear-up-2025',
    quote: 'Autumn Gear Up 2025 went live on 15 September, a week before the usual start.',
    dontConclude: "Higher Discount cost in September 2025 isn't a deeper discount.",
  },
  {
    id: 'itm_festivalde',
    title: 'Festival Season campaign in Germany started on 3 August 2026',
    summary:
      "Germany Festival Season 2026 Social started on 3 August 2026 and ended on 16 August 2026. Its Return on ad spend isn't final until 30 days after its last sign-up.",
    domain: 'paid_media',
    kind: 'event',
    where: ['Return on ad spend', 'Germany', 'Germany Festival Season 2026 Social'],
    valid: { from: '2026-08-03', until: '2026-08-16' },
    status: 'Live',
    checkedBy: 'Priya Nair',
    checkedOn: '2 Oct 2026',
    source: 'https://wiki.example/paid-media/festival-season-2026',
    quote: 'Germany Festival Season 2026 Social: live 3 to 16 August 2026.',
    dontConclude: "A low return in Germany in August 2026 isn't this campaign's result yet.",
  },
  {
    id: 'itm_welcomeback',
    title: 'Welcome Back campaigns have no cost per acquisition',
    summary:
      'Welcome Back campaigns go to customers whose last order was over a year ago. Cost per acquisition does not apply to them: these customers have ordered before.',
    domain: 'marketing',
    kind: 'note',
    where: ['Cost per acquisition', 'Campaign'],
    valid: { from: '2026-02-16' },
    status: 'Live',
    checkedBy: 'Tomas Eriksen',
    checkedOn: '10 Sep 2026',
    source: 'https://wiki.example/marketing/attribution',
    quote: 'Welcome Back is sent to customers with no order in the last 12 months.',
    dontConclude: "Welcome Back orders aren't first-time buyers.",
  },
  // Drafts: started, never published. Only each writer sees theirs, and agents don't get them;
  // they can be finished or deleted.
  {
    id: 'itm_draft_spain_returns',
    title: 'Store returns in Spain count on the day they are booked',
    summary:
      'A return made in a store in Spain counts on the day the store books it, not the day the customer brings it back.',
    domain: 'sales',
    kind: 'note',
    where: ['Returns', 'Spain'],
    valid: { ongoing: true },
    status: 'Draft',
    by: 'Jon Abara',
    checkedBy: '',
    checkedOn: '',
    source: '',
    quote: '',
    dontConclude: '',
  },
  {
    id: 'itm_draft_black_friday',
    title: 'Black Friday 2026 orders are split over two weeks',
    summary:
      'Black Friday is 27 November 2026. Its weekend orders are counted in week 48 and week 49 of the weekly reports.',
    domain: 'sales',
    kind: 'event',
    where: ['Orders'],
    valid: { from: '2026-11-27', until: '2026-11-30' },
    status: 'Draft',
    by: 'Jon Abara',
    checkedBy: '',
    checkedOn: '',
    source: 'https://wiki.example/data/reporting-weeks',
    quote: 'Weekly reports run Monday to Sunday, so a weekend that spans two weeks is split.',
    dontConclude: '',
  },
  {
    id: 'itm_draft_spring_spend',
    title: 'Spring campaign spend was booked in week 12',
    summary: 'Spend on the spring campaign was booked in week 12 instead of week 10.',
    domain: 'marketing',
    kind: 'event',
    where: ['Marketing spend'],
    valid: { from: '2026-03-16', until: '2026-03-22' },
    status: 'Draft',
    by: 'Ines Duarte',
    checkedBy: '',
    checkedOn: '',
    source: 'https://wiki.example/marketing/spend-calendar',
    quote: 'The spring campaign invoices were booked in week 12.',
    dontConclude: '',
  },
]

/**
 * The world's context items. The browser demo's also hold the seeded demo's own items that its
 * example questions name on a new install (seed-items.json): those that apply, and those their Not
 * told rows list, so the answers recorded on the seeded demo (loop-answers-examples.json) open
 * every item they name. They are the seed's (db/seed/fixtures/items.ts), word for word and by its
 * ids, each check date moved to the demo's today as an install moves it to its own (`checkDateOn`),
 * so one past it needs a recheck as on the install; tests/web/mock/browser-demo.test.ts holds them
 * to the seed. And the drivers the seeded demo publishes (drivers.ts, all but the draft).
 */
export const facts: Fact[] = [
  ...[...stored, ...(browserDemo ? (seedItems as StoredFact[]) : [])].map(withWhen),
  ...(browserDemo ? demoDrivers().filter((f) => f.status !== 'Draft') : []),
]

export const factById = (id: string) => facts.find((f) => f.id === id)

/* ---------- metrics (read from Cube) ---------- */

export const metrics: Metric[] = [
  {
    name: 'Orders',
    group: 'Payments',
    domain: 'sales',
    facts: 14,
    definition:
      'The value of orders customers completed and paid for, in euros at the daily rate. Cancelled orders and failed payments are left out.',
  },
  {
    name: 'Returns',
    group: 'Payments',
    domain: 'sales',
    facts: 3,
    definition:
      'The value of products customers sent back, in euros at the daily rate, on the day the payment provider confirmed the refund.',
  },
  {
    name: 'Net revenue',
    otherNames: ['Net sales'],
    group: 'Revenue',
    domain: 'sales',
    facts: 9,
    definition:
      'Gross sales after returns, discounts, VAT and payment fees, in euros. The figure finance reports each month.',
  },
  {
    name: 'Gross sales',
    otherNames: ['Sales'],
    group: 'Revenue',
    domain: 'sales',
    facts: 4,
    definition:
      'The value of every order at full price, in euros, before returns, discounts and VAT.',
  },
  {
    name: 'Units sold',
    group: 'Revenue',
    domain: 'sales',
    facts: 5,
    definition: 'The number of units customers bought, including units paid with store credit.',
  },
  {
    name: 'Active customers',
    group: 'Customers',
    domain: 'customer_value',
    facts: 3,
    definition: 'Customers who placed at least one paid order in the period.',
  },
  {
    name: 'New customers',
    group: 'Customers',
    domain: 'customer_value',
    facts: 4,
    definition:
      'Customers who created an account in the period and confirmed it. Test and staff accounts are left out.',
  },
  {
    name: 'First-time buyers',
    group: 'Customers',
    domain: 'customer_value',
    facts: 2,
    definition: 'Customers whose first paid order fell in the period, whenever they signed up.',
  },
  {
    name: 'Repeat purchase rate',
    group: 'Customers',
    domain: 'customer_value',
    facts: 2,
    note: 'changed',
    definition:
      'The share of customers active in the previous month who are active again this month.',
  },
  {
    name: 'Churn rate',
    group: 'Customers',
    domain: 'customer_value',
    facts: 0,
    note: 'none',
    definition:
      'The share of customers active in the previous month who placed no order this month.',
  },
  {
    name: 'Discount cost',
    otherNames: ['Discounts'],
    group: 'Marketing',
    domain: 'marketing',
    facts: 3,
    definition:
      'The value of the discounts and gift vouchers customers used, in euros, on the day they used them.',
  },
  {
    name: 'Marketing spend',
    group: 'Marketing',
    domain: 'marketing',
    facts: 2,
    definition:
      'Money paid to media, partners and agencies, in euros, on the day the cost was booked.',
  },
  {
    name: 'Cost per acquisition',
    otherNames: ['CPA'],
    group: 'Marketing',
    domain: 'marketing',
    facts: 1,
    // Written in Markdown in Cube, as source descriptions often are: the app draws its marks.
    definition:
      '**Marketing spend** divided by first-time buyers in the same period, in euros (`marketing_spend_eur / first_time_buyers`). Computed from totals, _never_ as an average of daily CPA. See the [attribution notes](https://wiki.example/marketing/attribution).',
  },
  {
    name: 'Return on ad spend',
    otherNames: ['ROAS'],
    group: 'Marketing',
    domain: 'paid_media',
    facts: 4,
    definition:
      'Net revenue attributed to paid media divided by paid media spend. Attribution is the last click within 30 days.',
  },
  {
    name: 'Conversion rate',
    group: 'Marketing',
    domain: 'marketing',
    facts: 1,
    definition: 'The share of new accounts that place a first paid order within 30 days.',
  },
  {
    name: 'Average order value',
    group: 'Basket',
    domain: 'sales',
    facts: 2,
    definition:
      'The mean value of a paid order, in euros, after discounts. Gift-card purchases are left out.',
  },
  {
    name: 'Units per order',
    group: 'Basket',
    domain: 'sales',
    facts: 1,
    definition:
      'The mean number of units in a paid order. A product bought in two sizes counts twice.',
  },
  {
    name: 'Gross margin',
    otherNames: ['Margin rate'],
    group: 'Basket',
    domain: 'sales',
    facts: 2,
    note: 'changed',
    definition:
      'Net revenue minus what the goods cost us, as a share of net revenue, for orders shipped.',
  },
  {
    name: 'Online share',
    group: 'Basket',
    domain: 'sales',
    facts: 2,
    definition:
      'The share of net revenue from orders placed in the webshop or the apps, not in a store.',
  },
  {
    name: 'Customer lifetime value',
    group: 'Customers',
    domain: 'customer_value',
    facts: 0,
    note: 'none',
    definition: 'The net revenue a customer is expected to bring over two years, in euros.',
  },
  {
    name: 'Support contacts',
    group: 'Operations',
    domain: 'sales',
    facts: 1,
    definition: 'Chats, emails and calls to customer service that someone on our team answered.',
  },
  {
    name: 'On-time shipping rate',
    group: 'Operations',
    facts: 0,
    note: 'none',
    definition: 'No description in Cube.',
  },
]

/** The dimensions in Cube, the other half of the data glossary. */
export const dimensions: { name: string; values: string; definition: string }[] = [
  {
    name: 'Market',
    values: '12 markets, each a real country',
    definition: 'The country or region the order ships to.',
  },
  {
    name: 'Product',
    values: 'Footwear, Clothing, Camping, Climbing',
    definition: 'The product group the sale belongs to.',
  },
  {
    name: 'Channel',
    values: 'Marketplace, Paid search, Email, Organic',
    definition: 'How the customer first came to us, from the attribution at sign-up.',
  },
  {
    name: 'Platform',
    values: 'Web, iOS, Android',
    definition: 'Where the order was placed: the website, the iOS app or the Android app.',
  },
  {
    name: 'Campaign',
    values: '2,400 campaigns',
    definition: 'The marketing campaign the customer was acquired through.',
  },
]

export const markets = [
  'Norway',
  'Spain',
  'Poland',
  'France',
  'Germany',
  'United Kingdom',
  'Netherlands',
  'Italy',
  'Canada',
  'United States',
  'Sweden',
  'Mexico',
]
