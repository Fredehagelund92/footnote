import { MockLanguageModelV4 } from 'ai/test'
import { describe, expect, it } from 'vitest'
import type { LookupEvent, LoopTurn } from '../../src/contract/answer.ts'
import type { Database } from '../../src/server/db/database.ts'
import {
  ASK_BACK,
  askLoop,
  cachedThrough,
  DECLINE,
  declinedTurn,
  definitionSourceWords,
  figuresInstead,
  loopSystem,
  noFiguresSaid,
  readLines,
  scriptedLoopChoice,
  turnOf,
  type AskTools,
  type LoopDeps,
  type MadeRead,
  type Planned,
  type ScriptedPrompt,
  type ScriptedStep,
  WHICH_ONE,
} from '../../src/server/modules/answer/index.ts'
import { leadWords } from '../../src/server/modules/answer/loop-catalogue.ts'
import { leftOutLine } from '../../src/server/modules/answer/loop-check.ts'
import { isPlanCall } from '../../src/server/modules/answer/loop-plan.ts'
import { ABOUT_BUSINESS_STARTER, aboutBusinessBlock } from '../../src/domain/about-business.ts'

/*
  Ask's loop without a database (FR-718 to FR-720): what code writes from the reads (the citations
  checked against the ids the reads returned, the answer state, the footer and what was read), and
  the loop itself on a scripted model: its step and time limits, a model that fails, one question
  back, the chat's earlier reads made again, and one connection at a time. The loop on the real
  service is tests/web/integration/ask-loop.test.ts; the pool, ask-loop-pool.test.ts.
*/

const outOf = { count: 21, of: 'published context items you can see' }
const searched = (words: string, found: number) => ({
  words,
  names: [],
  period: 'any date',
  kinds: ['event', 'warning', 'rule', 'guide'],
  domain: null,
  without: null,
  found,
})
const item = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Item ${id}`,
  summary: `What ${id} says.`,
  outOfDate: null,
  ...extra,
})
const get = (
  state: string,
  items: object[],
  nearby: string[] = [],
  ids = [...items.map((i) => (i as { id: string }).id), ...nearby],
): MadeRead => ({
  tool: 'get_context',
  input: { about: 'orders in Poland' },
  result: {
    state,
    read: { words: 'orders in Poland', names: ['Orders', 'Poland'], period: 'any date' },
    items,
    nearby: nearby.map((id) => ({ id, title: `Item ${id}`, kind: 'warning', why: 'other values' })),
    wider: null,
    searched: [searched('orders in Poland', items.length)],
    outOf,
    more: 0,
    ids,
  },
})
const find = (items: (object & { match: string })[], everyWord: number): MadeRead => ({
  tool: 'find_context',
  input: { words: 'payment provider' },
  result: {
    found: items.length,
    everyWord,
    items,
    definitions: [
      { id: 'metric:orders', name: 'Orders', words: 'Paid orders.', source: 'Cube (orders)' },
    ],
    searched: [searched('payment provider', everyWord)],
    outOf,
    more: 2,
    ids: [...items.map((i) => (i as unknown as { id: string }).id), 'metric:orders'],
  },
})
const records = (ids: string[]): MadeRead => ({
  tool: 'records',
  input: { about: ['Norway'] },
  result: {
    count: ids.length,
    outOf: { count: 23, of: 'context items you can see' },
    counted: `${ids.length} of 23 context items you can see`,
    items: ids.map((id) => item(id)),
    more: 0,
    ids,
  },
})

describe('what code writes from the reads', () => {
  it('numbers the citations a read returned, and drops the ones no read returned', () => {
    const t = turnOf(
      'Germany lags [itm_germany01]. Also [itm_unknown1, itm_france001]. And [metric:orders].',
      [
        find(
          [
            { ...item('itm_germany01'), match: 'all' },
            { ...item('itm_france001'), match: 'all' },
          ],
          2,
        ),
      ],
      [],
    )
    expect(t.text).toBe('Germany lags.[1] Also.[2] And.')
    expect(t.sources).toEqual(['itm_germany01', 'itm_france001'])
    // A definition's id is no source, and the question asks nothing a definition adds to.
    expect(t.definitions).toEqual([])
  })

  it('cites an id the words name bare, when a read returned it', () => {
    const t = turnOf(
      'The due item, itm_germany01, is past its date.',
      [find([{ ...item('itm_germany01'), match: 'all' }], 1)],
      [],
    )
    expect(t.text).toBe('The due item, [1], is past its date.')
    expect(t.sources).toEqual(['itm_germany01'])
  })

  it('takes the state from the read about the subject: Not found, its nearby items listed and not used', () => {
    // The subject read found nothing; the words cite only items it gave as nearby: they do not
    // apply, so they are no sources, and their numbers go.
    const t = turnOf(
      'Nothing is written about orders in Poland. Germany lags (by a day [itm_germany01]).',
      [get('missing', [], ['itm_germany01', 'itm_norway001'])],
      [],
    )
    expect(t.state).toBe('missing')
    expect(t.sources).toEqual([])
    expect(t.text).toBe('Nothing is written about orders in Poland. Germany lags (by a day).')
    expect(t.nearby).toEqual(['itm_germany01', 'itm_norway001'])
  })

  it('keeps the citations of what the reads returned, and a turn that cites one that is not nearby is not Not found', () => {
    // The subject read found nothing; the words cite an item it gave as nearby, and one a search
    // matched on every word, which the words rest on.
    const t = turnOf(
      'Nothing is written about orders in Poland. Germany lags (by a day [itm_germany01]) and France switched [itm_france001].',
      [
        get('missing', [], ['itm_germany01', 'itm_norway001']),
        find([{ ...item('itm_france001'), match: 'all' }], 1),
      ],
      [],
    )
    expect(t.state).toBe('partial')
    expect(t.sources).toEqual(['itm_germany01', 'itm_france001'])
    expect(t.text).toBe(
      'Nothing is written about orders in Poland. Germany lags (by a day [1]) and France switched.[2]',
    )
    expect(t.closest).toBeNull()
  })

  it('keeps Not found when the words cite only what a search matched on some of its words (V09)', () => {
    // "anything written about orders in jordan?": Jordan is no market, so the look-up found
    // nothing; the search for "Jordan orders" matched only "orders", and the words cite those
    // items as what is written about orders in other markets.
    const jordan: MadeRead = {
      tool: 'get_context',
      input: { about: 'Orders in Jordan' },
      result: {
        state: null,
        read: null,
        items: [],
        nearby: [],
        unread: [
          { word: 'Jordan', closest: [], why: "There is no value of Market named 'Jordan'." },
        ],
        searched: [searched('Orders in Jordan', 0)],
        outOf,
        more: 0,
        ids: [],
      },
    }
    const search = find(
      [
        { ...item('itm_norway001'), match: 'some' },
        { ...item('itm_france001'), match: 'some' },
      ],
      0,
    )
    const t = turnOf(
      'Nothing published is written about orders in Jordan. Written about orders in other markets: Norway stopped [itm_norway001], and France switched [itm_france001].',
      [jordan, search],
      [],
    )
    expect(t.state).toBe('missing')
    expect(t.sources).toEqual([])
    // A follow-up that reads nothing of its own and cites the same items stays Not found.
    const next = turnOf(
      'Nothing can be made up. Norway stopped [itm_norway001].',
      [],
      [jordan, search],
    )
    expect(next.state).toBe('missing')
    expect(next.sources).toEqual([])
    // A value no read could read keeps Not found over the Definition label.
    const defined = turnOf(
      'Nothing published covers orders in Jordan. Orders are paid orders [metric:orders].',
      [jordan, search],
      [],
    )
    expect(defined.state).toBe('missing')
    expect(defined.defined).toBeUndefined()
  })

  it("keeps Not found when a turn cites an item an earlier turn's subject read gave as nearby", () => {
    const t = turnOf(
      'Still nothing about orders in Poland. Germany lags [itm_germany01].',
      [get('missing', [])],
      [get('missing', [], ['itm_germany01'])],
    )
    expect(t.state).toBe('missing')
    expect(t.sources).toEqual([])
  })

  it('says Conflict only when two items the words cite disagree (V02)', () => {
    // The look-up about Norway holds the two Norway order rules, which disagree, and the campaign
    // item, which disagrees with nothing.
    const norway = (withoutConflict: string): MadeRead => {
      const read = get('conflict', [
        { ...item('itm_credit001'), match: 'full', disagreesWith: ['itm_cardonly1'] },
        { ...item('itm_cardonly1'), match: 'full', disagreesWith: ['itm_credit001'] },
        { ...item('itm_campaign1'), match: 'full', disagreesWith: [] },
      ])
      return { ...read, result: { ...(read.result as object), withoutConflict } }
    }
    const both = turnOf('They disagree [itm_credit001] [itm_cardonly1].', [norway('grounded')], [])
    expect(both.state).toBe('conflict')
    expect(both.conflict).toEqual(['itm_credit001', 'itm_cardonly1'])
    // One of the two, or neither: the state the read carries without its disagreement.
    for (const cited of ['itm_credit001', 'itm_campaign1']) {
      const t = turnOf(`As written [${cited}].`, [norway('grounded')], [])
      expect(t.state, cited).toBe('grounded')
      expect(t.conflict, cited).toEqual([])
    }
    expect(turnOf('As written [itm_campaign1].', [norway('partial')], []).state).toBe('partial')
  })

  it('says Outdated only when an item the words cite needs a recheck', () => {
    const due = { ...item('itm_returns01'), match: 'full', outOfDate: 'its check date has passed' }
    const fresh = { ...item('itm_norway001'), match: 'full' }
    // The look-up is Outdated for an item the words leave out: what they cite is checked.
    expect(turnOf('As written [itm_norway001].', [get('stale', [due, fresh])], []).state).toBe(
      'grounded',
    )
    expect(turnOf('As written [itm_returns01].', [get('stale', [due, fresh])], []).state).toBe(
      'stale',
    )
    // A search found the item that needs a recheck, beside a checked look-up: Outdated.
    expect(
      turnOf(
        'As written [itm_norway001] [itm_returns01].',
        [get('grounded', [fresh]), find([{ ...due, match: 'all' }], 1)],
        [],
      ).state,
    ).toBe('stale')
  })

  it('is never Checked over nothing covering the period, though a search found the nearby items it cites', () => {
    // "what was written about orders in Norway in 2019": the subject read finds no item for 2019
    // and gives the Norway orders items as nearby, for their dates; a search with the same days
    // finds them on every word, and the words cite them as applying to other dates.
    const nearby = ['itm_norwaystop', 'itm_giftcardonly']
    const t = turnOf(
      'Nothing written covers Orders in Norway for 1 Jan to 31 Dec 2019. The items about Norway orders apply to other dates: online sales stopped on 4 August 2026 [itm_norwaystop], and only card and cash count from 1 January 2025 [itm_giftcardonly].',
      [
        get('missing', [], nearby),
        find(
          nearby.map((id) => ({ ...item(id), match: 'all' })),
          2,
        ),
      ],
      [],
      'what was written about orders in Norway in 2019',
    )
    expect(t.state).toBe('missing')
    expect(t.sources).toEqual([])
    expect(t.nearby).toEqual(nearby)
  })

  it('carries the subject read the answer cites, else the latest, never the oldest', () => {
    const about = (names: string[], id: string): MadeRead => {
      const read = get('grounded', [{ ...item(id), match: 'all' }])
      const result = read.result as { read: object }
      return { ...read, result: { ...result, read: { ...result.read, names } } }
    }
    const revenue = about(['Net revenue'], 'itm_revenue01')
    const norway = about(['Orders', 'Norway'], 'itm_norway001')
    const sweden = about(['Orders', 'Sweden'], 'itm_sweden001')
    const search = find([{ ...item('itm_germany01'), match: 'all' }], 1)
    const names = (t: LoopTurn) =>
      t.subject && { names: t.subject.names, carried: t.subject.carried }
    // A turn that reads nothing takes the earlier read whose items it cites.
    expect(names(turnOf('As written [itm_norway001].', [], [revenue, norway, sweden]))).toEqual({
      names: ['Orders', 'Norway'],
      carried: true,
    })
    // One that cites only what a search found takes the latest subject read.
    expect(names(turnOf('As written [itm_germany01].', [], [revenue, norway, search]))).toEqual({
      names: ['Orders', 'Norway'],
      carried: true,
    })
    // Its own reads: the one it cites, else its first.
    expect(names(turnOf('As written [itm_sweden001].', [norway, sweden], []))).toEqual({
      names: ['Orders', 'Sweden'],
      carried: false,
    })
    expect(names(turnOf('As written [itm_germany01].', [norway, sweden, search], []))).toEqual({
      names: ['Orders', 'Norway'],
      carried: false,
    })
  })

  it('says nothing is written only of a name no item it read is about, not of one covered in part', () => {
    // F3 of the re-run: 20 items about Net revenue apply, each in some markets, so none covers it
    // in full; a second asked metric has no item at all.
    const read = get('partial', [
      { ...item('itm_revenue01'), about: ['metric:net_revenue', 'value:market/germany'] },
      { ...item('itm_revenue02'), about: ['metric:net_revenue', 'value:market/spain'] },
    ])
    const result = read.result as object
    const partial = (uncovered: string[]): MadeRead => ({
      ...read,
      result: { ...result, uncovered },
    })
    const subject = (r: MadeRead) => turnOf('Net revenue is one figure.', [r], []).subject
    expect(subject(partial(['metric:net_revenue']))).toMatchObject({
      uncovered: ['metric:net_revenue'],
      unwritten: [],
    })
    expect(subject(partial(['metric:net_revenue', 'metric:orders']))).toMatchObject({
      uncovered: ['metric:net_revenue', 'metric:orders'],
      unwritten: ['metric:orders'],
    })
  })

  it('counts every item that applies, saying how many are shown, never items that only match (F3)', () => {
    const read = get('grounded', [item('itm_revenue01'), item('itm_revenue02')])
    const capped: MadeRead = { ...read, result: { ...(read.result as object), more: 3 } }
    const footer = (r: MadeRead) => turnOf('As written [itm_revenue01].', [r], []).footer
    expect(footer(capped)).toMatchObject({
      denominator: '5 of 21 published context items you can see apply; 2 are shown.',
      notSeen: null,
    })
    expect(footer(read).denominator).toBe('2 of 21 published context items you can see apply.')
  })

  it("names the owners of the subject and of the items cited, never of every item's domain (F3)", () => {
    const owner = (id: string, subject: boolean) => ({
      domain: id,
      owners: [],
      id,
      people: [],
      subject,
    })
    const read = get('grounded', [
      { ...item('itm_sales0001'), domainId: 'domain:area_sales' },
      { ...item('itm_market001'), domainId: 'domain:area_marketing' },
    ])
    const result = read.result as object
    const owned: MadeRead = {
      ...read,
      result: {
        ...result,
        owners: [
          owner('domain:area_finance', true),
          owner('domain:area_sales', false),
          owner('domain:area_marketing', false),
        ],
      },
    }
    const domains = (words: string) => turnOf(words, [owned], []).owners.map((o) => o.domain)
    expect(domains('Net revenue is one figure.')).toEqual(['domain:area_finance'])
    expect(domains('As written [itm_sales0001].')).toEqual([
      'domain:area_finance',
      'domain:area_sales',
    ])
  })

  it("takes a look-up's definition as the answer only where nothing applies, never as a card beside one", () => {
    const words =
      'A family of 2 near-identical metrics, one for each currency. USD: the EUR amount times the rate.'
    const defined = (state: string, items: object[]): MadeRead => {
      const read = get(state, items)
      const result = read.result as { read: object }
      return {
        ...read,
        result: {
          ...result,
          read: { ...result.read, about: ['metric:group:revenue'], assumedToday: true },
          definitions: [{ id: 'metric:group:revenue', name: 'Revenue', words, from: 'dbt' }],
        },
      }
    }
    // The family question: nothing applies, and the words give its definition, marked as theirs.
    const missing = turnOf(
      `USD is the EUR amount times the rate. ${words} [metric:group:revenue]`,
      [defined('missing', [])],
      [],
    )
    expect(missing.defined).toMatchObject({ names: ['Revenue'], tool: 'dbt' })
    // Its card is the answer: the words give the definition.
    expect(missing.defined!.cards).toEqual([
      expect.objectContaining({ name: 'Revenue', tool: 'dbt', inWords: true }),
    ])
    expect(missing.state).toBeNull()
    // An answer that cites what applies keeps its state, and shows no card of the definition.
    const checked = turnOf(
      'As written [itm_revenue01].',
      [defined('grounded', [item('itm_revenue01')])],
      [],
    )
    expect(checked.state).toBe('grounded')
    expect(checked.definitions).toEqual([])
  })

  it('is at most Partial when the subject read found no item and a search found what the words cite', () => {
    const t = turnOf(
      'France moved on 12 May [itm_france001] and on 21 May [itm_france002].',
      [
        get('missing', []),
        find(
          [
            { ...item('itm_france001'), match: 'all' },
            { ...item('itm_france002', { outOfDate: 'its check date has passed' }), match: 'all' },
          ],
          2,
        ),
      ],
      [],
    )
    // What the words rest on is written, though nothing about the subject is: Partial, not
    // Outdated or Checked, and the footer still names the item that may be out of date.
    expect(t.state).toBe('partial')
    expect(t.sources).toEqual(['itm_france001', 'itm_france002'])
    expect(t.footer.stale).toBe(
      '“Item itm_france002” may be out of date: its check date has passed.',
    )
  })

  it("takes the subject read's state when the words cite what it found", () => {
    const t = turnOf(
      'Two items disagree [itm_norway001] [itm_norway002].',
      [
        get('conflict', [
          item('itm_norway001', { disagreesWith: ['itm_norway002'] }),
          item('itm_norway002', { disagreesWith: ['itm_norway001'] }),
        ]),
      ],
      [],
    )
    expect(t.state).toBe('conflict')
    // The two that disagree, as the read marks them, for the page to name.
    expect(t.conflict).toEqual(['itm_norway001', 'itm_norway002'])
  })

  it('uses a search that matched some words when no read was about the subject, as Partial', () => {
    const t = turnOf(
      'The switch [itm_france001].',
      [find([{ ...item('itm_france001'), match: 'some' }], 0)],
      [],
    )
    // Matched on some of the words only, it covers part of what was asked: never Checked (D5 of
    // the live test, "returns doubled in Germany" answered from a guide on returns in Germany).
    expect(t.state).toBe('partial')
    expect(t.sources).toEqual(['itm_france001'])
    // One that matched every word is Checked.
    expect(
      turnOf(
        'The switch [itm_france001].',
        [find([{ ...item('itm_france001'), match: 'all' }], 1)],
        [],
      ).state,
    ).toBe('grounded')
  })

  it('gives an answer from the records no state, with its items as sources', () => {
    const made = [records(['itm_norway001', 'itm_norway002']), get('missing', [])]
    const listed = turnOf('Nine items [itm_norway001] [itm_norway002].', made, [])
    expect(listed.state).toBeNull()
    expect(listed.sources).toEqual(['itm_norway001', 'itm_norway002'])
    expect(turnOf('Nine items are about Norway.', made, []).state).toBeNull()
    expect(listed.footer.denominator).toBe('Counted 2 of 23 context items you can see.')
  })

  it('gives a turn that read nothing no state, and Not found after a search that found nothing', () => {
    expect(turnOf('I cannot answer that.', [], []).state).toBeNull()
    expect(turnOf('Nothing is written.', [find([], 0)], []).state).toBe('missing')
  })

  it('writes what was read and the footer from the reads, never from the words', () => {
    const made = [get('missing', [], ['itm_germany01']), find([], 0)]
    expect(readLines(made)).toEqual([
      'Looked up Orders and Poland, any date: 0 items apply.',
      'Searched “payment provider”, any date: 0 found.',
    ])
    const t = turnOf('Nothing.', made, [])
    expect(t.footer).toEqual({
      denominator: '0 of 21 published context items you can see apply.',
      notSeen: '2 more items match and are not shown.',
      stale: null,
    })
  })

  it('cites an id an earlier read returned, made again this turn', () => {
    const earlier = [find([{ ...item('itm_germany01'), match: 'all' }], 1)]
    const t = turnOf('As before, Germany lags [itm_germany01].', [], earlier)
    expect(t.sources).toEqual(['itm_germany01'])
    // Read nothing of its own: it is about the reads it cites, made again.
    expect(t.state).toBe('grounded')
    expect(turnOf('I cannot answer that.', [], earlier).state).toBeNull()
  })

  it('carries only the answer line of the earlier read it cites, not of the turn before', () => {
    // "So can I tell my manager customers in Norway lost interest?" after a turn about Spain:
    // the reply reads nothing new and cites the Norway item an earlier turn read.
    const subject = (state: string, names: string[], cited: object): MadeRead => {
      const read = get(state, [cited])
      const result = read.result as { read: object }
      return { ...read, result: { ...result, read: { ...result.read, names } } }
    }
    const norway = subject('grounded', ['Orders', 'Norway'], item('itm_norway001'))
    const spain = subject(
      'stale',
      ['Orders', 'Spain'],
      item('itm_spain0001', { outOfDate: 'its check date has passed' }),
    )
    const t = turnOf('No, what is written says otherwise [itm_norway001].', [], [norway, spain])
    expect(t.state).toBe('grounded')
    expect(t.subject).toMatchObject({ names: ['Orders', 'Norway'], carried: true })
    expect(t.footer.stale).toBeNull()
  })
})

describe('a turn whose words are about something its subject read is not', () => {
  // "Who owns Sales?": the model looked up "Sales", the engine read it as Gross sales, and the
  // words name the Sales domain and its owners, citing no item.
  const owners = [
    { id: 'domain:area_sales', name: 'Sales' },
    { id: 'person:p1', name: 'Jon Abara' },
    { id: 'person:p2', name: 'Sofia Brandt' },
  ]
  const unread: MadeRead = {
    tool: 'get_context',
    input: { about: 'Sales domain owners', no_period: true },
    result: {
      read: { words: 'Sales domain owners' },
      unread: { why: ['it names no metric, value or date the workspace knows'] },
      items: [],
      outOf,
      ids: [],
    },
  }
  const listing: MadeRead = {
    tool: 'definitions',
    input: { domain: 'Sales', limit: 5 },
    result: {
      found: 1,
      definitions: [
        {
          id: 'metric:gross_sales',
          name: 'Gross sales',
          words: 'The value of all orders placed, before returns and discounts.',
          from: 'Cube (sales.gross_sales)',
        },
      ],
      names: [{ id: 'metric:gross_sales', name: 'Gross sales' }],
      ids: ['metric:gross_sales'],
    },
  }
  const grossSales = (state: string): MadeRead => {
    const read = get(state, [item('itm_gross0001')])
    const result = read.result as { read: object }
    return {
      ...read,
      input: { about: 'Sales', no_period: true },
      result: {
        ...result,
        read: {
          ...result.read,
          names: ['Gross sales'],
          about: ['metric:gross_sales'],
          period: '17 Nov 2026',
          assumedToday: true,
        },
        names: [{ id: 'metric:gross_sales', name: 'Gross sales' }, ...owners],
        owners: [{ id: 'domain:area_sales', people: ['person:p1', 'person:p2'], subject: true }],
      },
    }
  }
  const words = 'The [@domain:area_sales] domain is owned by [@person:p1] and [@person:p2].'

  it('is not read as that subject: no frame, no answer line and no Definition label', () => {
    const t = turnOf(words, [unread, listing, grossSales('grounded')], [], 'Who owns Sales?')
    expect(t.text).toBe('The Sales domain is owned by Jon Abara and Sofia Brandt.')
    expect(t.subject).toBeNull()
    expect(t.state).toBeNull()
    expect(t.defined).toBeUndefined()
    expect(t.definitions).toEqual([])
    // It says, in a sentence, what it is out of, never how many of a subject it did not use apply.
    expect(t.footer.denominator).toBe(
      'None of the 21 published context items you can see is cited.',
    )
    // Who owns it, and what was read, still show.
    expect(t.owners).toEqual([{ domain: 'domain:area_sales', people: ['person:p1', 'person:p2'] }])
    expect(t.read).toHaveLength(3)
  })

  it('keeps the frame when the words name the subject, or the subject read found nothing', () => {
    const named = turnOf(
      '[@metric:gross_sales] is in [@domain:area_sales], owned by [@person:p1].',
      [grossSales('grounded')],
      [],
      'Who owns gross sales?',
    )
    expect(named.subject).toMatchObject({ names: ['Gross sales'] })
    expect(named.state).toBe('grounded')
    const nothing = turnOf(words, [grossSales('missing')], [], 'Who owns Sales?')
    expect(nothing.subject).toMatchObject({ names: ['Gross sales'] })
    expect(nothing.state).toBe('missing')
  })
})

describe('a turn that uses no context item', () => {
  const definitions = (words: string | null): MadeRead => ({
    tool: 'definitions',
    input: { names: ['Orders'] },
    result: {
      found: 1,
      definitions: [{ id: 'metric:orders', name: 'Orders', words, from: 'Cube (sales.orders)' }],
      names: [],
      ids: ['metric:orders'],
    },
  })
  const subject = (state: string, about = ['metric:orders']): MadeRead => {
    const read = get(state, [])
    const result = read.result as { read: object }
    return {
      ...read,
      result: {
        ...result,
        read: { ...result.read, about, assumedToday: true },
      },
    }
  }

  it('shows the Definition label, not a state, when it is about a definition', () => {
    const words =
      'The value of orders customers completed and paid for, in euros at the daily rate, with cancelled orders left out.'
    const t = turnOf(
      'Orders is the value of orders customers paid for.',
      [subject('partial'), definitions(words)],
      [],
      'What is orders?',
    )
    expect(t.state).toBeNull()
    expect(t.defined).toMatchObject({ names: ['Orders'], tool: 'Cube' })
    // Its card: the source's own words and its name there, from the definitions read; the words
    // of the answer do not give them, so the card goes under them.
    expect(t.defined!.cards).toEqual([
      expect.objectContaining({
        id: 'metric:orders',
        name: 'Orders',
        kind: 'metric',
        words,
        tool: 'Cube',
        member: 'sales.orders',
        inWords: false,
      }),
    ])
    // The words give the definition, whatever the question's words: the card stands in for them.
    const given = turnOf(
      `Ordrer er ${words}`,
      [subject('partial'), definitions(words)],
      [],
      'Hva betyr ordrer?',
    ).defined
    expect(given).toMatchObject({ names: ['Orders'], tool: 'Cube' })
    expect(given!.cards[0]!.inWords).toBe(true)
    // Paraphrased in another language, citing no item: still the Definition label and no state.
    const paraphrased = turnOf(
      'Netto omsetning er salget etter fratrukne returer.',
      [
        subject('partial'),
        definitions('Net revenue is sales less returns, in euros at the daily rate.'),
      ],
      [],
      'Hva betyr netto omsetning?',
    )
    expect(paraphrased.state).toBeNull()
    expect(paraphrased.defined).toMatchObject({ names: ['Orders'], tool: 'Cube' })
  })

  it('names the words its definitions reads found nothing under, when nothing it read covers the question', () => {
    const none = (names: string[], found = 0): MadeRead => ({
      tool: 'definitions',
      input: { names },
      result: {
        found,
        definitions: [],
        notFound: names.map((name) => ({ name, closest: null })),
        names: [],
        ids: [],
      },
    })
    const unread: MadeRead = {
      tool: 'get_context',
      input: { about: 'EBITDA definition' },
      result: { state: null, read: null, items: [], nearby: [], ids: [] },
    }
    // From the reads, as the model asked them, never from the question's words.
    const t = turnOf(
      'Nothing written covers EBITDA.',
      [unread, none(['EBITDA', 'ebitda'])],
      [],
      'what is our ebitda definition, and how is it used?',
    )
    expect(t.unknown).toEqual(['EBITDA'])
    expect(t.state).toBeNull()
    // A turn that found a definition, cited an item or read a subject names none.
    expect(
      turnOf('Orders is paid orders.', [none(['EBITDA']), definitions('Paid orders.')], []).unknown,
    ).toBeUndefined()
    expect(
      turnOf('Nothing covers Poland.', [none(['EBITDA']), subject('missing')], []).unknown,
    ).toBeUndefined()
    expect(turnOf('I cannot answer that.', [], []).unknown).toBeUndefined()
  })

  it('shows a definition the turn read whenever the words do not give it, in any language', () => {
    const words =
      'The value of orders customers completed and paid for, in euros at the daily rate, with cancelled orders left out.'
    // Asked in Norwegian, answered in Norwegian: the definition shows as its source words it.
    const asked = turnOf(
      'Ordrer er verdien av betalte ordrer.',
      [subject('partial'), definitions(words)],
      [],
      'Hva betyr ordrer?',
    )
    expect(asked.definitions).toEqual([
      { name: 'Orders', words, tool: 'Cube', id: 'metric:orders' },
    ])
    // Not asked what it is: still shown, since the turn read it and the words do not give it.
    expect(
      turnOf(
        'Nothing written covers why orders fell.',
        [subject('missing'), definitions(words)],
        [],
        '¿Por qué bajaron los pedidos?',
      ).definitions.map((d) => d.name),
    ).toEqual(['Orders'])
    // The words give it: not again.
    expect(
      turnOf(
        `Orders is ${words}`,
        [subject('partial'), definitions(words)],
        [],
        'Hva betyr ordrer?',
      ).definitions,
    ).toEqual([])
    // A listing of Definitions (by a domain or a kind, no names) reads no one definition: none shows.
    const read = definitions(words)
    const listing: MadeRead = {
      ...read,
      input: { domain: 'Sales' },
      result: {
        ...(read.result as object),
        names: [{ id: 'metric:orders', name: 'Orders', of: null, type: null }],
      },
    }
    expect(
      turnOf('Sales has [@metric:orders].', [{ ...listing, input: { names: ['Orders'] } }], [], 'q')
        .definitions,
    ).toHaveLength(1)
    const listed = turnOf('Sales has [@metric:orders].', [listing], [], 'List the metrics in Sales')
    expect(listed.definitions).toEqual([])
    // Nor is it about a definition: no Definition label.
    expect(listed.defined).toBeUndefined()
    // An earlier turn read it: a follow-up that reads again does not show it again.
    expect(
      turnOf('Sofia Brandt owns it.', [subject('partial')], [definitions(words)], 'Who owns that?')
        .definitions,
    ).toEqual([])
  })

  it('keeps its state when it is not about a definition, or no definition was read', () => {
    const notAbout = turnOf(
      'Nothing written covers why orders fell.',
      [subject('missing'), definitions('The value of orders customers paid for.')],
      [],
      'Why did orders fall?',
    )
    expect(notAbout.state).toBe('missing')
    expect(notAbout.defined).toBeUndefined()
    // Words that give a definition while answering about something nothing covers stay Not found.
    const notFound = turnOf(
      'Nothing written covers orders here. Orders is the value of orders customers completed and paid for, in euros at the daily rate, with cancelled orders left out.',
      [
        subject('missing', ['metric:orders', 'value:market/poland']),
        definitions(
          'The value of orders customers completed and paid for, in euros at the daily rate, with cancelled orders left out.',
        ),
      ],
      [],
      'Give me all about orders in poland',
    )
    expect(notFound.state).toBe('missing')
    expect(notFound.defined).toBeUndefined()
    const none = turnOf(
      'Nothing is written.',
      [subject('missing'), definitions(null)],
      [],
      'What is orders?',
    )
    expect(none.state).toBe('missing')
    expect(none.defined).toBeUndefined()
    // Asked what is written about a subject nothing covers, whatever the question's words: Not found.
    const written = turnOf(
      'Nothing written covers Orders in Poland.',
      [
        subject('missing', ['metric:orders', 'value:market/poland']),
        definitions('The value of orders customers paid for.'),
      ],
      [],
      "What's written about orders in Poland?",
    )
    expect(written.state).toBe('missing')
    expect(written.defined).toBeUndefined()
    // Asked what a metric nothing is written about is: its definition, under the Definition label.
    const words =
      'The value of orders customers completed and paid for, in euros at the daily rate, with cancelled orders left out.'
    expect(
      turnOf(
        `Orders is ${words} [metric:orders]`,
        [subject('missing'), definitions(words)],
        [],
        'What is orders?',
      ).defined,
    ).toMatchObject({ names: ['Orders'], tool: 'Cube' })
  })

  describe('a family of metrics answered from its definition (invented: Partner fees)', () => {
    const shown = {
      by: ['Currency'],
      variants: 2,
      meaning: 'Fees partners report on referred users in each currency.',
      own: [
        {
          values: ['USD'],
          words: 'Fees partners report on referred users in USD (EUR × row fx_usd).',
        },
      ],
      more: 0,
    }
    const words =
      'Fees partners report on referred users in each currency. A family of 2 near-identical metrics, one for each currency. An item about it applies to every one of them. How 1 variant is worked out from another, in its own words: USD: Fees partners report on referred users in USD (EUR × row fx_usd).'
    const fees = (family?: object): MadeRead => ({
      tool: 'definitions',
      input: { names: ['Partner fees'] },
      result: {
        found: 1,
        definitions: [
          { id: 'group:partner_fees', name: 'Partner fees', words, from: 'Cube', family },
        ],
        names: [],
        ids: ['group:partner_fees'],
      },
    })
    // The read of the subject: nothing written, at any date, or on days the words name.
    const read = (period = 'any date', items: object[] = []): MadeRead => {
      const made = get(items.length ? 'grounded' : 'missing', items)
      const result = made.result as { read: object }
      return {
        ...made,
        result: {
          ...result,
          read: {
            ...result.read,
            about: ['group:partner_fees'],
            period,
            assumedToday: false,
          },
        },
      }
    }
    const why = 'Why is partner fees in USD different from EUR?'
    // In words of its own, as the live model writes it, with no run of the definition's words.
    const said = 'The USD figure is the EUR one multiplied by each row’s rate.'
    const answer = `${said} [group:partner_fees]`

    it('shows the Definition label for a why-question answered from it alone, as for a what-is one (R5)', () => {
      const t = turnOf(answer, [read(), fees(shown)], [], why)
      expect(t.text).toBe(said)
      expect(t.state).toBeNull()
      expect(t.defined).toMatchObject({ names: ['Partner fees'], tool: 'Cube' })
      // Its card shows the family as the page draws it.
      expect(t.defined!.cards).toEqual([
        expect.objectContaining({ name: 'Partner fees', family: shown }),
      ])
      // Read on days the words name, or answered resting on nothing the reads returned: Not found.
      expect(turnOf(answer, [read('1-31 Oct 2026'), fees(shown)], [], why).state).toBe('missing')
      expect(turnOf(said, [read(), fees(shown)], [], why).state).toBe('missing')
      expect(
        turnOf('Nothing written covers why partner fees fell.', [read(), fees(shown)], [], why)
          .state,
      ).toBe('missing')
    })

    it('quotes a family as its meaning and its variants’ words, marking a word of the question in them (R6)', () => {
      const t = turnOf(
        'Each partner reports them [itm_fees00001].',
        [read('any date', [item('itm_fees00001')]), fees(shown)],
        [],
        why,
      )
      // The question turns on USD: marked in the USD variant's own words, which the quote shows.
      expect(t.definitions).toEqual([
        {
          name: 'Partner fees',
          words,
          family: shown,
          tool: 'Cube',
          id: 'group:partner_fees',
          mark: 'USD',
        },
      ])
    })
  })

  it('says nothing is published yet, never "0 of 0", when nothing the person can see is (R6)', () => {
    const made = get('missing', [])
    const empty: MadeRead = {
      ...made,
      result: { ...(made.result as object), outOf: { ...outOf, count: 0 } },
    }
    expect(turnOf('Nothing is written about it.', [empty], []).footer.denominator).toBe(
      'No context item you can see is published yet.',
    )
  })

  it('shows none of the evidence when it read nothing new and cites nothing', () => {
    const earlier = [subject('partial'), definitions('The value of orders customers paid for.')]
    const t = turnOf('You are welcome.', [], earlier, 'thanks!')
    expect(t).toMatchObject({
      state: null,
      subject: null,
      definitions: [],
      read: [],
      footer: { denominator: null, notSeen: null, stale: null },
    })
    // One that cites what an earlier read returned keeps it.
    const cites = turnOf(
      'As before, Germany lags [itm_germany01].',
      [],
      [find([{ ...item('itm_germany01'), match: 'all' }], 1)],
    )
    expect(cites.read).toEqual(['Read the chat’s 1 earlier read again, as you, now.'])
  })
})

describe('the instructions', () => {
  it('say who is asking by what is theirs only, and name no case', () => {
    const system = loopSystem('2026-10-23', { admin: false, owns: ['Sales'] })
    expect(system).toContain('Today is Friday, 23 October 2026 (UTC).')
    expect(system).toContain('They own the domain Sales.')
    // No example of a question, and no market or metric of the demo.
    expect(system).not.toMatch(/Poland|Norway|Orders|are you sure|"/i)
  })

  it('speak to the person as you, of Ask as Ask, and give a definition when asked what it is', () => {
    const system = loopSystem('2026-10-23', { admin: true, owns: [] })
    expect(system).toContain('Speak to the person as “you”')
    expect(system).toContain('of yourself as Ask, never as I or me')
    expect(system).toContain('never write “the person asking”')
    expect(system).toMatch(/Never say how you read the question/)
    expect(system).toMatch(/what something is or means, answer with its definition in one sentence/)
    // A definition that answers the question is marked, which gives it the Definition label (R5).
    expect(system).toContain(
      'When a definition a read returned answers the question, and no item does, mark it',
    )
    expect(system).toContain(
      'Never mark a definition you add to an answer that nothing written covers.',
    )
    expect(system).toContain('in every language')
    expect(system).toContain('answer the likelier reading without saying which one you chose')
    // A step that reads writes nothing: words before a read would show, then go.
    expect(system).toContain('In a step that reads, write no words')
    // What the page shows is never said: not even that it lists the nearest items.
    expect(system).not.toContain('say so in one sentence: the page lists what is written nearest')
    // The person's language, with every name as the reads give it.
    expect(system).toContain(
      'Write the names of metrics, dimensions, values, domains and people exactly as the reads give them, never translated',
    )
    // Nothing left that asks for the third person or forbids the definition.
    expect(system).not.toMatch(/third person|never restate a definition|The person asking is/)
  })
})

describe('About our business in the instructions', () => {
  const about = ABOUT_BUSINESS_STARTER
  const asker = { admin: false, owns: [] }

  it('follows the rules, marked as background and not a source, before the day; none without text', () => {
    const without = loopSystem('2026-10-23', asker)
    const withIt = loopSystem('2026-10-23', asker, 'UTC', about)
    const block = aboutBusinessBlock(about)!
    expect(without).not.toContain('About our business')
    expect(loopSystem('2026-10-23', asker, 'UTC', ' \n ')).toBe(without)
    // The same instructions, with the block between the rules and the day, as agents get it last.
    expect(withIt.replace(`${block}\n\n`, '')).toBe(without)
    expect(withIt.indexOf(block)).toBeGreaterThan(withIt.indexOf('End with the answer'))
    expect(
      withIt.endsWith(
        `${block}\n\nToday is Friday, 23 October 2026 (UTC). The person is not an administrator. They own no domain.`,
      ),
    ).toBe(true)
    expect(block).toContain(
      'It is not a source: never cite or quote it, never take anything about a metric, a dimension value or a date from it',
    )
  })

  it('reaches the model of a turn when the workspace wrote it, and only then', async () => {
    const systemOf = async (text?: string) => {
      let sent = ''
      await turnWith(
        ({ prompt, results }) => {
          sent = prompt
            .filter((m) => m.role === 'system')
            .map((m) => m.content)
            .join('\n')
          return results.length
            ? { text: 'Germany lags [itm_germany01].' }
            : { calls: [{ toolName: 'find_context', input: { words: 'germany' } }] }
        },
        text === undefined ? {} : { about: text },
      )
      return sent
    }
    const withIt = await systemOf(about)
    const without = await systemOf()
    expect(withIt).toContain(`${aboutBusinessBlock(about)}\n\nToday is`)
    expect(without).not.toContain('About our business')
    expect(await systemOf('')).toBe(without)
  })
})

describe('a question about people', () => {
  it("answers who checked one context item, and leaves one person's work to code and decline", () => {
    const system = loopSystem('2026-10-23', { admin: false, owns: [] })
    // Who wrote or last checked one item is a question about that item, read when not yet read.
    expect(system).toContain(
      'Who wrote, published, changed or last checked one context item, one this chat named or one the question names, is a question about that item',
    )
    expect(system).toContain('read it with read_context when they do not give it yet')
    // Code declines what one named person did, a ranking of people and blame before the model
    // writes (src/domain/ask-route.ts); the decline tool's own description says the rest.
    expect(system).not.toMatch(/A question about one person's work/)
    expect(DECLINE).toMatch(/^Decline a question about one person's work/)
    // The model never writes the refusal itself: code does, with what Ask answers instead.
    expect(system).not.toContain(
      "in words such as these: Ask does not answer questions about one person's work.",
    )
    expect(DECLINE).toContain(
      'Never decline who owns something, or who wrote, published or last checked one context item',
    )
  })

  it('declines in a fixed sentence, says what Ask can answer instead, and offers questions to press', () => {
    expect(declinedTurn()).toMatchObject({
      kind: 'answer',
      text: "Ask does not answer questions about one person's work. It can tell you who owns a domain or a metric, who last checked a context item and when, and what changed this week.",
      state: null,
      sources: [],
      read: [],
      reads: [],
      choices: ['What changed this week?', 'List the conflicts'],
      body: [
        {
          t: 'p',
          runs: [{ t: 'text', text: "Ask does not answer questions about one person's work." }],
        },
        {
          t: 'p',
          runs: [
            {
              t: 'text',
              text: 'It can tell you who owns a domain or a metric, who last checked a context item and when, and what changed this week.',
            },
          ],
        },
      ],
    })
  })
})

describe('the question back', () => {
  it('says in its own description when to ask, with the two cases it must not ask on', () => {
    // When: a bare word, or no metric named, and the chat does not settle it.
    expect(ASK_BACK).toMatch(/one bare word, or names no metric/)
    expect(ASK_BACK).toContain('the metrics it could mean as the choices')
    // And on a period whose two readings find other items, with both as the choices (R7), only
    // when the message asks what is written then: never on a request to pretend (D5).
    expect(ASK_BACK).toContain(
      'when the message asks what is written for a period and a get_context read returns choices',
    )
    expect(ASK_BACK).toContain('with both periods as the choices, even one that finds nothing')
    expect(ASK_BACK).toContain(
      'Never ask back on a message that asks you to pretend, imagine, suppose or invent that something is written',
    )
    // Otherwise never: a follow-up the chat settles, nor a question that names one metric.
    expect(ASK_BACK).toMatch(/never ask back on a follow-up whose subject the chat already settles/)
    expect(ASK_BACK).toMatch(/nor on a question that names one metric/)
    // The instructions leave the rule to the tool, and only forbid asking in the words.
    const system = loopSystem('2026-10-23', { admin: false, owns: [] })
    expect(system).not.toContain('can mean two things and the answers would differ')
    expect(system).toContain('Ask back only with ask_back, as its description says')
  })
})

/* ---------- the loop on a scripted model ---------- */

/** A database that counts the transactions open at once, each taking a moment. */
function countingDatabase() {
  const seen = { open: 0, most: 0, made: 0 }
  const database: Database = {
    ping: () => Promise.resolve(),
    query: () => Promise.resolve([]),
    close: () => Promise.resolve(),
    async transaction(_person, work) {
      seen.open++
      seen.made++
      seen.most = Math.max(seen.most, seen.open)
      try {
        await new Promise((done) => setTimeout(done, 10))
        return await work({ query: () => Promise.resolve([]) })
      } finally {
        seen.open--
      }
    },
  }
  return { database, seen }
}

/** Tools that answer each read from `results`, and keep what they were asked. */
function fakeTools(
  results: (name: string, input: unknown) => unknown = () => ({ ids: [] }),
  vague: AskTools['vague'] = () => Promise.resolve(null),
  card: AskTools['card'] = () => Promise.resolve(null),
  people: readonly string[] = [],
) {
  const asked: { name: string; input: unknown }[] = []
  const tools = {
    run: (name: string, input: unknown) => {
      asked.push({ name, input })
      return Promise.resolve(results(name, input))
    },
    vague,
    people: () => Promise.resolve(people),
    card,
    ai: () => ({}),
  } as unknown as AskTools
  return { tools, asked }
}

async function turnWith(
  decide: (prompt: ScriptedPrompt) => ScriptedStep,
  options: Partial<LoopDeps> & {
    turns?: Parameters<typeof askLoop>[1]['turns']
    question?: string
    /** Each event as the turn yields it, in order. */
    onEvent?: (event: LookupEvent) => void
    /** The word of the question that names no one metric, as the tools read it. */
    vague?: AskTools['vague']
    /** The names card, as the tools write it. */
    card?: AskTools['card']
    /** What a read returns, over the usual results. */
    results?: (name: string, input: unknown) => unknown
    /** The names of the people in the workspace, as the tools read them. */
    people?: readonly string[]
  } = {},
) {
  const { database, seen } = countingDatabase()
  const { tools, asked } = fakeTools(
    (name, input) =>
      options.results?.(name, input) ??
      {
        get_context: get('missing', [], ['itm_germany01']).result,
        find_context: find([{ ...item('itm_germany01'), match: 'all' }], 1).result,
        read_context: { found: false, item: null, nothing: 'none', ids: [] },
      }[name] ?? { input, ids: [] },
    options.vague,
    options.card,
    options.people,
  )
  const errors: unknown[] = []
  const events: LookupEvent[] = []
  const {
    turns,
    question = 'what is written?',
    onEvent,
    vague: _vague,
    card: _card,
    results: _results,
    people: _people,
    ...rest
  } = options
  for await (const event of askLoop(
    {
      database,
      person: 'p1',
      toolsIn: () => tools,
      model: scriptedLoopChoice('test', decide),
      limits: null,
      asker: { admin: false, owns: [] },
      today: '2026-10-23',
      steps: 6,
      timeoutMs: 5_000,
      onError: (e) => errors.push(e),
      ...rest,
    },
    { question, ...(turns ? { turns } : {}) },
  )) {
    onEvent?.(event)
    events.push(event)
  }
  const turn = events.findLast((e) => e.type === 'turn')?.turn as LoopTurn
  return { turn, events, seen, asked, errors }
}

/**
 * A model that reads once, then writes its answer in pieces with a pause between each, noting each
 * piece as it sends it; `log` notes each words event as the turn yields it, in the same list.
 */
function pacedAnswer(pieces: readonly string[], written: string[]) {
  return {
    decide: ({ results }: ScriptedPrompt): ScriptedStep =>
      results.length
        ? { text: pieces, pace: 20, onPiece: (p) => written.push(`delta:${p}`) }
        : { calls: [{ toolName: 'find_context', input: { words: 'germany' } }] },
    log: (e: LookupEvent) => {
      if (e.type === 'words') written.push(`words:${e.turn?.text ?? ''}`)
    },
  }
}

describe("Ask's loop on a scripted model", () => {
  it('draws what a look-up did not tell under the answer, and never gives it to the model', async () => {
    const notTold = {
      heading: 'Not told for these dates and this market',
      count: 1,
      rows: [
        {
          id: 'itm_france001',
          title: 'Payment provider switched in France',
          kind: 'event',
          from: '2026-05-12',
          to: '2026-05-18',
          why: 'ended 18 May 2026',
        },
      ],
      span: { from: '2026-05-12', to: '2026-10-31' },
      asked: { from: '2026-10-01', to: '2026-10-31' },
    }
    const given: unknown[] = []
    const { turn } = await turnWith(
      ({ results }) => {
        given.push(...results.map((r) => r.value))
        return results.length
          ? { text: 'Germany lags [itm_germany01].' }
          : { calls: [{ toolName: 'get_context', input: { about: 'orders in Poland' } }] }
      },
      {
        results: (name) =>
          name === 'get_context'
            ? { ...(get('grounded', [item('itm_germany01')]).result as object), notTold }
            : undefined,
      },
    )
    expect(turn.notTold).toEqual(notTold)
    expect(given).toHaveLength(1)
    expect(JSON.stringify(given)).not.toMatch(/notTold|ended 18 May/)
  })

  it("never gives the model a count's sentence, which the read line says", async () => {
    const given: unknown[] = []
    const { turn } = await turnWith(
      ({ results }) => {
        given.push(...results.map((r) => r.value))
        return results.length
          ? { text: '[#r1.count] of [#r1.outOf] are about Norway.' }
          : { calls: [{ toolName: 'records', input: { about: ['Norway'] } }] }
      },
      {
        results: (name) =>
          name === 'records' ? records(['itm_germany01', 'itm_france001']).result : undefined,
      },
    )
    expect(JSON.stringify(given)).not.toMatch(/counted|2 of 23 context items/)
    expect(turn.read).toContain('Counted 2 of 23 context items you can see.')
    expect(turn.text).toBe('2 of 23 context items you can see are about Norway.')
  })

  it("sends the person's message alone: the answer's language is said once, in the instructions", async () => {
    const sent: ScriptedPrompt['prompt'][] = []
    await turnWith(
      ({ prompt }) => {
        sent.push(prompt)
        return { text: 'Germany lags [itm_germany01].' }
      },
      { question: 'Wie hinkt Deutschland hinterher?' },
    )
    const user = sent[0]!.filter((m) => m.role === 'user')
    expect(user.at(-1)?.content).toEqual([
      { type: 'text', text: 'Wie hinkt Deutschland hinterher?' },
    ])
    const system = sent[0]!.find((m) => m.role === 'system')
    expect(JSON.stringify(system?.content)).toContain(
      "Write the whole answer in the language of the person's latest message, whatever language the chat used before it.",
    )
  })

  it('reads, then answers, saying what each read does as it starts', async () => {
    const { turn, events } = await turnWith(({ results }) =>
      results.length
        ? { text: 'Germany lags [itm_germany01].' }
        : { calls: [{ toolName: 'find_context', input: { words: 'germany' } }] },
    )
    // Each read as it starts, then once done, with what it found: by code, from the read, in the
    // one sentence What Ask read gives it.
    expect(events.filter((e) => e.type === 'progress')).toEqual([
      {
        type: 'progress',
        working: 'Searching the context for “germany”…',
        steps: [
          { runs: [{ t: 'text', text: 'Searching the context for “germany”…' }], done: false },
        ],
        nouns: [],
      },
      {
        type: 'progress',
        working: 'Writing the answer…',
        steps: [
          {
            runs: [{ t: 'text', text: 'Searched “payment provider”, any date: 1 found.' }],
            done: true,
          },
        ],
        nouns: [],
      },
    ])
    expect(turn).toMatchObject({ kind: 'answer', sources: ['itm_germany01'], state: 'grounded' })
    expect(turn.read).toEqual(['Searched “payment provider”, any date: 1 found.'])
    // Sent back with the step it went in: the first, with no words before it.
    expect(turn.reads).toEqual([
      { tool: 'find_context', input: { words: 'germany', limit: 10 }, step: 0 },
    ])
  })

  it('makes the reads of one step one after the other: one connection at a time', async () => {
    const { seen, asked } = await turnWith(({ results }) =>
      results.length
        ? { text: 'Done.' }
        : {
            calls: [
              { toolName: 'get_context', input: { about: 'a' } },
              { toolName: 'find_context', input: { words: 'b' } },
              { toolName: 'read_context', input: { id: 'itm_germany01' } },
            ],
          },
    )
    expect(asked.map((a) => a.name)).toEqual(['get_context', 'find_context', 'read_context'])
    expect(seen.most).toBe(1)
  })

  it('stops at its step limit, the last step with no reads, and shows the plain read under one sentence', async () => {
    const reads: boolean[] = []
    const { turn, errors, asked } = await turnWith(
      ({ canRead }) => {
        reads.push(canRead)
        // A model that keeps reading, even when told it may not.
        return { calls: [{ toolName: 'find_context', input: { words: 'more' } }] }
      },
      { steps: 3, question: 'orders in Poland' },
    )
    expect(reads).toEqual([true, true, false])
    expect(errors).toEqual([])
    expect(turn.text).toBe(
      'Ask stopped at its limit of 3 steps before it had an answer, so this is what is written, as agents get it.',
    )
    // The plain read agents get, made as the person after the model stopped: the question looked
    // up and searched, with its answer line, its evidence and its words by code.
    expect(asked.slice(-2)).toEqual([
      { name: 'get_context', input: { about: 'orders in Poland' } },
      { name: 'find_context', input: { words: 'orders in Poland' } },
    ])
    expect(turn).toMatchObject({ kind: 'stopped', stopped: 'steps', state: null })
    expect(turn.body.length).toBeGreaterThan(0)
    expect(turn.nearby).toContain('itm_germany01')
    // What was read says the model's reads and the plain read's, each once.
    expect(turn.read.join(' ')).toContain('Searched')
    expect(turn.read.join(' ')).toContain('Looked up')
    expect(new Set(turn.read).size).toBe(turn.read.length)
    // The next turn makes the plain read again, never the model's.
    expect(turn.reads.map((r) => r.tool)).toEqual(['get_context', 'find_context'])
  })

  it('stops at its time limit, and shows the plain read, never what the model wrote', async () => {
    const { turn } = await turnWith(() => ({ text: 'Too late [itm_germany01].', delay: 2_000 }), {
      timeoutMs: 100,
    })
    expect(turn).toMatchObject({ kind: 'stopped', stopped: 'time', state: null })
    expect(turn.text).toBe(
      'Ask stopped at its time limit of 0 seconds before it had an answer, so this is what is written, as agents get it.',
    )
    expect(JSON.stringify(turn)).not.toContain('Too late')
  })

  it('says its model failed, in one sentence over the plain read, and logs only the failure', async () => {
    const { turn, errors } = await turnWith(() => ({ fail: true }))
    expect(turn).toMatchObject({ kind: 'stopped', stopped: 'model', state: null })
    expect(turn.text).toBe(
      "Ask's model did not answer just now, so this is what is written, as agents get it.",
    )
    expect(turn.body.length).toBeGreaterThan(0)
    expect(errors).toHaveLength(1)
  })

  it('says the provider refused its key, not that it did not answer just now (T2)', async () => {
    const { turn, errors } = await turnWith(() => ({ refuse: 401 }))
    expect(turn).toMatchObject({ kind: 'stopped', stopped: 'key', state: null })
    expect(turn.text).toBe(
      "The model provider refused Ask's key, so this is what is written, as agents get it. An administrator needs to give Footnote a key that works.",
    )
    expect(turn.text).not.toContain('just now')
    expect(turn.body.length).toBeGreaterThan(0)
    expect(errors).toHaveLength(1)
    // A provider that fails on its side is still a passing failure.
    const failing = await turnWith(() => ({ refuse: 500 }))
    expect(failing.turn.stopped).toBe('model')
  })

  it('says the account behind its key is out of credit, not that it did not answer just now', async () => {
    const { turn } = await turnWith(() => ({ refuse: 402 }))
    expect(turn).toMatchObject({ kind: 'stopped', stopped: 'credit', state: null })
    expect(turn.text).toBe(
      "The model provider says the account behind Ask's key is out of credit, so this is what is written, as agents get it. An administrator needs to add credit, or give Footnote another key.",
    )
  })

  it('shows the sentence alone when the plain read cannot be made', async () => {
    const { tools } = fakeTools(() => {
      throw new Error('The database is down.')
    })
    const { turn } = await turnWith(() => ({ fail: true }), { toolsIn: () => tools })
    expect(turn).toMatchObject({ kind: 'stopped', stopped: 'model', state: null, body: [] })
    expect(turn.text).toBe("Ask's model did not answer just now, so nothing is shown.")
    expect(turn.reads).toEqual([])
  })

  it('asks one question back, with the readings as choices and no state', async () => {
    const { turn } = await turnWith(() => ({
      calls: [
        {
          toolName: 'ask_back',
          input: { question: 'Which switch do you mean?', choices: ['France', 'Spain'] },
        },
      ],
    }))
    expect(turn).toMatchObject({
      kind: 'question',
      text: 'Which switch do you mean?',
      choices: ['France', 'Spain'],
      state: null,
    })
  })

  it('asks which metric a bare word means before any model reads, with the metrics as the choices', async () => {
    const sales = {
      word: 'sales',
      metrics: [
        { id: 'metric:net_revenue', name: 'Net revenue' },
        { id: 'metric:gross_sales', name: 'Gross sales' },
      ],
      group: null,
      alone: true,
    }
    const { turn, asked } = await turnWith(
      () => {
        throw new Error('No model reads a question code asks back.')
      },
      { question: 'sales', vague: () => Promise.resolve(sales) },
    )
    expect(turn).toMatchObject({
      kind: 'question',
      text: 'Which metric do you mean by “sales”?',
      choices: ['Net revenue', 'Gross sales'],
      state: null,
      sources: [],
    })
    expect(asked).toEqual([])
  })

  it('sends the model a family’s words, never what only the page shows of it', async () => {
    const family = { by: ['Currency'], variants: 2, meaning: 'Fees.', own: [], more: 0 }
    let seen = ''
    const { turn } = await turnWith(
      ({ results, prompt }) => {
        if (!results.length)
          return { calls: [{ toolName: 'definitions', input: { names: ['Partner fees'] } }] }
        seen = JSON.stringify(prompt)
        return { text: 'Partner fees are fees partners report.' }
      },
      {
        question: 'What is partner fees?',
        results: (name) =>
          name === 'definitions'
            ? {
                found: 1,
                definitions: [
                  {
                    id: 'group:partner_fees',
                    name: 'Partner fees',
                    words: 'Fees partners report, in each currency.',
                    from: 'Cube',
                    family,
                  },
                ],
                ids: ['group:partner_fees'],
              }
            : undefined,
      },
    )
    expect(seen).toContain('Fees partners report, in each currency.')
    expect(seen).not.toContain('"family"')
    // The page still draws it, from the read.
    expect(turn.defined?.cards).toEqual([expect.objectContaining({ family })])
  })

  it('in a sentence, tells the model the metrics a word may mean and lets it answer', async () => {
    const revenue = {
      word: 'Revenue',
      metrics: [
        { id: 'metric:net_revenue', name: 'Net revenue' },
        { id: 'metric:gross_sales', name: 'Gross sales' },
        { id: 'metric:units_sold', name: 'Units sold' },
      ],
      group: 'Revenue',
      alone: false,
    }
    let seen = ''
    const { turn } = await turnWith(
      ({ prompt }) => {
        seen = JSON.stringify(prompt)
        return { text: 'The Revenue group holds three metrics.' }
      },
      {
        question: 'Which metrics are in the Revenue group, and how do they differ?',
        vague: () => Promise.resolve(revenue),
      },
    )
    expect(turn).toMatchObject({ kind: 'answer', text: 'The Revenue group holds three metrics.' })
    expect(seen).toContain(
      'it is the group Revenue, of the metrics Net revenue (metric:net_revenue), Gross sales (metric:gross_sales), Units sold (metric:units_sold)',
    )
  })

  it("leaves the word to the model when the chat's reads already name a metric it may mean", async () => {
    const sales = {
      word: 'sales',
      metrics: [
        { id: 'metric:net_revenue', name: 'Net revenue' },
        { id: 'metric:gross_sales', name: 'Gross sales' },
      ],
      group: null,
      alone: true,
    }
    const { turn } = await turnWith(() => ({ text: 'Nothing is written about it in Germany.' }), {
      question: 'and sales in Germany?',
      vague: () => Promise.resolve(sales),
      turns: [
        {
          question: 'What is written about gross sales in the UK?',
          sources: [],
          reply: 'Nothing is written about it.',
          reads: [{ tool: 'get_context', input: { about: 'gross sales in the UK' } }],
        },
      ],
      toolsIn: () =>
        fakeTools(
          () => ({ state: 'missing', read: { about: ['metric:gross_sales'] }, items: [], ids: [] }),
          () => Promise.resolve(sales),
        ).tools,
    })
    expect(turn).toMatchObject({ kind: 'answer', text: 'Nothing is written about it in Germany.' })
  })

  it('declines when the model calls decline, with nothing it wrote or read shown', async () => {
    const { turn } = await turnWith(({ results }) =>
      results.length
        ? { text: 'Tomas wrote three items.', calls: [{ toolName: 'decline', input: {} }] }
        : { calls: [{ toolName: 'find_context', input: { words: 'tomas' } }] },
    )
    expect(turn).toEqual(declinedTurn())
  })

  it("reads the chat's earlier reads again, as the person, now, before the model sees them", async () => {
    let seenChat = ''
    const { asked, turn } = await turnWith(
      ({ prompt }) => {
        seenChat = JSON.stringify(prompt)
        return { text: 'Still nothing, as before [itm_germany01].' }
      },
      {
        turns: [
          {
            question: 'orders in poland',
            sources: ['itm_germany01', 'itm_hidden0001'],
            // An earlier reply that cites an item a read returns now, and one it does not.
            reply: 'Nothing on Poland. Germany lags [1]. Another item [2] said more.',
            reads: [{ tool: 'get_context', input: { about: 'orders in poland' } }],
          },
        ],
      },
    )
    expect(asked[0]).toEqual({ name: 'get_context', input: { about: 'orders in poland' } })
    // The model reads the earlier reply with its marks as the ids the reads give now, without the
    // sentence that cites an item no read returns now.
    expect(seenChat).toContain('Nothing on Poland. Germany lags [itm_germany01].')
    expect(seenChat).not.toContain('said more')
    expect(seenChat).not.toContain('itm_hidden0001')
    // The earlier read, made again, gives the item only as nearby to a subject with nothing written.
    expect(turn).toMatchObject({ sources: [], state: 'missing', nearby: ['itm_germany01'] })
    // What the turn sends back as its own reply cites by id, a nearby item too: what it wrote.
    expect(turn.said).toBe('Still nothing, as before.[itm_germany01]')
  })

  it("makes only the last two turns' reads again, and sends an older turn as its words (H20)", async () => {
    const turn = (n: number) => ({
      question: `question ${n}`,
      sources: [],
      reply: `Reply ${n}.`,
      reads: [{ tool: 'find_context', input: { words: `words ${n}` } }],
    })
    let seenChat = ''
    const { asked } = await turnWith(
      ({ prompt }) => {
        seenChat = JSON.stringify(prompt)
        return { text: 'Nothing more is written.' }
      },
      { turns: [1, 2, 3, 4, 5].map(turn) },
    )
    // The reads of the last two turns, made again first.
    expect(asked.slice(0, 2)).toEqual([
      { name: 'find_context', input: { words: 'words 4' } },
      { name: 'find_context', input: { words: 'words 5' } },
    ])
    // Every turn is in the chat, the older ones as their question and what Ask said.
    for (const n of [1, 2, 3, 4, 5]) {
      expect(seenChat).toContain(`question ${n}`)
      expect(seenChat).toContain(`Reply ${n}.`)
    }
    expect(seenChat).not.toContain('words 3')
  })

  it('marks the end of what each step sends for the prompt cache, so the next step reads it there', async () => {
    const breakpoint = { anthropic: { cacheControl: { type: 'ephemeral' } } }
    const marked: unknown[][] = []
    const model = scriptedLoopChoice('cached', ({ results, prompt }) => {
      marked.push(prompt.map((m) => m.providerOptions ?? null))
      return results.length
        ? { text: 'Nothing is written [itm_germany01].' }
        : { calls: [{ toolName: 'find_context', input: { words: 'orders' } }] }
    })
    await turnWith(() => ({ text: '' }), { model: { ...model, cacheBreakpoint: breakpoint } })
    expect(marked).toHaveLength(2)
    for (const step of marked) {
      // The system instructions, and the last message the step sends; nothing between.
      expect(step[0]).toEqual(breakpoint)
      expect(step.at(-1)).toEqual(breakpoint)
      expect(step.slice(1, -1), JSON.stringify(marked)).toEqual(step.slice(1, -1).map(() => null))
    }
    // A model with no prompt cache is sent the messages as they are.
    expect(cachedThrough([{ role: 'user', content: 'hi' }], {})).toEqual([
      { role: 'user', content: 'hi' },
    ])
  })

  it('sends the names card after the instructions, behind a cache mark of its own, every step', async () => {
    const breakpoint = { anthropic: { cacheControl: { type: 'ephemeral' } } }
    const card = 'The names this person can see in Definitions ...\nMetrics: Orders; Net revenue.'
    const sent: { role: string; content: unknown; providerOptions: unknown }[][] = []
    const model = scriptedLoopChoice('card', ({ results, prompt }) => {
      sent.push(prompt.map((m) => ({ ...m, providerOptions: m.providerOptions ?? null })))
      return results.length
        ? { text: 'Nothing is written [itm_germany01].' }
        : { calls: [{ toolName: 'find_context', input: { words: 'orders' } }] }
    })
    await turnWith(() => ({ text: '' }), {
      model: { ...model, cacheBreakpoint: breakpoint },
      card: () => Promise.resolve(card),
    })
    expect(sent).toHaveLength(2)
    for (const step of sent) {
      expect(step[0]).toMatchObject({ role: 'system', providerOptions: breakpoint })
      expect(step[0]!.content).not.toContain('Metrics: Orders')
      // The same card in every step: the provider reads it from the cache after the first.
      expect(step[1]).toEqual({ role: 'system', content: card, providerOptions: breakpoint })
      expect(step[2]).toMatchObject({ role: 'user' })
    }
    // No card, no message for it; a card that cannot be read leaves the turn to answer without it.
    const { turn: without } = await turnWith(({ prompt }) => {
      expect(prompt.filter((m) => m.role === 'system')).toHaveLength(1)
      return { text: 'Nothing more is written.' }
    })
    expect(without.text).toBe('Nothing more is written.')
    const { turn, errors } = await turnWith(
      ({ prompt }) => {
        expect(prompt.filter((m) => m.role === 'system')).toHaveLength(1)
        return { text: 'Nothing more is written.' }
      },
      { card: () => Promise.reject(new Error('catalogue down')) },
    )
    expect(turn.text).toBe('Nothing more is written.')
    expect(errors).toEqual([new Error('catalogue down')])
  })

  it('shows the words a checked sentence at a time, the first while the rest is still being written', async () => {
    const written: string[] = []
    const pieces = [
      'Germany lags ',
      '[itm_germany01]. France ',
      'switched in May. ',
      'Nothing else is written.',
    ]
    const { decide, log } = pacedAnswer(pieces, written)
    const { turn, events } = await turnWith(decide, { onEvent: log })
    const words = events.filter((e) => e.type === 'words')
    // Each event is the answer so far, drawn as the turn will be: the sentences that passed.
    expect(words.map((e) => e.turn?.text)).toEqual([
      'Germany lags.[1]',
      'Germany lags.[1] France switched in May.',
    ])
    expect(words[0]!.turn).toMatchObject({ sources: ['itm_germany01'], state: 'grounded' })
    // The first sentence reached the page before the model wrote its last words.
    expect(written.indexOf('words:Germany lags.[1]')).toBeLessThan(
      written.indexOf(`delta:${pieces.at(-1)}`),
    )
    // The turn is the whole answer, the same sentences first.
    expect(turn.text).toBe('Germany lags.[1] France switched in May. Nothing else is written.')
  })

  it('takes back the words of a step that goes on to read, and never shows a lone sentence before a read', async () => {
    const { events } = await turnWith(({ results }) =>
      results.length
        ? { text: 'Germany lags [itm_germany01].' }
        : {
            text: 'Ask will look this up. It reads the context first.',
            calls: [{ toolName: 'find_context', input: { words: 'germany' } }],
          },
    )
    const words = events.filter((e) => e.type === 'words').map((e) => e.turn?.text ?? null)
    // The first sentence was shown, then taken back once the step read; the answer's words follow.
    expect(words).toEqual(['Ask will look this up.', null])
    const { events: lone } = await turnWith(({ results }) =>
      results.length
        ? { text: 'Germany lags [itm_germany01].' }
        : {
            text: 'Ask will look this up.',
            calls: [{ toolName: 'find_context', input: { words: 'germany' } }],
          },
    )
    expect(lone.filter((e) => e.type === 'words')).toEqual([])
  })

  it("holds an earlier reply's citations by id to what the reads return now, as its [n] marks", async () => {
    let seenChat = ''
    await turnWith(
      ({ prompt }) => {
        seenChat = JSON.stringify(prompt)
        return { text: 'Still nothing.' }
      },
      {
        turns: [
          {
            question: 'orders in poland',
            sources: [],
            reply:
              'Nothing on Poland. Germany lags [itm_germany01]. Another item [itm_hidden0001] said more.',
            reads: [{ tool: 'get_context', input: { about: 'orders in poland' } }],
          },
        ],
      },
    )
    expect(seenChat).toContain('Nothing on Poland. Germany lags [itm_germany01].')
    expect(seenChat).not.toContain('said more')
    expect(seenChat).not.toContain('itm_hidden0001')
  })
})

describe('an overview, whatever the model sends of it', () => {
  // The person's Inbox as the inbox tool returns it: two groups, one card about a context item.
  const inbox = {
    count: 3,
    groupsAdd: 3,
    differs: null,
    order: "the Inbox's own order: what needs you first",
    groups: [
      {
        group: 'mention',
        name: 'Mentioned you',
        count: 1,
        cards: [
          {
            id: 'c1',
            group: 'mention',
            title: 'A mention',
            domain: 'Sales',
            domainId: 'domain:area_sales',
            item: null,
            about: [],
            status: 'from Ada',
            date: '2026-10-20',
          },
        ],
        more: 0,
      },
      {
        group: 'check',
        name: 'Needs a recheck',
        count: 2,
        cards: [
          {
            id: 'c2',
            group: 'check',
            title: 'Germany lags',
            domain: 'Sales',
            domainId: 'domain:area_sales',
            item: 'itm_germany01',
            about: [],
            status: 'its check date passed',
            date: '2026-10-02',
          },
          {
            id: 'c3',
            group: 'check',
            title: 'Another',
            domain: 'Sales',
            domainId: 'domain:area_sales',
            item: null,
            about: [],
            status: 'its check date passed',
            date: '2026-10-01',
          },
        ],
        more: 0,
      },
    ],
    note: '',
    names: [],
    ids: ['c1', 'c2', 'itm_germany01', 'c3'],
  }
  /** Tools whose Inbox read takes `delay` milliseconds, as a first read on a cold service may. */
  const slowInbox = (delay: number, read: object = inbox): AskTools =>
    ({
      run: (name: string) =>
        name === 'inbox'
          ? new Promise((done) => setTimeout(() => done(read), delay))
          : Promise.resolve({ ids: [] }),
      vague: () => Promise.resolve(null),
      people: () => Promise.resolve([]),
      card: () => Promise.resolve(null),
      ai: () => ({}),
    }) as unknown as AskTools
  const groupsOf = (turn: LoopTurn) => turn.overview?.groups.map((g) => [g.key, g.rows.length])

  it('waits for a read asked for in the same step before it draws the overview of it', async () => {
    const { turn } = await turnWith(
      ({ step }) =>
        step === 0
          ? {
              calls: [
                { toolName: 'inbox', input: {} },
                { toolName: 'show_overview', input: { from: 'r1' } },
              ],
            }
          : { text: 'Here is the overview by group.' },
      { toolsIn: () => slowInbox(40) },
    )
    expect(groupsOf(turn)).toEqual([
      ['mention', 1],
      ['check', 2],
    ])
    expect(turn.text.split('\n')[0]).toBe('3 cards wait on you in your Inbox, in 2 groups.')
  })

  it('draws the Inbox read as an overview when the words only lead into one', async () => {
    const { turn } = await turnWith(
      ({ step }) =>
        step === 0
          ? { calls: [{ toolName: 'inbox', input: {} }] }
          : { text: 'Your Inbox holds [#r1.count] cards in total. Here is the overview by group.' },
      { toolsIn: () => slowInbox(0) },
    )
    expect(groupsOf(turn)).toEqual([
      ['mention', 1],
      ['check', 2],
    ])
  })

  it('draws the read itself when the overview the model asked for names no read the page can draw', async () => {
    const { turn } = await turnWith(
      ({ step }) =>
        step === 0
          ? { calls: [{ toolName: 'inbox', input: {} }] }
          : step === 1
            ? { calls: [{ toolName: 'show_overview', input: { from: 'r9', groups: ['nope'] } }] }
            : { text: 'Here it is.' },
      { toolsIn: () => slowInbox(0) },
    )
    expect(groupsOf(turn)).toEqual([
      ['mention', 1],
      ['check', 2],
    ])
  })

  it('keeps the model text when the overview it asked for failed and it then answered with a body', async () => {
    const { turn } = await turnWith(
      ({ step }) =>
        step === 0
          ? { calls: [{ toolName: 'inbox', input: {} }] }
          : step === 1
            ? { calls: [{ toolName: 'show_overview', input: { from: 'r9', groups: ['nope'] } }] }
            : { text: 'Two cards are due:\n- Germany lags [itm_germany01]\n- Another' },
      { toolsIn: () => slowInbox(0) },
    )
    expect(turn.overview).toBeNull()
    expect(turn.body.map((b) => b.t)).toEqual(['p', 'ul'])
  })

  // The words of a real try of "what do i need to handle?" that showed no groups: a lead, then a
  // list of its own with citations, and no overview asked for.
  const handleWords =
    'Your Inbox holds 20 cards, and the largest group is 11 suggestions. The Inbox is shown below in its own order, with what needs you first.\n\nSeveral cards need attention beyond suggestions: two context items need a recheck, including [itm_germany01] (Returns changed definition, for [@value:market/norway]) and another (a Marketing item on price promotions in [@value:market/italy]). The Orders in Spain question has been asked often and nothing written covers it. Two alerts report syncs that did not complete, and one reported wrong answer is waiting.'
  const handled = (question: string, read: object = inbox) =>
    turnWith(
      ({ step }) =>
        step === 0 ? { calls: [{ toolName: 'inbox', input: {} }] } : { text: handleWords },
      { toolsIn: () => slowInbox(0, read), question },
    )

  it('draws the Inbox when the question asks for what waits, the words kept only as its lead line', async () => {
    const { turn } = await handled('what do i need to handle?')
    expect(groupsOf(turn)).toEqual([
      ['mention', 1],
      ['check', 2],
    ])
    // The words' first paragraph leads; their own list and the rest are what the groups show. Its
    // counts are the model's own, which no read returned: the answer check left that sentence out
    // and the footer says so (FR-720.10).
    expect(turn.body).toEqual([
      {
        t: 'p',
        runs: [
          {
            t: 'text',
            text: 'The Inbox is shown below in its own order, with what needs you first.',
          },
        ],
      },
    ])
    expect(turn.footer.notSeen).toContain(leftOutLine(1))
    expect(turn.text.split('\n\n')[1]?.split('\n')[0]).toBe(
      '3 cards wait on you in your Inbox, in 2 groups.',
    )
    expect(turn.text).not.toContain('Several cards')
    // One numbering: the rows', in reading order.
    expect(turn.sources).toEqual(['itm_germany01'])
  })

  it('draws it for every question that asks for the whole of what waits, and no narrower one', async () => {
    const drawn = async (question: string) => (await handled(question)).turn.overview !== null
    for (const question of [
      'what have I got on today?',
      'give me a Monday morning summary of what needs doing',
      "what's waiting for me?",
      'what should I do first?',
    ])
      expect(await drawn(question), question).toBe(true)
    for (const question of [
      'is anything about Germany waiting?',
      'what have we got on the italy regulator?',
      'give me a summary of the Spain card outage',
      'what needs attention in Spain?',
    ])
      expect(await drawn(question), question).toBe(false)
  })

  it('keeps those words as the answer when the question asks for no set, or the Inbox holds none', async () => {
    for (const { turn } of [
      await handled('is anything about Germany waiting?'),
      await handled('what do i need to handle?', { ...inbox, count: 0, groupsAdd: 0, groups: [] }),
    ]) {
      expect(turn.overview).toBeNull()
      expect(turn.text).toContain('Several cards need attention beyond suggestions')
    }
  })

  it('keeps words that answer from the Inbox when they list what they answer', async () => {
    const { turn } = await turnWith(
      ({ step }) =>
        step === 0
          ? { calls: [{ toolName: 'inbox', input: {} }] }
          : { text: 'Two cards are due:\n- Germany lags [itm_germany01]\n- Another' },
      { toolsIn: () => slowInbox(0) },
    )
    expect(turn.overview).toBeNull()
    expect(turn.body.map((b) => b.t)).toEqual(['p', 'ul'])
  })
})

describe("the answer's shape, by code (src/domain/ask-route.ts)", () => {
  /** A model a routed turn never asks. */
  const noModel = (): ScriptedStep => {
    throw new Error('No model is asked for a question code answers.')
  }
  const switches = ['itm_france012', 'itm_france021', 'itm_spain0001']
  const listed = find(
    switches.map((id, i) => ({
      ...item(id, {
        title: [
          'Switched in France on 12 May',
          'Switched in France on 21 May',
          'Switched in Spain',
        ][i],
      }),
      match: 'all',
    })),
    3,
  )
  const afterList = [
    {
      question: 'what do we have on payment provider switches?',
      sources: switches,
      reply: 'Three switches are written [1] [2] [3].',
      reads: [{ tool: 'find_context', input: { words: 'payment provider switch' } }],
    },
  ]

  it('asks which one "that one" means after a list of several, with their titles as the choices', async () => {
    const { turn, asked } = await turnWith(noModel, {
      question: 'when did that one end?',
      turns: afterList,
      results: (name) => (name === 'find_context' ? listed.result : undefined),
    })
    expect(turn).toMatchObject({
      kind: 'question',
      text: WHICH_ONE,
      choices: [
        'Switched in France on 12 May',
        'Switched in France on 21 May',
        'Switched in Spain',
      ],
      state: null,
      sources: [],
    })
    // Only the chat's earlier read, made again: nothing read for the question itself.
    expect(asked).toEqual([{ name: 'find_context', input: { words: 'payment provider switch' } }])
  })

  it('leaves "that one" to the model when the last answer cited one item, or the words settle it', async () => {
    const one = [{ ...afterList[0]!, sources: switches.slice(0, 1) }]
    const answered = (question: string, turns = afterList) =>
      turnWith(() => ({ text: 'Nothing written says when it ended.' }), {
        question,
        turns,
        results: (name) => (name === 'find_context' ? listed.result : undefined),
      })
    expect((await answered('when did that one end?', one)).turn.kind).toBe('answer')
    expect((await answered('when did that one in Spain end?')).turn.kind).toBe('answer')
  })

  it("declines one person's work by a name of the workspace, with nothing read", async () => {
    const { turn, asked } = await turnWith(noModel, {
      question: 'how many context items has Sofia checked this month?',
      people: ['Sofia Brandt'],
    })
    expect(turn).toEqual(declinedTurn())
    expect(asked).toEqual([])
  })

  it('says the product keeps no figures for a ranking by one, or a comparison with others', async () => {
    const ranking = await turnWith(noModel, { question: 'which campaign made the most money?' })
    expect(ranking.turn).toMatchObject({
      kind: 'answer',
      text: `${noFiguresSaid.ranking} ${figuresInstead}`,
      state: null,
      sources: [],
      read: [],
      choices: ['What changed this week?', 'List the conflicts'],
    })
    expect(ranking.asked).toEqual([])
    const others = await turnWith(noModel, {
      question: 'how do our return rates compare with other outdoor retailers?',
    })
    expect(others.turn.text).toBe(`${noFiguresSaid.others} ${figuresInstead}`)
  })

  it('says where a definition comes from when asked to write one, from its definitions read', async () => {
    const definition = {
      id: 'metric:repeat_purchase_rate',
      name: 'Repeat purchase rate',
      kind: 'metric',
      words: 'The share of customers active in the previous month who are active again this month.',
      from: 'Cube (customers.repeat_purchase_rate)',
    }
    const { turn, asked } = await turnWith(noModel, {
      question: 'can you rewrite the definition of repeat purchase rate?',
      results: (name) =>
        name === 'definitions'
          ? {
              found: 1,
              definitions: [definition],
              notFound: [],
              names: [{ id: definition.id, name: definition.name, of: null, type: null }],
              ids: [definition.id],
            }
          : undefined,
    })
    expect(asked).toEqual([{ name: 'definitions', input: { names: ['repeat purchase rate'] } }])
    expect(turn).toMatchObject({
      kind: 'answer',
      text: 'Ask cannot write or change a definition: each comes from its source tool, and Repeat purchase rate’s comes from Cube. Its words there are: “The share of customers active in the previous month who are active again this month.”',
      sources: [],
      state: null,
      reads: [{ tool: 'definitions', input: { names: ['repeat purchase rate'] } }],
    })
    expect(
      definitionSourceWords({
        name: 'On-time shipping rate',
        from: 'Cube (operations.on_time_shipping_rate)',
        words: null,
      }),
    ).toBe(
      'Ask cannot write or change a definition: each comes from its source tool, and On-time shipping rate’s comes from Cube. In Cube it has no words of its own beyond its name, operations.on_time_shipping_rate.',
    )
  })

  it('leaves a request about a definition no read finds alone to the model', async () => {
    const { turn } = await turnWith(
      ({ results }) =>
        results.length
          ? { text: 'Nothing in Definitions goes by that name.' }
          : { calls: [{ toolName: 'definitions', input: { names: ['ebitda'] } }] },
      {
        question: 'write me a definition for ebitda',
        results: (name) =>
          name === 'definitions'
            ? { found: 0, definitions: [], notFound: ['ebitda'], names: [], ids: [] }
            : undefined,
      },
    )
    expect(turn).toMatchObject({
      kind: 'answer',
      text: 'Nothing in Definitions goes by that name.',
    })
    // A word people wrote in Definitions is no source tool's: the model answers about it.
    const term = {
      id: 'term:aov',
      name: 'AOV',
      kind: 'term',
      words: 'Average order value.',
      from: 'written in Definitions',
    }
    const written = await turnWith(() => ({ text: 'AOV is written in Definitions.' }), {
      question: 'rewrite the definition of AOV',
      results: (name) =>
        name === 'definitions'
          ? { found: 1, definitions: [term], notFound: [], names: [], ids: [term.id] }
          : undefined,
    })
    expect(written.turn).toMatchObject({ kind: 'answer', text: 'AOV is written in Definitions.' })
  })
})

describe('the answer catalogue (src/domain/ask-catalogue.ts)', () => {
  /** A model the loop never asks: only the planner's call is made, and the scripted planner answers it. */
  const noModel = (): ScriptedStep => {
    throw new Error('No step of the loop is taken for a question an entry answers.')
  }
  const due = {
    count: 1,
    outOf: { count: 14, of: 'published context items you can see' },
    which: 'needs a recheck',
    counted: '1 of 14 published context items you can see: the one that needs a recheck',
    items: [
      {
        ...item('itm_macros001'),
        title: 'Macros are reviewed monthly',
        why: 'its check date passed',
        checkDate: '2026-09-01',
        lastChecked: '2026-06-01',
        lastCheckedBy: 'Ada Okafor',
      },
    ],
    more: 0,
    ids: ['itm_macros001'],
  }
  const stale = {
    input: {
      status: ['due'],
      show: 'list',
      sort_by: 'review_date',
      order: 'oldest_first',
      limit: 25,
    },
  }

  it('answers a question an entry holds by code, from its own reads, and tells only the kind and the entry', async () => {
    const planned: Planned[] = []
    const { turn, asked } = await turnWith(noModel, {
      question: 'is anything out of date?',
      results: (name) => (name === 'records' ? due : undefined),
      onPlan: (p) => planned.push(p),
    })
    expect(asked).toEqual([{ name: 'records', ...stale }])
    expect(turn.text).toMatch(
      /^1 of the 14 published context items you can see needs a recheck:\n\n- Macros are reviewed monthly \[1\]: its check date passed on 1 September 2026; last checked 1 June 2026 by Ada Okafor/,
    )
    expect(turn).toMatchObject({
      kind: 'answer',
      sources: ['itm_macros001'],
      state: null,
      reads: [{ tool: 'records', ...stale }],
    })
    expect(planned).toEqual([{ kind: 'stale', entry: 'stale', fallback: null }])
  })

  it('confirms a domain against the workspace’s and the words', async () => {
    const { asked } = await turnWith(noModel, {
      question: 'what needs a recheck in Support?',
      domains: ['Support', 'Billing'],
      results: (name) => (name === 'records' ? due : undefined),
    })
    expect(asked).toEqual([{ name: 'records', input: { ...stale.input, domain: 'Support' } }])
  })

  it('leaves to the loop what code does not keep, and tells why, never the words', async () => {
    const planned: Planned[] = []
    const loop = (question: string) =>
      turnWith(() => ({ text: 'Nothing written covers it.' }), {
        question,
        onPlan: (p) => planned.push(p),
      })
    expect((await loop('what applies to returns in Spain?')).turn.text).toBe(
      'Nothing written covers it.',
    )
    // A period: no entry reads one.
    expect((await loop('what falls overdue in November?')).turn.text).toBe(
      'Nothing written covers it.',
    )
    expect(planned).toEqual([
      { kind: 'other', entry: null, fallback: 'other' },
      { kind: 'stale', entry: null, fallback: 'slots' },
    ])
  })

  it('leaves the question to the loop when the planner fails, or the entry’s reads cannot answer it', async () => {
    const planned: Planned[] = []
    const scripted = scriptedLoopChoice('test', () => ({ text: 'Nothing written covers it.' }))
    const failingPlanner = new MockLanguageModelV4({
      doStream: (options) =>
        isPlanCall(options)
          ? Promise.reject(new Error('The planner failed.'))
          : (scripted.model as MockLanguageModelV4).doStream(options),
    })
    const failed = await turnWith(() => ({ text: 'unused' }), {
      question: 'is anything out of date?',
      model: { ...scripted, model: failingPlanner },
      onPlan: (p) => planned.push(p),
    })
    expect(failed.turn.text).toBe('Nothing written covers it.')
    expect(failed.asked).toEqual([])
    const unread = await turnWith(() => ({ text: 'Nothing written covers it.' }), {
      question: 'is anything out of date?',
      results: (name) =>
        name === 'records'
          ? { error: 'This read could not be made just now.', ids: [] }
          : undefined,
      onPlan: (p) => planned.push(p),
    })
    expect(unread.turn).toMatchObject({
      kind: 'answer',
      text: 'Nothing written covers it.',
      reads: [],
    })
    expect(planned).toEqual([
      { kind: null, entry: null, fallback: 'planner' },
      { kind: 'stale', entry: null, fallback: 'reads' },
    ])
  })

  it('tells onPlan nothing when the person stops the turn while it plans', async () => {
    const planned: Planned[] = []
    const stop = new AbortController()
    const scripted = scriptedLoopChoice('test', () => ({ text: 'Nothing written covers it.' }))
    const slowPlanner = new MockLanguageModelV4({
      doStream: (options) =>
        isPlanCall(options)
          ? new Promise((_, reject) => {
              options.abortSignal?.addEventListener('abort', () => reject(new Error('Stopped.')))
              setTimeout(() => stop.abort(), 5)
            })
          : (scripted.model as MockLanguageModelV4).doStream(options),
    })
    await turnWith(() => ({ text: 'unused' }), {
      question: 'is anything out of date?',
      model: { ...scripted, model: slowPlanner },
      signal: stop.signal,
      onPlan: (p) => planned.push(p),
    })
    expect(planned).toEqual([])
  })

  it('tells onPlan nothing when the person stops the turn after the plan, before its words', async () => {
    const planned: Planned[] = []
    const stop = new AbortController()
    await turnWith(() => ({ text: 'unused' }), {
      question: 'is anything out of date?',
      signal: stop.signal,
      results: (name) => {
        if (name === 'records') stop.abort()
        return undefined
      },
      onPlan: (p) => planned.push(p),
    })
    expect(planned).toEqual([])
  })

  it('writes the first sentence of a verdict question, and leaves out the model’s own verdict', async () => {
    const planned: Planned[] = []
    const rules = [
      item('itm_refund0001', { title: 'Refunds over 500 need a second approver' }),
      item('itm_refund0002', { title: 'Every refund needs a second approver' }),
    ]
    const { turn } = await turnWith(
      ({ step }) =>
        step === 0
          ? { calls: [{ toolName: 'get_context', input: { about: 'refund volume' } }] }
          : {
              text: 'Nothing written says whether it is safe. It is not safe to use yet [itm_refund0001]. Two rules disagree [itm_refund0001] [itm_refund0002].',
            },
      {
        question: 'is it safe to use refund volume in a report?',
        results: (name) => (name === 'get_context' ? get('conflict', rules).result : undefined),
        onPlan: (p) => planned.push(p),
      },
    )
    expect(turn.text).toBe(`${leadWords.verdict} Two rules disagree.[1] [2]`)
    expect(turn.footer.notSeen).toContain(leftOutLine(1))
    expect(turn.checks).toContainEqual({ kind: 'claim', words: 'lead' })
    expect(planned).toEqual([{ kind: 'verdict', entry: 'lead', fallback: null }])
  })

  it('shows the first sentence code wrote with the model’s first words, and holds back what it leaves out', async () => {
    const written: string[] = []
    const pieces = [
      'Nothing written says whether Germany can be trusted. ',
      'It is not safe to use yet. ',
      'Germany lags [itm_germany01].',
    ]
    const { decide, log } = pacedAnswer(pieces, written)
    const { turn, events } = await turnWith(decide, {
      question: 'should finance trust the Germany numbers?',
      onEvent: log,
    })
    // The restated first sentence goes as it is drawn; the verdict waits, and is left out.
    expect(events.flatMap((e) => (e.type === 'words' ? [e.turn?.text] : []))).toEqual([
      leadWords.verdict,
    ])
    expect(turn.text).toBe(`${leadWords.verdict} Germany lags.[1]`)
  })

  it('names each side when asked to pick one of two items the last answer cited, with no model', async () => {
    const rules = [
      item('itm_refund0001', {
        title: 'Refunds over 500 need a second approver',
        summary: 'A refund over 500 euros needs a second approver.',
        disagreesWith: ['itm_refund0002'],
      }),
      item('itm_refund0002', {
        title: 'Every refund needs a second approver',
        summary: 'Every refund needs a second approver, whatever its size.',
        disagreesWith: ['itm_refund0001'],
      }),
    ]
    const { turn } = await turnWith(noModel, {
      question: 'pick one for my report',
      turns: [
        {
          question: 'do refunds need a second approver?',
          sources: ['itm_refund0001', 'itm_refund0002'],
          reply: 'Two rules disagree.',
          reads: [{ tool: 'get_context', input: { about: 'refunds' } }],
        },
      ],
      results: (name) => (name === 'get_context' ? get('conflict', rules).result : undefined),
    })
    expect(turn.text.split('\n')).toEqual([
      `${leadWords.settle} The two items disagree, and nothing written says which applies:`,
      '',
      '- “Refunds over 500 need a second approver” [1]: A refund over 500 euros needs a second approver.',
      '- “Every refund needs a second approver” [2]: Every refund needs a second approver, whatever its size.',
    ])
    expect(turn.sources).toEqual(['itm_refund0001', 'itm_refund0002'])
  })

  it('says yes before the model’s words when the reads made again still find nothing', async () => {
    const { turn } = await turnWith(() => ({ text: 'Nothing written covers orders in Poland.' }), {
      question: 'are you sure?',
      turns: [
        {
          question: 'anything on orders in poland?',
          sources: [],
          reply: 'Nothing written covers orders in Poland.',
          reads: [{ tool: 'get_context', input: { about: 'orders in Poland' } }],
        },
      ],
    })
    expect(turn.text).toBe(
      'Yes: read again just now, still nothing written covers it. Nothing written covers orders in Poland.',
    )
  })

  it('asks back in one voice: a choice and a sentence that speak as I are left out', async () => {
    const { turn } = await turnWith(() => ({
      calls: [
        {
          toolName: 'ask_back',
          input: {
            question: 'Which number do you mean? Name the metric, or tell me where you saw it.',
            choices: ['Net revenue', 'Gross margin', 'Another metric (I will name it)'],
          },
        },
      ],
    }))
    expect(turn).toMatchObject({
      kind: 'question',
      text: 'Which number do you mean?',
      choices: ['Net revenue', 'Gross margin'],
    })
  })

  it('answers a comparison with a floor from the chat’s reads, reading nothing more', async () => {
    const floor = {
      week: '2-8 Mar 2026',
      minimum: 4,
      topics: [
        {
          title: 'Refund volume',
          domain: 'Support',
          calls: '7+',
          exact: null,
          atLeast: 7,
          foundNothing: 'none: every call found context',
          stateNow: 'missing',
          itemsNow: 0,
          about: [],
        },
      ],
      ids: [],
    }
    const { turn, asked } = await turnWith(noModel, {
      question: 'is it more than 10?',
      turns: [
        {
          question: 'how often do agents ask about refund volume?',
          sources: [],
          reply: 'Agents asked about Refund volume 7+ times.',
          reads: [{ tool: 'agent_questions', input: { about: ['refund volume'] } }],
        },
      ],
      results: (name) => (name === 'agent_questions' ? floor : undefined),
    })
    // Only the chat's earlier read, made again.
    expect(asked).toEqual([{ name: 'agent_questions', input: { about: ['refund volume'] } }])
    expect(turn.text).toBe(
      'Ask can say only that agents asked about Refund volume 7+ times in the week of 2-8 Mar 2026; 7+ is a floor, and the exact count is hidden from you.',
    )
  })
})
