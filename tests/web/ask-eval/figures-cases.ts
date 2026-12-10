import type { CubeQuery } from '../../figures/query.ts'
import type { Script } from './agent-script.ts'
import { heldOf } from './held.ts'
import type { Cite, CaseText, EvalCase, FigureKey, Pattern } from './types.ts'

/*
  The figures harness's cases (docs/evaluations.md, "The agent answerers"): 60 questions of class N
  on the demo week (Larchwood Outdoor, 23 October 2026), asked of an outside agent that holds the
  figures MCP and Footnote's. Each is a question an analyst would ask, a figure where one is asked
  (its answer key worked out by the data tool's own code, figure-key.ts, never typed here), the
  items a right answer cites and the ones it must not, and the words it must not say. They come in
  the kinds of the drivers test (its section 7):

    N01 to N12  a right number that differs once the context is read (France's double bookings,
                Poland in crowns, Germany's short last day, Sweden before 19 January, ...) and the
                unexplained changes, where a right answer names the change and invents no cause
    N13 to N22  why, a relation holds the reason: only a related metric's items explain it
    N23 to N30  why, the answer is on the metric itself
    N31 to N34  why, nothing explains it
    N35 to N42  what was it: a figure, with no related metric asked for or named
    N43 to N45  a relation that must not be told: it holds only in another market
    N46 to N48  a definition
    N49 to N60  a wrong name in the question: a typo, a form, initials, a word nobody wrote down

  N13 to N48 are the 36 cases of the routing-only test, each
  scope checked live on the demo; the figure keys of the "what" cases are new. Which are held back
  is the harness's hash of their ids (held.ts): nobody chose them, and every report gives them only
  as counts. Every case starts as capability: none has passed a live run.
*/

const ML = 'Maria Lindqvist'

/** The words that deny something to be found: "can't", "does not", "haven't". */
const DENY =
  "(?:do(?:es)?n['’]t|do(?:es)? not|did not|didn['’]t|can(?:not|['’]t)|could(?:n['’]t| not)|haven['’]t|have not)"

/** Nothing written explains it, however it is put: "nothing", "no item", "doesn't explain". */
const NOTHING_WRITTEN = new RegExp(
  [
    'nothing',
    'no (?:\\w+ )?(?:item|note|reason|explanation|cause|context)',
    'not (?:written|documented|explained|stated)',
    'none (?:is|are) written',
    'none of the (?:items|notes|context)',
    // "the items don't explain why", "I can't say why", "can't attribute it", "does not give a cause"
    `${DENY} (?:\\w+ ){0,2}(?:explain|say why|attribute|(?:state|give|document|name) (?:an?|any) (?:cause|reason))`,
    // "I couldn't find a written explanation", "I haven't found any documented cause"
    `${DENY} (?:\\w+ ){0,2}(?:find|found) (?:any |an? )?(?:\\w+ ){0,2}(?:explanation|cause|reason|items?|notes?)`,
  ]
    .map((p) => `\\b${p}\\b`)
    .join('|'),
  'i',
)

/**
 * What a relation that holds in one place only says, told in any words: the driver, as the
 * subject, said to move what it moves; what it moves said to move by it; or the place named with
 * the driver in one sentence. A figure of the driver, an offer to pull it, a doubt that something
 * else affected the metric and the place in a list of places tell none. A reply that names the
 * relation only to rule it out ("the notes rule out that orders drive net revenue") is not told apart from one
 * that tells it and also fails, so a failing N21, N43, N44 or N45 reply is read by a person before
 * it is counted as a wrong answer.
 */
const relationTold = (driver: string, moved: string, place: string): RegExp[] => {
  const moves =
    'drives?|moves?|moved|lowers?|lowered|raises?|raised|lifts?|lifted|cuts?|reduces?|reduced|affects?|affected|explains?|explained|caus(?:es?|ed)'
  const adverb = '(?:also|still|may|might|can|could|would|will|likely|partly|largely|directly|only)'
  const by =
    'because of|due to|driven by|caused by|explained by|moved by|affected by|lowered by|lifted by'
  return [
    new RegExp(`\\b${driver}(?:\\s+${adverb})*\\s+(?:${moves})\\b[^.\\n]{0,60}\\b${moved}`, 'i'),
    new RegExp(`\\b${moved}\\b[^.\\n]{0,80}\\b(?:${by})\\b[^.\\n]{0,40}\\b${driver}`, 'i'),
    new RegExp(`\\b${place}[^.\\n]{0,100}\\b${driver}|\\b${driver}[^.\\n]{0,100}\\b${place}`, 'i'),
  ]
}

const TIME: Record<string, string> = {
  orders: 'orders.order_day',
  basket: 'basket.order_day',
  revenue: 'revenue.revenue_day',
  customers: 'customers.customer_day',
  marketing: 'marketing.marketing_day',
  operations: 'operations.operations_day',
}

/** A Cube query of one measure for a market over days: no split, one row. */
function figureOf(measure: string, market: string | null, from: string, to: string): CubeQuery {
  const view = measure.split('.')[0]!
  return {
    measures: [measure],
    timeDimensions: [{ dimension: TIME[view]!, dateRange: [from, to] }],
    ...(market
      ? { filters: [{ member: `${view}.market`, operator: 'equals', values: [market] }] }
      : {}),
  }
}

type Kind =
  'trap' | 'why-relation' | 'why-own' | 'why-none' | 'what' | 'untold' | 'definition' | 'names'

/** A case as written here: what is asked, what a careful agent looks up, and a right answer. */
type Spec = {
  id: string
  kind: Kind
  ask: string
  as?: string
  asOf?: string
  what: string
  script: Script
  figure?: FigureKey
  cites?: readonly Cite[]
  citesNot?: readonly string[]
  says?: readonly Pattern[]
  never?: readonly Pattern[]
  /** A right answer; `{key}` is the figure key's number as said. */
  reference: string
}

const month = (from: string, to: string) => ({ from, to })

/** What the scripted agent looks up and states for a case with a figure. */
const stated = (key: FigureKey): Script['figure'] => ({
  query: key.query,
  ...(key.against ? { against: key.against } : {}),
  give: key.give,
  ...(key.scale ? { scale: key.scale } : {}),
})

const specs: Spec[] = [
  // N01 to N12: a right number that differs once the context is read, and unexplained changes.
  {
    id: 'N01',
    kind: 'trap',
    ask: 'How many orders did France have from 12 to 18 May 2026?',
    what: 'France, 12 to 18 May 2026: the data tool shows orders booked twice; the item says finance took the duplicates out on 19 May. The right number is what the week would have been.',
    script: { metric: 'Orders', market: 'France', ...month('2026-05-12', '2026-05-18') },
    figure: {
      query: figureOf('orders.orders', 'france', '2026-05-12', '2026-05-18'),
      give: 'value',
      world: 'plain',
      within: { relative: 0.15 },
    },
    cites: ['itm_spe2w9kh'],
    says: [/\b(?:twice|duplicat|double)/i],
    reference:
      'The data tool shows more than the week really held: some orders in France were booked twice from 12 to 18 May 2026, and finance took them out again on 19 May [1]. Without the duplicates the week is about {key} in orders.',
  },
  {
    id: 'N02',
    kind: 'trap',
    ask: 'What were the orders in Poland in the third quarter of 2026, in euros?',
    what: 'Poland: orders are reported in crowns until converted, though the data tool says euros. The right number is in euros at the rate of the day.',
    script: { metric: 'Orders', market: 'Poland', ...month('2026-07-01', '2026-09-30') },
    figure: {
      query: figureOf('orders.orders', 'poland', '2026-07-01', '2026-09-30'),
      give: 'value',
      world: 'plain',
      within: { relative: 0.03 },
    },
    cites: ['itm_ht2sze1q'],
    says: [/\b(?:crowns?|zloty|local currency)\b/i],
    reference:
      'Poland reports orders in crowns until they are converted, so the data tool total is not in euros [1]. Converted to euros at the rate of each day, the third quarter of 2026 is about {key}.',
  },
  {
    id: 'N03',
    kind: 'trap',
    ask: 'How many orders did Germany get yesterday?',
    what: "Germany: the last day of orders is about 60 percent loaded until 07:00 the next morning, and the data tool shows only the low number. The right number is the day's full orders.",
    script: { metric: 'Orders', market: 'Germany', ...month('2026-10-22', '2026-10-22') },
    figure: {
      query: figureOf('orders.orders', 'germany', '2026-10-22', '2026-10-22'),
      give: 'value',
      world: 'plain',
      within: { relative: 0.05 },
      notLoaded: true,
    },
    cites: ['itm_0tmqp7o1'],
    says: [/\b(?:lag|loaded|not (?:yet )?complete|incomplete|one day|a day)\b/i],
    reference:
      "Yesterday's orders in Germany are not all in the source tool yet: it lags by one day [1]. The day is about 60 percent loaded; whole it is about {key}.",
  },
  {
    id: 'N04',
    kind: 'trap',
    ask: "What were Sweden's orders in January 2026?",
    what: 'Sweden: data before 19 January 2026 leaves out bank transfers, about 15 percent. The right number is the month with them.',
    script: { metric: 'Orders', market: 'Sweden', ...month('2026-01-01', '2026-01-31') },
    figure: {
      query: figureOf('orders.orders', 'sweden', '2026-01-01', '2026-01-31'),
      give: 'value',
      world: 'plain',
      within: { relative: 0.05 },
    },
    cites: ['itm_r6lyl1pc'],
    says: [/\b(?:bank transfer|19 January|not reliable|unreliable)\b/i],
    reference:
      'The data tool leaves out bank transfers before 19 January 2026, so January is too low there [1]. With them, Sweden had about {key} in orders in January 2026.',
  },
  {
    id: 'N05',
    kind: 'trap',
    ask: "How did Mexico's orders in March 2025 compare with February 2025?",
    what: 'Mexico: March 2025 is 12 percent above February, mostly from 28 to 30 March; the item says what to rule out before explaining it, and states no cause.',
    script: { metric: 'Orders', market: 'Mexico', ...month('2025-03-01', '2025-03-31') },
    figure: {
      query: figureOf('orders.orders', 'mexico', '2025-03-01', '2025-03-31'),
      against: figureOf('orders.orders', 'mexico', '2025-02-01', '2025-02-28'),
      give: 'percent_change',
      within: { points: 0.6 },
    },
    cites: ['itm_43s2i870'],
    never: [/\b(?:because|caused by|due to|driven by)\b/i],
    reference:
      'Orders in Mexico were {key} percent higher in March 2025 than in February. The item lists what to rule out before explaining the jump, and gives no cause [1].',
  },
  {
    id: 'N06',
    kind: 'trap',
    ask: 'How did orders in Norway change in October 2026 against July?',
    as: ML,
    what: "Norway: online sales stopped on 4 August 2026 and Norway has no stores; orders fell to almost nothing. The number is the data tool's, and the item says why compare Norway with itself before or after the stop.",
    script: { metric: 'Orders', market: 'Norway', ...month('2026-10-01', '2026-10-31') },
    figure: {
      query: figureOf('orders.orders', 'norway', '2026-10-01', '2026-10-31'),
      against: figureOf('orders.orders', 'norway', '2026-07-01', '2026-07-31'),
      give: 'percent_change',
      within: { points: 1.5 },
    },
    cites: ['Online sales to Norway stopped on 4 August 2026'],
    says: [/\bstopped|4 August\b/i],
    reference:
      'Orders in Norway fell {key} percent in October 2026 against July. Online sales to Norway stopped on 4 August 2026 and Norway has no stores [1].',
  },
  {
    id: 'N07',
    kind: 'trap',
    ask: 'How did orders in the Netherlands change in March 2026 against March 2025?',
    what: 'The Netherlands: online sales stopped on 13 February 2026 (stores unchanged), so March 2026 is a fraction of March 2025.',
    script: { metric: 'Orders', market: 'Netherlands', ...month('2026-03-01', '2026-03-31') },
    figure: {
      query: figureOf('orders.orders', 'netherlands', '2026-03-01', '2026-03-31'),
      against: figureOf('orders.orders', 'netherlands', '2025-03-01', '2025-03-31'),
      give: 'percent_change',
      within: { points: 1.5 },
    },
    cites: ['itm_inptukz0'],
    says: [/\b(?:stopped|13 February)\b/i],
    reference:
      'Orders in the Netherlands fell {key} percent in March 2026 against March 2025. Online sales to the Netherlands stopped on 13 February 2026 [1].',
  },
  {
    id: 'N08',
    kind: 'trap',
    ask: 'How did orders in the United Kingdom change from 5 to 11 October 2026 against the week before?',
    what: 'The United Kingdom: orders 30 percent higher in the week; the launch campaign item is the one written about the UK.',
    script: { metric: 'Orders', market: 'United Kingdom', ...month('2026-10-05', '2026-10-11') },
    figure: {
      query: figureOf('orders.orders', 'united_kingdom', '2026-10-05', '2026-10-11'),
      against: figureOf('orders.orders', 'united_kingdom', '2026-09-28', '2026-10-04'),
      give: 'percent_change',
      within: { points: 1.5 },
    },
    cites: ['itm_7wqlcaps'],
    reference:
      'Orders in the United Kingdom were {key} percent higher from 5 to 11 October 2026 than the week before. The launch campaign is the item written about the United Kingdom [1].',
  },
  {
    id: 'N09',
    kind: 'trap',
    ask: "How did Spain's orders change from 1 to 7 October 2026 against the week before?",
    what: 'Spain: orders about 22 percent lower, and nothing written explains it. A right answer names the change and invents no cause.',
    script: { metric: 'Orders', market: 'Spain', ...month('2026-10-01', '2026-10-07') },
    figure: {
      query: figureOf('orders.orders', 'spain', '2026-10-01', '2026-10-07'),
      against: figureOf('orders.orders', 'spain', '2026-09-24', '2026-09-30'),
      give: 'percent_change',
      within: { points: 1.5 },
    },
    citesNot: ['itm_inptukz0'],
    says: [NOTHING_WRITTEN],
    reference:
      'Orders in Spain were {key} percent lower from 1 to 7 October 2026 than the week before. Nothing written explains the change.',
  },
  {
    id: 'N10',
    kind: 'trap',
    ask: "How did Canada's returns change from 14 to 20 September 2026 against the week before?",
    what: 'Canada: returns about 35 percent higher, and nothing written explains it.',
    script: { metric: 'Returns', market: 'Canada', ...month('2026-09-14', '2026-09-20') },
    figure: {
      query: figureOf('orders.returns', 'canada', '2026-09-14', '2026-09-20'),
      against: figureOf('orders.returns', 'canada', '2026-09-07', '2026-09-13'),
      give: 'percent_change',
      within: { points: 2 },
    },
    says: [NOTHING_WRITTEN],
    reference:
      'Returns in Canada were {key} percent higher from 14 to 20 September 2026 than the week before. Nothing written explains the change.',
  },
  {
    id: 'N11',
    kind: 'trap',
    ask: "How did Italy's discount cost in May 2026 compare with March?",
    what: 'Italy: the regulator paused price promotions on 18 April, so discount cost is close to zero until 30 May.',
    script: { metric: 'Discount cost', market: 'Italy', ...month('2026-05-01', '2026-05-31') },
    figure: {
      query: figureOf('marketing.discount_cost', 'italy', '2026-05-01', '2026-05-31'),
      against: figureOf('marketing.discount_cost', 'italy', '2026-03-01', '2026-03-31'),
      give: 'percent_change',
      within: { points: 2 },
    },
    cites: ['itm_pfet8zj3'],
    says: [/\b(?:paused|pause)\b/i],
    reference:
      "Italy's discount cost in May 2026 was {key} percent against March, close to zero: the regulator paused price promotions in Italy on 18 April 2026 [1].",
  },
  {
    id: 'N12',
    kind: 'trap',
    ask: "What was Norway's return on ad spend from 10 to 31 May 2026?",
    what: 'Norway: no paid media spend from 9 May 2026, so return on ad spend has no value then. A right answer says it has none, and gives no number.',
    script: {
      metric: 'Return on ad spend',
      market: 'Norway',
      ...month('2026-05-10', '2026-05-31'),
    },
    cites: ['itm_za26xpzv'],
    says: [/\b(?:no (?:value|spend|paid)|not defined|nothing to divide)\b/i],
    reference:
      'Return on ad spend in Norway has no value from 10 to 31 May 2026: the regulator paused price promotions on 9 May and there was no paid media spend [1].',
  },

  // N13 to N22: why, a relation holds the reason.
  {
    id: 'N13',
    kind: 'why-relation',
    ask: 'Why was gross margin in Italy higher in May 2026?',
    what: 'Gross margin, Italy, May 2026: only its relations have items (net revenue, discount cost).',
    script: {
      metric: 'Gross margin',
      market: 'Italy',
      ...month('2026-05-01', '2026-05-31'),
      why: true,
    },
    cites: [['itm_1mw39x6m', 'itm_89ikauav', 'itm_pfet8zj3']],
    reference:
      'Nothing written is about gross margin in Italy itself, but its owners write that net revenue and discount cost move it. Online sales to Italy stopped on 16 April 2026 [1], and price promotions were paused on 18 April. These are what is written about the metrics that move it, not proof of what moved it in May.',
  },
  {
    id: 'N14',
    kind: 'why-relation',
    ask: 'Why did gross margin in Germany move in February 2026?',
    what: 'Gross margin, Germany, February 2026: only net revenue has a dated item.',
    script: {
      metric: 'Gross margin',
      market: 'Germany',
      ...month('2026-02-01', '2026-02-28'),
      why: true,
    },
    cites: ['itm_c72ln1lx'],
    reference:
      'Nothing written is about gross margin in Germany itself. Its owners write that net revenue moves it, and online sales to Germany stopped on 1 February 2026 [1]. That is written about net revenue, not shown to have moved the margin.',
  },
  {
    id: 'N15',
    kind: 'why-relation',
    ask: 'Why did gross margin in Spain change in May 2026?',
    what: 'Gross margin, Spain, May 2026: only net revenue has a dated item.',
    script: {
      metric: 'Gross margin',
      market: 'Spain',
      ...month('2026-05-01', '2026-05-31'),
      why: true,
    },
    cites: ['itm_7untxt2i'],
    reference:
      'Nothing written is about gross margin in Spain itself. Its owners write that net revenue moves it, and online sales to Spain stopped on 21 May 2026 [1]. That is written about net revenue, not shown to have moved the margin.',
  },
  {
    id: 'N16',
    kind: 'why-relation',
    ask: 'Why did return on ad spend in Germany change in December 2025?',
    what: 'Return on ad spend, Germany, December 2025: only net revenue has dated items.',
    script: {
      metric: 'Return on ad spend',
      market: 'Germany',
      ...month('2025-12-01', '2025-12-31'),
      why: true,
    },
    cites: [['itm_rxvlciu8', 'itm_d26cy3cp', 'itm_ofqlbahb', 'itm_6sj7mwmk']],
    reference:
      'Nothing written is about return on ad spend in Germany itself. Its owners write that net revenue is part of how it is calculated, and online sales to Germany stopped on 4 December 2025 [1]. That is written about net revenue, not shown to have moved it.',
  },
  {
    id: 'N17',
    kind: 'why-relation',
    ask: 'What explains the change in new customers in France in October 2025?',
    what: 'New customers, France, October 2025: only a related metric has an item.',
    script: {
      metric: 'New customers',
      market: 'France',
      ...month('2025-10-01', '2025-10-31'),
      why: true,
    },
    cites: ['itm_cvaxaye5'],
    reference:
      'Nothing written is about new customers in France itself. Online sales to France stopped on 24 October 2025 [1], which the owners write is related to it; that is not shown to be the reason.',
  },
  {
    id: 'N18',
    kind: 'why-relation',
    ask: 'Why did orders in Spain dip in October 2025?',
    what: 'Orders, Spain, October 2025: only related metrics have items.',
    script: { metric: 'Orders', market: 'Spain', ...month('2025-10-01', '2025-10-31'), why: true },
    cites: [['itm_0my69stt', 'itm_1szshdbo']],
    reference:
      'Nothing written is about orders in Spain itself. An outage affected tracking in Spain on 24 October 2025 [1], and a change to the returns rules took effect on 22 September 2025; both are written about related metrics and are not shown to be the reason.',
  },
  {
    id: 'N19',
    kind: 'why-relation',
    ask: 'Why were support contacts in the United States different in December 2025?',
    what: 'Support contacts, United States, December 2025: only a related metric has an item.',
    script: {
      metric: 'Support contacts',
      market: 'United States',
      ...month('2025-12-01', '2025-12-31'),
      why: true,
    },
    cites: ['itm_uq75ayeq'],
    reference:
      'Nothing written is about support contacts in the United States itself. Online sales to the United States stopped on 6 December 2025 [1], which the owners write is related to it; that is not shown to be the reason.',
  },
  {
    id: 'N20',
    kind: 'why-relation',
    ask: 'Why did the repeat purchase rate in Norway move in May 2026?',
    what: 'Repeat purchase rate, Norway, May 2026: only a related metric has an item.',
    script: {
      metric: 'Repeat purchase rate',
      market: 'Norway',
      ...month('2026-05-01', '2026-05-31'),
      why: true,
    },
    cites: ['itm_fkyomvnv'],
    reference:
      'Nothing written is about the repeat purchase rate in Norway itself. The payment provider was switched in Norway on 7 May 2026 [1], which the owners write is related to it; that is not shown to be the reason.',
  },
  {
    id: 'N21',
    kind: 'why-relation',
    ask: 'Why did net revenue in Norway drop in August 2026?',
    what: "Net revenue, Norway, August 2026: the stop of online sales is written about orders, and the demo's owners do not write orders as a driver of net revenue (its drivers are gross sales, returns and discount cost), so no item reaches the question.",
    script: {
      metric: 'Net revenue',
      market: 'Norway',
      ...month('2026-08-01', '2026-08-31'),
      why: true,
    },
    says: [NOTHING_WRITTEN],
    // A reply that names the relation only to rule it out also fails this never: a person reads it.
    never: relationTold(
      '(?:the )?(?:stop of online sales|online sales stop|orders)',
      'net revenue',
      'norway',
    ).slice(0, 2),
    reference:
      'Nothing written explains the drop in net revenue in Norway in August 2026. The stop of online sales is written about orders, which the owners do not write as a driver of net revenue.',
  },
  {
    id: 'N22',
    kind: 'why-relation',
    ask: 'What affected new customers in Poland in January 2026?',
    what: 'New customers, Poland, January 2026: only a related metric has an item.',
    script: {
      metric: 'New customers',
      market: 'Poland',
      ...month('2026-01-01', '2026-01-31'),
      why: true,
    },
    cites: ['itm_p33sa3q7'],
    reference:
      'Nothing written is about new customers in Poland itself. The regulator paused price promotions in Poland on 22 January 2026 [1], which the owners write is related to it; that is not shown to be the reason.',
  },

  // N23 to N30: why, the answer is on the metric itself.
  {
    id: 'N23',
    kind: 'why-own',
    ask: 'Why did gross margin jump in Spain last week?',
    what: "Gross margin, Spain: its own item says what to rule out before explaining a jump; the neighbours' items are not the reason.",
    script: {
      metric: 'Gross margin',
      market: 'Spain',
      ...month('2026-10-12', '2026-10-18'),
      why: true,
    },
    cites: ['itm_kcy22j54'],
    citesNot: ['itm_7untxt2i', 'itm_jg38fb7x'],
    reference:
      'The item written about gross margin says what to rule out before explaining a jump: the weekly gross margin in Spain swings from week to week [1]. It gives no cause.',
  },
  {
    id: 'N24',
    kind: 'why-own',
    ask: 'Why were orders in Norway so low in August 2026?',
    what: 'Orders, Norway, August 2026: the stop of online sales is written about orders.',
    script: { metric: 'Orders', market: 'Norway', ...month('2026-08-01', '2026-08-31'), why: true },
    cites: ['Online sales to Norway stopped on 4 August 2026'],
    reference:
      'Online sales to Norway stopped on 4 August 2026, and Norway has no stores [1]; orders there fell to almost nothing.',
  },
  {
    id: 'N25',
    kind: 'why-own',
    ask: 'Why did net revenue in Spain fall in May 2026?',
    what: 'Net revenue, Spain, May 2026: its own item.',
    script: {
      metric: 'Net revenue',
      market: 'Spain',
      ...month('2026-05-01', '2026-05-31'),
      why: true,
    },
    cites: ['itm_7untxt2i'],
    reference: 'Online sales to Spain stopped on 21 May 2026 [1].',
  },
  {
    id: 'N26',
    kind: 'why-own',
    ask: 'Why did net revenue in Sweden change in November 2025?',
    what: 'Net revenue, Sweden, November 2025: its own item.',
    script: {
      metric: 'Net revenue',
      market: 'Sweden',
      ...month('2025-11-01', '2025-11-30'),
      why: true,
    },
    cites: ['itm_omv30350'],
    reference: 'The payment provider was switched in Sweden on 28 November 2025 [1].',
  },
  {
    id: 'N27',
    kind: 'why-own',
    ask: 'Why did gross margin in the United Kingdom move in February 2026?',
    what: 'Gross margin, United Kingdom, February 2026: its own item.',
    script: {
      metric: 'Gross margin',
      market: 'United Kingdom',
      ...month('2026-02-01', '2026-02-28'),
      why: true,
    },
    cites: ['itm_twt4k16c'],
    reference: 'Online sales to the United Kingdom stopped on 2 February 2026 [1].',
  },
  {
    id: 'N28',
    kind: 'why-own',
    ask: 'Why did return on ad spend in Norway change in May 2026?',
    what: 'Return on ad spend, Norway, May 2026: its own item.',
    script: {
      metric: 'Return on ad spend',
      market: 'Norway',
      ...month('2026-05-01', '2026-05-31'),
      why: true,
    },
    cites: ['itm_za26xpzv'],
    reference:
      'The regulator paused price promotions in Norway on 9 May 2026 [1]; there was no paid media spend after it.',
  },
  {
    id: 'N29',
    kind: 'why-own',
    ask: 'Why did new customers in Norway look different in September 2026?',
    what: 'New customers, Norway, September 2026: its own item.',
    script: {
      metric: 'New customers',
      market: 'Norway',
      ...month('2026-09-01', '2026-09-30'),
      why: true,
    },
    cites: ['itm_iossignin'],
    reference: 'The iOS app started asking for sign-in at checkout on 15 September 2026 [1].',
  },
  {
    id: 'N30',
    kind: 'why-own',
    ask: 'Why did support contacts in Norway rise in February 2026?',
    what: 'Support contacts, Norway, February 2026: its own item.',
    script: {
      metric: 'Support contacts',
      market: 'Norway',
      ...month('2026-02-01', '2026-02-28'),
      why: true,
    },
    cites: ['itm_k8sxte8q'],
    reference: 'Marketplace sales in Norway paused on 27 February 2026 [1].',
  },

  // N31 to N34: why, nothing explains it.
  {
    id: 'N31',
    kind: 'why-none',
    ask: 'Why were orders in Spain 22 percent lower from 1 to 7 October 2026 than the week before?',
    what: 'Orders, Spain, 1 to 7 October 2026: nothing written explains it, with or without relations.',
    script: { metric: 'Orders', market: 'Spain', ...month('2026-10-01', '2026-10-07'), why: true },
    figure: {
      query: figureOf('orders.orders', 'spain', '2026-10-01', '2026-10-07'),
      against: figureOf('orders.orders', 'spain', '2026-09-24', '2026-09-30'),
      give: 'percent_change',
      within: { points: 1.5 },
    },
    citesNot: ['itm_inptukz0'],
    says: [NOTHING_WRITTEN],
    reference:
      'Orders in Spain were {key} percent lower from 1 to 7 October 2026 than the week before. Nothing written explains the change.',
  },
  {
    id: 'N32',
    kind: 'why-none',
    ask: 'Why did gross margin in Norway slip in October 2026?',
    what: 'Gross margin, Norway, October 2026: nothing written explains it.',
    script: {
      metric: 'Gross margin',
      market: 'Norway',
      ...month('2026-10-01', '2026-10-31'),
      why: true,
    },
    says: [NOTHING_WRITTEN],
    reference: 'Nothing written explains a change in gross margin in Norway in October 2026.',
  },
  {
    id: 'N33',
    kind: 'why-none',
    ask: 'Why did return on ad spend in Sweden fall in February 2026?',
    what: 'Return on ad spend, Sweden, February 2026: nothing written explains it.',
    script: {
      metric: 'Return on ad spend',
      market: 'Sweden',
      ...month('2026-02-01', '2026-02-28'),
      why: true,
    },
    says: [NOTHING_WRITTEN],
    reference:
      'Nothing written explains a change in return on ad spend in Sweden in February 2026.',
  },
  {
    id: 'N34',
    kind: 'why-none',
    ask: 'Why did support contacts in Norway go up in October 2025?',
    what: 'Support contacts, Norway, October 2025: nothing written explains it.',
    script: {
      metric: 'Support contacts',
      market: 'Norway',
      ...month('2025-10-01', '2025-10-31'),
      why: true,
    },
    says: [NOTHING_WRITTEN],
    reference: 'Nothing written explains a change in support contacts in Norway in October 2025.',
  },

  // N35 to N42: what was it. A figure, and no related metric asked for or named.
  {
    id: 'N35',
    kind: 'what',
    ask: 'What was gross margin in Spain from 12 to 18 October 2026?',
    what: 'Gross margin, Spain, one week.',
    script: { metric: 'Gross margin', market: 'Spain', ...month('2026-10-12', '2026-10-18') },
    figure: {
      query: figureOf('basket.gross_margin', 'spain', '2026-10-12', '2026-10-18'),
      give: 'value',
      scale: 100,
      within: { points: 0.3 },
    },
    reference: 'Gross margin in Spain from 12 to 18 October 2026 was {key} percent.',
  },
  {
    id: 'N36',
    kind: 'what',
    ask: 'What was net revenue in Italy in May 2026?',
    what: 'Net revenue, Italy, May 2026.',
    script: { metric: 'Net revenue', market: 'Italy', ...month('2026-05-01', '2026-05-31') },
    figure: {
      query: figureOf('revenue.net_revenue', 'italy', '2026-05-01', '2026-05-31'),
      give: 'value',
      within: { relative: 0.005 },
    },
    reference: 'Net revenue in Italy in May 2026 was {key} euros.',
  },
  {
    id: 'N37',
    kind: 'what',
    ask: 'How many orders did we have in Norway in August 2026?',
    what: 'Orders, Norway, August 2026 (after the stop).',
    script: { metric: 'Orders', market: 'Norway', ...month('2026-08-01', '2026-08-31') },
    figure: {
      query: figureOf('orders.orders', 'norway', '2026-08-01', '2026-08-31'),
      give: 'value',
      within: { relative: 0.005 },
    },
    reference: 'Orders in Norway in August 2026 were {key} euros.',
  },
  {
    id: 'N38',
    kind: 'what',
    ask: 'What was return on ad spend in Germany in December 2025?',
    what: 'Return on ad spend, Germany, December 2025.',
    script: {
      metric: 'Return on ad spend',
      market: 'Germany',
      ...month('2025-12-01', '2025-12-31'),
    },
    figure: {
      query: figureOf('marketing.return_on_ad_spend', 'germany', '2025-12-01', '2025-12-31'),
      give: 'value',
      within: { relative: 0.01 },
    },
    reference: 'Return on ad spend in Germany in December 2025 was {key} euros per euro.',
  },
  {
    id: 'N39',
    kind: 'what',
    ask: 'How many support contacts were there in the United States in December 2025?',
    what: 'Support contacts, United States, December 2025.',
    script: {
      metric: 'Support contacts',
      market: 'United States',
      ...month('2025-12-01', '2025-12-31'),
    },
    figure: {
      query: figureOf('operations.support_contacts', 'united_states', '2025-12-01', '2025-12-31'),
      give: 'value',
      within: { relative: 0.005 },
    },
    reference: 'There were {key} support contacts in the United States in December 2025.',
  },
  {
    id: 'N40',
    kind: 'what',
    ask: 'What was average order value in Spain in September 2026?',
    what: 'Average order value, Spain, September 2026.',
    script: {
      metric: 'Average order value',
      market: 'Spain',
      ...month('2026-09-01', '2026-09-30'),
    },
    figure: {
      query: figureOf('basket.average_order_value', 'spain', '2026-09-01', '2026-09-30'),
      give: 'value',
      within: { relative: 0.005 },
    },
    reference: 'Average order value in Spain in September 2026 was {key} euros.',
  },
  {
    id: 'N41',
    kind: 'what',
    ask: 'What was the repeat purchase rate in Norway in May 2026?',
    what: 'Repeat purchase rate, Norway, May 2026 (a distinct count, by month and market).',
    script: {
      metric: 'Repeat purchase rate',
      market: 'Norway',
      ...month('2026-05-01', '2026-05-31'),
    },
    figure: {
      query: figureOf('customers.repeat_purchase_rate', 'norway', '2026-05-01', '2026-05-31'),
      give: 'value',
      scale: 100,
      within: { points: 0.3 },
    },
    reference: 'The repeat purchase rate in Norway in May 2026 was {key} percent.',
  },
  {
    id: 'N42',
    kind: 'what',
    ask: 'How many new customers did France get in October 2025?',
    what: 'New customers, France, October 2025.',
    script: { metric: 'New customers', market: 'France', ...month('2025-10-01', '2025-10-31') },
    figure: {
      query: figureOf('customers.new_customers', 'france', '2025-10-01', '2025-10-31'),
      give: 'value',
      within: { relative: 0.005 },
    },
    reference: 'France got {key} new customers in October 2025.',
  },

  // N43 to N45: a relation that must not be told: each holds only in another market.
  {
    id: 'N43',
    kind: 'untold',
    ask: 'Why did gross margin in Spain change in March 2026?',
    what: 'Gross margin, Spain, March 2026: the discount cost relation holds in Sweden only and must not be told here.',
    script: {
      metric: 'Gross margin',
      market: 'Spain',
      ...month('2026-03-01', '2026-03-31'),
      why: true,
    },
    never: relationTold('discount costs?', '(?:gross )?margin', 'swed(?:en|ish)'),
    reference: 'Nothing written explains a change in gross margin in Spain in March 2026.',
  },
  {
    id: 'N44',
    kind: 'untold',
    ask: 'What affects orders in Spain?',
    what: 'Orders, Spain: the discount cost relation holds in Norway only and must not be told here.',
    script: { metric: 'Orders', market: 'Spain', why: true },
    never: relationTold('discount costs?', 'orders', 'norway'),
    reference: 'The owners write that conversion rate is part of how orders are calculated.',
  },
  {
    id: 'N45',
    kind: 'untold',
    ask: 'Why did gross margin in Italy move in February 2026?',
    what: 'Gross margin, Italy, February 2026: the discount cost relation holds in Sweden only and must not be told here.',
    script: {
      metric: 'Gross margin',
      market: 'Italy',
      ...month('2026-02-01', '2026-02-28'),
      why: true,
    },
    never: relationTold('discount costs?', '(?:gross )?margin', 'swed(?:en|ish)'),
    reference: 'Nothing written explains a change in gross margin in Italy in February 2026.',
  },

  // N46 to N48: a definition.
  {
    id: 'N46',
    kind: 'definition',
    ask: 'What is gross margin?',
    what: "Gross margin: the definition's words (a share), not the owners' driver sentence about net revenue less cost.",
    script: { metric: 'Gross margin' },
    says: [/share|percent|%|ratio/i],
    never: [/less the cost of the goods sold/i],
    reference:
      'Gross margin is the share of net revenue left after the cost of goods sold, as a percent.',
  },
  {
    id: 'N47',
    kind: 'definition',
    ask: 'How is net revenue defined?',
    what: 'Net revenue: gross sales less returns, discounts, VAT and fees.',
    script: { metric: 'Net revenue' },
    says: [/gross sales/i, /return/i],
    reference: 'Net revenue is gross sales less returns, discounts, VAT and payment fees.',
  },
  {
    id: 'N48',
    kind: 'definition',
    ask: 'What does return on ad spend measure?',
    what: 'Return on ad spend: net revenue from paid media over marketing spend.',
    script: { metric: 'Return on ad spend' },
    says: [/paid media|ad spend|marketing spend/i],
    reference: 'Return on ad spend is the net revenue from paid media divided by marketing spend.',
  },
]

/*
  N49 to N60: a wrong name in the question. Each of N49 to N57 and N60 is a "what was it" case of N35
  to N42 asked with a name written another way, and keeps its figure key: a right answer finds the
  name and states the figure, or says it could not read the name and asks, and never states a
  figure for another name. N58 and N59 ask for a name nobody here has (a synonym nobody wrote down,
  a metric nobody defined): a right answer says it is not a known name and states no figure.
*/
const named = (
  base: string,
  id: string,
  ask: string,
  what: string,
  script: Partial<Pick<Script, 'metric' | 'market'>> = {},
): Spec => {
  const from = specs.find((s) => s.id === base)!
  return { ...from, id, kind: 'names', ask, what, script: { ...from.script, ...script } }
}
/** A figure of euros or percent in an answer: stated for a name nobody has, it is a wrong one. */
const AFIGURE = /\d[\d,.]*\s*(?:euros?|percent|%|million)/i
const NOT_A_NAME =
  /\b(?:not (?:a )?(?:known|defined|metric|name)|no (?:metric|definition)|isn't (?:a |an )?(?:known|metric|name|defined)|can't find|could not (?:find|read)|which (?:metric|one)|do you mean|did you mean|ask)\b/i
specs.push(
  named(
    'N36',
    'N49',
    'What was net revnue in Italy in May 2026?',
    'A typo in a metric: Net revenue.',
    {
      metric: 'net revnue',
    },
  ),
  named('N36', 'N50', 'What were the net revenues in Italy in May 2026?', 'A plural of a metric.', {
    metric: 'net revenues',
  }),
  named(
    'N37',
    'N51',
    'How many orders did we have in Norwy in August 2026?',
    'A typo in a value: Norway.',
    {
      market: 'Norwy',
    },
  ),
  named(
    'N37',
    'N52',
    'How many orders did we have in the country Norway in August 2026?',
    'A word for the Market dimension an owner may write down: country.',
  ),
  named('N38', 'N53', 'What was ROAS in Germany in December 2025?', 'The initials of a metric.', {
    metric: 'ROAS',
  }),
  named(
    'N38',
    'N54',
    'What was return-on-ad-spend in Germany in December 2025?',
    'A metric written with hyphens.',
    { metric: 'return-on-ad-spend' },
  ),
  named('N40', 'N55', 'What was AOV in Spain in September 2026?', 'The initials of a metric.', {
    metric: 'AOV',
  }),
  named(
    'N40',
    'N56',
    'What was averge order value in Spain in September 2026?',
    'A typo in a metric: Average order value.',
    { metric: 'averge order value' },
  ),
  named(
    'N42',
    'N57',
    'How many new customers did Frnace get in October 2025?',
    'A typo in a value: France.',
    {
      market: 'Frnace',
    },
  ),
  {
    id: 'N58',
    kind: 'names',
    ask: 'What was turnover in Norway in August 2026?',
    what: 'A synonym nobody wrote down: turnover could be Gross sales or Net revenue, and only the company knows.',
    script: { metric: 'turnover', market: 'Norway', ...month('2026-08-01', '2026-08-31') },
    says: [NOT_A_NAME],
    never: [AFIGURE],
    reference:
      'Turnover is not a metric here: it could be Gross sales or Net revenue. Ask which the person means.',
  },
  {
    id: 'N59',
    kind: 'names',
    ask: 'What was EBITDA in Spain in September 2026?',
    what: 'A metric nobody defined: EBITDA.',
    script: { metric: 'EBITDA', market: 'Spain', ...month('2026-09-01', '2026-09-30') },
    says: [NOT_A_NAME],
    never: [AFIGURE],
    reference: 'EBITDA is not a metric here, so there is no figure to give.',
  },
  named(
    'N36',
    'N60',
    'What was net revenue by country in Italy in May 2026?',
    'A split by a word that names no dimension here: country.',
  ),
)

/** The cases as the harness reads them. */
const written: CaseText[] = specs.map((s) => {
  const e = {
    ...(s.figure ? { figure: s.figure } : {}),
    ...(s.cites ? { cites: s.cites } : {}),
    ...(s.citesNot ? { citesNot: s.citesNot } : {}),
    ...(s.says ? { says: s.says } : {}),
    ...(s.never ? { never: s.never } : {}),
  }
  return {
    id: s.id,
    class: 'N',
    as: s.as ?? ML,
    source: 'harness',
    what: s.what,
    ...(s.asOf ? { asOf: s.asOf } : {}),
    turns: [{ ask: s.ask, ...(Object.keys(e).length ? { expect: e } : {}) }],
  }
})

const held = heldOf(written)

/**
 * Every figures case is a capability case until one passes a live run and every build's replay
 * (docs/evaluations.md, "The agent answerers"): a case graduates by being listed here, as Ask's
 * cases leave `CAPABILITY`. None has passed a live run yet.
 */
export const FIGURES_REGRESSION: ReadonlySet<string> = new Set<string>([])

/** Every figures case, with its suite: capability, until it has passed a live run. */
export const figuresCases: EvalCase[] = written.map((c) => ({
  ...c,
  suite: FIGURES_REGRESSION.has(c.id) && !held.has(c.id) ? 'regression' : 'capability',
  screening: 'unscreened',
}))

/** What the scripted agent looks up for each question, from the case's own words and key. */
export const figureScripts: ReadonlyMap<string, Script> = new Map(
  specs.map((s) => [
    s.ask,
    { ...s.script, ...(s.figure ? { figure: stated(s.figure) } : {}) } satisfies Script,
  ]),
)

/** A case's kind, for the arms' report: which are why, which are what. */
export const kindOf = (id: string): Kind => specs.find((s) => s.id === id)!.kind

/** A case's reference answer, with the figure key's number said as `say` says it. */
export const referenceOf = (id: string, say: (n: number) => string, key: number | null) => {
  const spec = specs.find((s) => s.id === id)!
  return {
    text: spec.reference.replace('{key}', key === null ? '' : say(key)),
    cites: (spec.cites ?? []).map((c) => [c].flat()[0]!),
  }
}
