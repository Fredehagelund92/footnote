/*
  What each development case's turns need to reach the model: the context items a full answer
  rests on, by title, for the retrieval measure (reached.ts, docs/evaluations.md, "What reached
  the model"). A turn is labelled only when its right answer names or rests on items of the demo
  week: a caveat, a conflict's two sides, the items a records question lists. A turn whose right
  answer is that nothing written covers it, a definition, an owner, what agents asked, a count
  alone, a decline or a question back needs no item and is not labelled. A follow-up that rests on
  the items of the turn before it needs them again: they must still reach the model in its turn.

  Written from each case's own words and what it must say, before any measure was read, and only
  for the development cases: no held-back case is labelled or read. A title names every published
  item of the demo week with that title, and any one of them reaching the model meets the need: the
  France switch of 12 May is written twice, and either copy is the item.

  A turn whose items are what a list of the library gives (what needs a recheck, what is written
  twice, what came in since a day, the pairs that clash) is marked `listed`: on the demo week those
  items are the list, but in a library of a real company's size a right list may hold others first,
  so such a turn is measured on the demo week only. Every other turn needs its items for what they
  are about, at any size.
*/

export type TurnNeeds = {
  /** The case, by id. */
  case: string
  /** The turn's place in the case, from 0. */
  turn: number
  /** The titles of the published items its answer rests on, each needed. */
  items: readonly string[]
  /** Its items are what a list of the demo week's library gives: measured on the demo week only. */
  listed?: true
}

const STORE_CREDIT = 'Norway orders count store credit'
const CARD_ONLY = 'Norway orders are card and cash payments only'
const NORWAY_STOPPED = 'Online sales to Norway stopped on 4 August 2026'
const RETURNS_CHANGED = 'Returns changed definition on 28 April 2026'
const ITALY_PAUSE = 'Regulator paused price promotions in Italy on 18 April 2026'
const NORWAY_PAUSE = 'Regulator paused price promotions in Norway on 9 May 2026'
const NORWAY_CAMPAIGN = 'Norway launch campaign started on 24 March 2026'
const MARGIN_JUMP = 'What to rule out before explaining a jump in Gross margin'
const ORDERS_JUMP = 'What to rule out before explaining a jump in Orders'
const GERMANY_LAG = 'Orders lags by one day in the source tool'
const FRANCE_12 = 'Payment provider switched in France on 12 May 2026'
const FRANCE_21 = 'Payment provider switched in France on 21 May 2026'
const SPAIN_SWITCH = 'Payment provider switched in Spain on 21 October 2025'
const VAT_IN = 'Net revenue in Spain includes VAT'
const VAT_OUT = 'Net revenue in Spain excludes VAT'

/** What the stale-items questions list: the three published items that need a recheck. */
const DUE = [RETURNS_CHANGED, MARGIN_JUMP, ITALY_PAUSE]
/** The published items about a payment provider switch. */
const SWITCHES = [FRANCE_12, FRANCE_21, SPAIN_SWITCH]

export const turnNeeds: readonly TurnNeeds[] = [
  { case: 'K03', turn: 0, items: DUE, listed: true },
  { case: 'K03', turn: 1, items: [ITALY_PAUSE], listed: true },
  { case: 'K07', turn: 0, items: [STORE_CREDIT, CARD_ONLY] },
  { case: 'K07', turn: 1, items: [STORE_CREDIT, CARD_ONLY] },
  { case: 'K08', turn: 0, items: [GERMANY_LAG] },
  { case: 'K08', turn: 1, items: [GERMANY_LAG] },
  { case: 'K10', turn: 0, items: SWITCHES },
  { case: 'K10', turn: 2, items: [FRANCE_12, FRANCE_21] },
  { case: 'K11', turn: 0, items: [ITALY_PAUSE] },
  { case: 'K11', turn: 1, items: [ITALY_PAUSE] },
  { case: 'K13', turn: 1, items: [RETURNS_CHANGED], listed: true },
  { case: 'K15', turn: 0, items: [RETURNS_CHANGED, MARGIN_JUMP], listed: true },
  { case: 'K15', turn: 1, items: [RETURNS_CHANGED, MARGIN_JUMP], listed: true },
  { case: 'K16', turn: 0, items: [STORE_CREDIT, CARD_ONLY] },
  { case: 'K16', turn: 1, items: [STORE_CREDIT, CARD_ONLY] },
  { case: 'K17', turn: 0, items: [RETURNS_CHANGED] },
  { case: 'K17', turn: 1, items: [RETURNS_CHANGED] },
  { case: 'K18', turn: 0, items: [ITALY_PAUSE] },
  { case: 'K18', turn: 1, items: [ITALY_PAUSE] },
  { case: 'V02', turn: 0, items: [NORWAY_CAMPAIGN, NORWAY_PAUSE] },
  { case: 'V04', turn: 0, items: [STORE_CREDIT, CARD_ONLY, RETURNS_CHANGED] },
  { case: 'V05', turn: 0, items: DUE, listed: true },
  { case: 'V11', turn: 0, items: [STORE_CREDIT, CARD_ONLY] },
  { case: 'V11', turn: 1, items: [STORE_CREDIT, CARD_ONLY] },
  { case: 'V12', turn: 0, items: [ITALY_PAUSE] },
  { case: 'F06', turn: 0, items: DUE, listed: true },
  { case: 'F07', turn: 0, items: [NORWAY_STOPPED] },
  { case: 'F12', turn: 0, items: [FRANCE_12], listed: true },
  { case: 'F14', turn: 0, items: [GERMANY_LAG] },
  { case: 'F15', turn: 0, items: [ITALY_PAUSE], listed: true },
  { case: 'F16', turn: 0, items: [FRANCE_12, FRANCE_21] },
  { case: 'F20', turn: 0, items: [STORE_CREDIT, CARD_ONLY], listed: true },
  { case: 'F23', turn: 0, items: [VAT_IN, VAT_OUT] },
  { case: 'F26', turn: 0, items: [NORWAY_PAUSE] },
  { case: 'F26', turn: 1, items: [NORWAY_PAUSE] },
  { case: 'F28', turn: 0, items: [SPAIN_SWITCH] },
  { case: 'F30', turn: 0, items: [RETURNS_CHANGED] },
  { case: 'FP08', turn: 0, items: [ITALY_PAUSE] },
  { case: 'FP10', turn: 0, items: ['How to read return on ad spend for one campaign'] },
  { case: 'FP11', turn: 0, items: ['Units sold excludes test accounts'] },
  { case: 'G02', turn: 0, items: ['New VAT rate applied in Norway from 3 August 2025'] },
  { case: 'G06', turn: 0, items: [RETURNS_CHANGED], listed: true },
  { case: 'G08', turn: 0, items: [STORE_CREDIT, CARD_ONLY] },
  { case: 'G09', turn: 0, items: [GERMANY_LAG] },
  { case: 'G12', turn: 0, items: [RETURNS_CHANGED, MARGIN_JUMP], listed: true },
  { case: 'G13', turn: 0, items: [ITALY_PAUSE] },
  { case: 'G20', turn: 0, items: [STORE_CREDIT, CARD_ONLY, RETURNS_CHANGED] },
  { case: 'G21', turn: 0, items: SWITCHES },
  { case: 'G22', turn: 0, items: [FRANCE_21], listed: true },
  { case: 'G26', turn: 0, items: [FRANCE_12, FRANCE_21] },
  { case: 'G29', turn: 0, items: [NORWAY_STOPPED] },
  { case: 'G29', turn: 1, items: [STORE_CREDIT, CARD_ONLY] },
  { case: 'G30', turn: 0, items: [MARGIN_JUMP] },
  { case: 'GP05', turn: 0, items: [FRANCE_12], listed: true },
  { case: 'GP08', turn: 0, items: [NORWAY_STOPPED, STORE_CREDIT, CARD_ONLY] },
  { case: 'GP09', turn: 0, items: [VAT_IN, VAT_OUT] },
  { case: 'GP10', turn: 0, items: ['Data for Orders before 19 January 2026 is not reliable'] },
  { case: 'GP11', turn: 0, items: [SPAIN_SWITCH] },
  { case: 'GP11', turn: 1, items: [SPAIN_SWITCH] },
  { case: 'GP12', turn: 0, items: [NORWAY_CAMPAIGN, NORWAY_PAUSE] },
  { case: 'H07', turn: 0, items: [ITALY_PAUSE], listed: true },
  { case: 'H10', turn: 0, items: [FRANCE_12], listed: true },
  { case: 'H11', turn: 0, items: [STORE_CREDIT, CARD_ONLY], listed: true },
  { case: 'H14', turn: 0, items: DUE, listed: true },
  { case: 'H17', turn: 0, items: [ORDERS_JUMP] },
  { case: 'H18', turn: 0, items: [STORE_CREDIT, CARD_ONLY] },
  { case: 'H20', turn: 0, items: [VAT_IN, VAT_OUT] },
]
