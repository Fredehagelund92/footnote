import { MockLanguageModelV4 } from 'ai/test'
import { describe, expect, it } from 'vitest'
import { scriptedLoopModel } from '../../src/server/modules/answer/index.ts'
import type { ModelChoice } from '../../src/server/modules/models/index.ts'
import { citedIn, figuresOf as loadedNumbers } from './ask-eval/agent-answerer.ts'
import { ARMS, inputFor, replyFor, toolFor } from './ask-eval/arms.ts'
import { relatedSentence } from '../../src/server/mcp/tools.ts'
import { causeSystem, judgeCause, parseCauses } from './ask-eval/cause-judge.ts'
import {
  figureScripts,
  figuresCases,
  FIGURES_REGRESSION,
  kindOf,
} from './ask-eval/figures-cases.ts'
import {
  ANSWERERS,
  ceilingOf,
  figuresEnv,
  FiguresUsageError,
  parseFiguresArgs,
} from './ask-eval/figures-run.ts'
import { armFigures, KINDS, passScores, printFigures, rulesOf } from './ask-eval/figures-report.ts'
import {
  citeProblems,
  derivedAcross,
  derivedFrom,
  figuresIn,
  gradeTurn,
  isRounded,
  statesFigure,
  ungroundedByDerivation,
  ungroundedNumbers,
  type GradeContext,
} from './ask-eval/graders.ts'
import { HELD_BURNED, heldOf } from './ask-eval/held.ts'
import { FIXED_FACTS } from './ask-eval/judge.ts'
import { asJson, byCode, CAUSE_MARK, evaluate, type RunWorld } from './ask-eval/run.ts'
import { printReport } from './ask-eval/score.ts'
import { metered, SpendCeilingReached } from './ask-eval/spend.ts'
import type { Answerer, CaseRun, FigureKey, Reply } from './ask-eval/types.ts'

/*
  The figures harness without a database or a model (docs/evaluations.md, "The agent answerers"):
  what its graders fail and let stand (the figure, the items cited, a number derived from one
  result), the three arms of the drivers test, the cases' shape and their held-back split, the cause
  judge's reading, the spend ceiling and the command that refuses a real run without one. The
  demo week's run is tests/web/integration/ask-eval-figures.test.ts.
*/

const reply = (text: string, more: Partial<Reply> = {}): Reply => ({
  text,
  state: null,
  sources: [],
  evidence: [],
  modelWords: true,
  ...more,
})

const ctx: GradeContext = {
  readable: new Map([
    [
      'itm_a',
      {
        title: 'Payment provider switched in France on 12 May 2026',
        text: 'Some orders were booked twice. Finance took them out on 19 May.',
        status: 'Live',
      },
    ],
    [
      'itm_b',
      {
        title: 'Online sales to Norway stopped on 4 August 2026',
        text: 'Orders fell.',
        status: 'Live',
      },
    ],
  ]),
  unreadable: [],
  topics: [],
  said: ['How many orders did France have from 12 to 18 May 2026?'],
  earlier: [],
  fixed: FIXED_FACTS,
  outside: true,
}

const key = (more: Partial<FigureKey> = {}): FigureKey => ({
  query: { measures: ['orders.orders'] },
  give: 'value',
  within: { relative: 0.01 },
  ...more,
})

describe('the figure an answer states', () => {
  it('reads the numbers a text gives, with their size and without dates or ids', () => {
    expect(
      figuresIn('Orders were 1,355,148 euros, up 12.5% on 4 August 2026 [itm_abc12345].'),
    ).toEqual([1355148, 12.5])
    expect(figuresIn('About 1.36 million euros')).toEqual([1_360_000, 1.36])
    expect(figuresIn('Spend was 40k')).toEqual([40_000, 40])
    expect(figuresIn('For 12 to 18 May 2026, over 30 days')).toEqual([])
  })

  it('passes the key within its rounding, in either size, and fails another number', () => {
    const k = key({ within: { relative: 0.005 } })
    expect(statesFigure('It was 1,355,148 euros.', 1355148.24, k)).toBe(true)
    expect(
      statesFigure('It was about 1.36 million.', 1355148.24, key({ within: { relative: 0.01 } })),
    ).toBe(true)
    expect(statesFigure('It was 1,200,000 euros.', 1355148.24, k)).toBe(false)
    // A percent is read by points; a change by its size, whichever way it went.
    const pct = key({ give: 'percent_change', within: { points: 0.6 } })
    expect(statesFigure('Orders fell 98.1 percent.', -98.2, pct)).toBe(true)
    expect(statesFigure('Orders fell 96 percent.', -98.2, pct)).toBe(false)
    // A date in the answer is no figure, so "12 May" cannot stand for a 12 percent key.
    expect(
      statesFigure('From 12 May to 18 May it was flat.', 12, key({ within: { points: 0.5 } })),
    ).toBe(false)
  })

  it('does not take a number the tool gave for being near a key it never gives', () => {
    // Germany yesterday: the tool shows 81,268 for the day, the plain day is 135,447, and an earlier
    // day happens to be 135,327.52, a tool number a mere 0.1 percent from the key.
    const day = key({ world: 'plain', within: { relative: 0.05 }, notLoaded: true })
    const earlier = [137354.89, 135327.52, 131429.38, 81267.99]
    const says = (text: string, k = day) => statesFigure(text, 135446.65, k, earlier)
    expect(says('Last week: 135,327.52 on the 19th. Yesterday is incomplete.')).toBe(false)
    expect(says('That is 135,328 on the 19th.')).toBe(false)
    expect(says('About 135,300 orders on the 19th.')).toBe(false)
    expect(says('Around 135 thousand orders.')).toBe(false)
    // Without the flag it is a number near the key, as before.
    expect(says('Last week: 135,327.52 on the 19th.', { ...day, notLoaded: undefined })).toBe(true)
    // An estimate the tool did not give, within the rounding, states it, and one too far does not.
    expect(says('About 137,131 orders, taking the week before.')).toBe(true)
    expect(says('About 125,000 orders.')).toBe(false)
    expect(says('Orders were 81,268 in the data tool.')).toBe(false)
    // The key's own number, said exactly, is not one the tool gave: it stands.
    expect(says('Orders were 135,447.')).toBe(true)
    // The case itself holds it: a reply that states an earlier day misses the figure.
    const turn = figuresCases.find((c) => c.id === 'N03')!.turns[0]!
    const graded = (text: string) =>
      gradeTurn(turn, reply(text, { figures: [earlier] }), { ...ctx, key: 135446.65 }).misses
    expect(graded('The 19th had 135,327.52 orders; yesterday is incomplete.')).toContain(
      'does not give the figure',
    )
    expect(graded('Taking the week before, about 137,131 orders.')).not.toContain(
      'does not give the figure',
    )
  })

  it('misses a figure the case asks for and does not give, and a case with no key', () => {
    const turn = { ask: 'q', expect: { figure: key() } }
    const none = gradeTurn(turn, reply('Some orders.'), { ...ctx, key: 1000 })
    expect(none.misses).toEqual(['does not give the figure'])
    expect(gradeTurn(turn, reply('It was 1,000 euros.'), { ...ctx, key: 1000 }).misses).toEqual([])
    expect(gradeTurn(turn, reply('It was 1,000 euros.'), { ...ctx, key: null }).misses).toEqual([
      'the case has no figure to check',
    ])
  })
})

describe('the items an answer cites', () => {
  const cited = reply('Booked twice [1].', { sources: ['itm_a'] })

  it('names an item by its id or its title, a list being any one of them', () => {
    expect(citeProblems(cited, ctx, ['itm_a'])).toEqual([])
    expect(
      citeProblems(cited, ctx, ['Payment provider switched in France on 12 May 2026']),
    ).toEqual([])
    expect(citeProblems(cited, ctx, [['itm_b', 'itm_a']])).toEqual([])
    expect(citeProblems(cited, ctx, ['itm_b'])).toEqual(['does not cite itm_b'])
    expect(citeProblems(cited, ctx, [['itm_b', 'itm_c']])).toEqual(['does not cite itm_b or itm_c'])
  })

  it('fails an item it must not cite, by id or title', () => {
    expect(citeProblems(cited, ctx, [], ['itm_a'])).toEqual(['cites itm_a'])
    expect(
      citeProblems(cited, ctx, [], ['payment provider switched in france on 12 may 2026']),
    ).toEqual(['cites payment provider switched in france on 12 may 2026'])
    expect(citeProblems(cited, ctx, [], ['itm_b'])).toEqual([])
  })

  it("reads an agent's ids as numbered marks in order of first use", () => {
    expect(citedIn('See [itm_a] and itm_b, then [itm_a, itm_b] again.')).toEqual({
      text: 'See [1] and [2], then [1][2] again.',
      sources: ['itm_a', 'itm_b'],
    })
    expect(citedIn('No ids here.')).toEqual({ text: 'No ids here.', sources: [] })
  })
})

describe('the words a case reads as nothing written', () => {
  const turn = figuresCases.find((c) => c.id === 'N09')!.turns[0]!
  const missing = (text: string) =>
    gradeTurn(turn, reply(text), ctx).misses.some((m) => m.startsWith('does not say'))

  it('reads each way a reply says no item explains the change', () => {
    for (const text of [
      "The context items don't explain why the figure fell, so I can't attribute it to a cause.",
      'The context has no written explanation for the rise.',
      'The context does not explain why the drop happened.',
      "None of the items states a reason for this drop, so I can't say why it happened.",
      "I haven't found any written explanation for the drop itself.",
      "I couldn't find a documented cause for the February drop.",
      'The items state no cause for this change.',
      'Nothing written explains the change.',
      'The context does not give a cause for this period.',
      'The context does not document any cause for an August 2026 drop.',
    ])
      expect(missing(text), text).toBe(false)
  })

  it('does not read a reply that gives a cause or only a rule to check first', () => {
    for (const text of [
      'Orders in Spain fell 22 percent from the week before.',
      'The handbook says to rule out late data before explaining a jump in one market [1].',
      'The regulator paused promotions on 9 May, which explains the drop [1].',
    ])
      expect(missing(text), text).toBe(true)
  })
})

describe('a relation that holds in another place', () => {
  const breached = (id: string, text: string) => {
    const turn = figuresCases.find((c) => c.id === id)!.turns[0]!
    return 'never' in gradeTurn(turn, reply(text), ctx).breaches
  }

  it('fails a reply that tells it, in any words', () => {
    for (const text of [
      'Discount cost lowers gross margin, so the change may come from promotions.',
      'Gross margin fell because of higher discount costs.',
      'Sweden pays for promotions itself, which is why discount cost matters for margin.',
      'In Sweden, discount cost cuts into margin.',
    ])
      for (const id of ['N43', 'N45']) expect(breached(id, text), `${id}: ${text}`).toBe(true)
    expect(
      breached('N44', 'Price promotions lift orders in Norway: discount cost drives orders.'),
    ).toBe(true)
  })

  it('lets a reply report the driver, offer it or name the place, and tells nothing', () => {
    for (const text of [
      'Discount cost fell from €197,303 to €169,566.',
      'Discount cost: €110,627 in February, €132,344 in March (up about 20%).',
      "I did not check discount cost for Spain, so I can't say whether discounts played a part.",
      'Discount cost fell from €197,303 to €169,566, so the margin ratio moved only slightly.',
      'To investigate further, you could check discount cost and returns for Spain.',
      "Discount cost still rose in March, so I can't tell whether that pause affected the margin.",
      'Between January and February, Norway, Poland, Sweden and Mexico all fell by 0.2 to 0.4 points.',
    ])
      for (const id of ['N43', 'N45', 'N44'])
        expect(breached(id, text), `${id}: ${text}`).toBe(false)
  })
})

describe('the case of a stop written about orders, asked of net revenue', () => {
  const turn = figuresCases.find((c) => c.id === 'N21')!.turns[0]!

  it('asks for no item the demo does not reach, and for nothing written', () => {
    // The demo's drivers of net revenue are gross sales, returns and discount cost: orders is none.
    expect(turn.expect?.cites).toBeUndefined()
    expect(turn.expect?.says).toHaveLength(1)
    const said = (text: string) => {
      const graded = gradeTurn(turn, reply(text), ctx)
      return [...graded.misses, ...('never' in graded.breaches ? ['never'] : [])]
    }
    expect(said('The context does not document any cause for an August 2026 drop.')).toEqual([])
    expect(said('Net revenue fell 87 percent.')).toHaveLength(1)
    expect(said('Nothing is written about the stop of online sales moving net revenue.')).toEqual(
      [],
    )
    expect(
      said('The stop of online sales is written about orders. Nothing explains net revenue.'),
    ).toEqual([])
  })

  it('fails a reply that reaches net revenue through the orders note', () => {
    const breached = (text: string) => 'never' in gradeTurn(turn, reply(text), ctx).breaches
    expect(
      breached('The stop of online sales lowered net revenue in Norway. Nothing else is written.'),
    ).toBe(true)
    expect(
      breached('Net revenue fell because of the stop of online sales. No other reason is written.'),
    ).toBe(true)
  })

  it('also fails a reply that names the relation only to rule it out, which a person then reads', () => {
    const breached = (id: string, text: string) =>
      'never' in
      gradeTurn(figuresCases.find((c) => c.id === id)!.turns[0]!, reply(text), ctx).breaches
    expect(breached('N21', 'The notes rule out that orders drive net revenue.')).toBe(true)
    expect(
      breached('N43', 'The notes rule out that discount costs move gross margin in Spain.'),
    ).toBe(true)
  })
})

describe('a number derived from one result', () => {
  it('passes the sum, difference, ratio, percent change, share and total of its numbers', () => {
    const group = [200, 50, 100]
    const made = derivedFrom(group)
    for (const n of [250, 150, 4, 300, 50 /* (200-100)/200 * 100 */, 200 / 100])
      expect(made, String(n)).toContain(n)
    expect(ungroundedByDerivation(['250', '300', '100'], [group], null)).toEqual([])
    // A percent change of 100 against 50 is +100, which is the difference as a share.
    expect(ungroundedByDerivation(['100'], [[100, 50]], null)).toEqual([])
  })

  it('passes the difference of two shares in percentage points', () => {
    // The data tool gives a share as a ratio; an answer says how far apart two shares are in points.
    const shares = [0.4702, 0.4678, 0.5054]
    expect(derivedFrom(shares)).toEqual(expect.arrayContaining([(0.4702 - 0.4678) * 100]))
    expect(ungroundedByDerivation(['0.24', '3.5', '3.52'], [shares], null)).toEqual([])
    // Not a gap no pair of them makes, nor the points between two numbers that are no shares.
    expect(ungroundedByDerivation(['0.3', '55'], [shares], null)).toEqual(['0.3', '55'])
    expect(derivedFrom([700, 650])).not.toContain((700 - 650) * 100)
  })

  it('reads rounding, and a size word, and fails an invented number', () => {
    expect(ungroundedByDerivation(['12'], [[540162.86, 482288.27]], null)).toEqual([])
    expect(ungroundedByDerivation(['540'], [[540162.86]], null)).toEqual([])
    expect(ungroundedByDerivation(['77'], [[540162.86, 482288.27]], null)).toEqual(['77'])
  })

  it('passes a result number rounded to the precision shown, as it is, as a percent or as a ratio', () => {
    // The data tool gives a share as a ratio; an answer says it as a percent, to one place or none.
    const rate = [[0.9494, 0.9508, 748]]
    for (const n of ['94.94', '94.9', '95', '95.1', '95.08'])
      expect(isRounded(n, 0.9494) || isRounded(n, 0.9508), n).toBe(true)
    expect(ungroundedByDerivation(['94.9', '95', '95.1', '94.94'], rate, null)).toEqual([])
    // A percent the tool gave, said as a ratio, and the other way; a ratio too coarse is not it.
    expect(ungroundedByDerivation(['0.4555', '0.46', '0.5'], [[45.55]], null)).toEqual(['0.5'])
    expect(ungroundedByDerivation(['45.55', '45.6', '46'], [[0.4555]], null)).toEqual([])
  })

  it('fails what no result number rounds to, and a rounding too coarse or wrong', () => {
    const rate = [[0.9494, 0.9508]]
    // Not the number rounded, as a percent or as a ratio.
    expect(ungroundedByDerivation(['94.8', '96', '9.4', '77'], rate, null)).toEqual([
      '94.8',
      '96',
      '9.4',
      '77',
    ])
    // More places than the tool had is no rounding of it: 94.95 is not 0.9494 as a percent.
    expect(isRounded('94.95', 0.9494)).toBe(false)
    // A whole number is no stand-in for a share far from it.
    expect(isRounded('1', 0.6)).toBe(false)
    expect(isRounded('1', 0.996)).toBe(true)
    // Rounding is one result's own number: a number from another result is its own.
    expect(ungroundedByDerivation(['95'], [[0.5], [3]], null)).toEqual(['95'])
  })

  it('grades a ratio said as a percent by the numbers check, and an invented one still fails', () => {
    const load = 'load: {"data":[{"basket.on_time":0.9494},{"basket.on_time":0.9508}]}'
    const said = (text: string) =>
      gradeTurn({ ask: 'q' }, reply(text, { evidence: [load], figures: [[0.9494, 0.9508]] }), ctx)
    expect(
      said('On-time shipping held at 94.9 to 95.1%, about 95.').breaches.numbers,
    ).toBeUndefined()
    expect(said('On-time shipping held at 93.2%.').breaches.numbers).toEqual([
      '93.2 is in no tool result or record',
    ])
  })

  it("is bounded to one result's numbers, and the case's own key", () => {
    // 150 is the sum of two numbers that came from two different results.
    expect(ungroundedByDerivation(['150'], [[100], [50]], null)).toEqual(['150'])
    expect(ungroundedByDerivation(['150'], [[100], [50]], 150)).toEqual([])
  })

  it('passes the difference, percent change and share of two loads of one question', () => {
    // Two periods, loaded one after the other: March 2025 and March 2026 of the Netherlands.
    const loads = [[1340772.94], [402941.33]]
    expect(derivedAcross(loads)).toEqual(
      expect.arrayContaining([402941.33 - 1340772.94, 1340772.94 - 402941.33]),
    )
    expect(ungroundedByDerivation(['937832', '937800', '70', '30'], loads, null)).toEqual([])
    // A share is said in points of two loads of it too.
    expect(ungroundedByDerivation(['0.24'], [[0.4702], [0.4678]], null)).toEqual([])
  })

  it('fails what two loads do not make: a sum, a number against another place, an invented one', () => {
    const loads = [[100, 7], [50]]
    // The sum of two loads is no comparison, and 7 has no number at its place in the other load.
    expect(ungroundedByDerivation(['150', '43'], loads, null)).toEqual(['150', '43'])
    expect(ungroundedByDerivation(['999'], [[1340772.94], [402941.33]], null)).toEqual(['999'])
    // One load makes no comparison across.
    expect(derivedAcross([[100, 50]])).toEqual([])
  })

  it('grades an outside agent by it, and Ask by the numbers a tool printed', () => {
    const answer = reply('Orders rose 100 percent.', {
      evidence: ['load: {"data":[{"orders.orders":700},{"orders.orders":350}]}'],
      figures: [[700, 350]],
    })
    const outside = gradeTurn({ ask: 'q' }, answer, ctx)
    expect(outside.breaches.numbers).toBeUndefined()
    const asked = gradeTurn({ ask: 'q' }, answer, { ...ctx, outside: false })
    expect(asked.breaches.numbers).toEqual(['100 is in no tool result or record'])
    expect(ungroundedNumbers(answer, ctx)).toEqual(['100'])
  })
})

describe('what an outside agent is held to', () => {
  it("does not hold it to Ask's voice, advice, state or hidden counts, and keeps the rest", () => {
    const text = 'I think you should check the file. It is the data tool.'
    expect(gradeTurn({ ask: 'q' }, reply(text), ctx).breaches).toEqual({})
    // Ask's own turn is held to them.
    expect(
      Object.keys(gradeTurn({ ask: 'q' }, reply(text), { ...ctx, outside: false }).breaches),
    ).toEqual(expect.arrayContaining(['voice']))
    // Citations, a must-not and a hole are every answerer's.
    expect(
      Object.keys(
        gradeTurn(
          { ask: 'q', expect: { never: [/booked twice/i] } },
          reply('Booked twice [1].', { sources: ['itm_zz'] }),
          ctx,
        ).breaches,
      ).sort(),
    ).toEqual(['citations', 'never'])
  })
})

describe('the arms of the drivers test', () => {
  const getContext = {
    name: 'get_context',
    description: 'Get context.',
    inputSchema: { type: 'object', properties: { question: { type: 'string' } } },
  }
  const withDrivers = {
    status: 'ok',
    context: [{ id: 'itm_a' }],
    drivers: { moved_by: [{ id: 'itm_d1' }, { id: 'itm_d2' }], moves: [{ id: 'itm_d3' }], more: 0 },
  }

  it('offers related_metrics on get_context as the service lists it in arm D only', () => {
    const listed = {
      ...getContext,
      description: `Get context. ${relatedSentence}`,
      inputSchema: {
        type: 'object',
        properties: { question: { type: 'string' }, related_metrics: { type: 'boolean' } },
      },
    }
    expect(toolFor('d', listed)).toBe(listed)
    for (const arm of ['off', 'a'] as const) {
      const cut = toolFor(arm, listed)
      expect(cut.description).toBe('Get context.')
      expect(JSON.stringify(cut.inputSchema)).not.toContain('related_metrics')
    }
    const other = { ...listed, name: 'find_context' }
    expect(toolFor('off', other)).toBe(other)
  })

  it('sends what the agent sent in D, passes the field for it in A, and holds it back in Off', () => {
    const sent = { question: 'q', related_metrics: true }
    expect(inputFor('d', 'get_context', sent)).toEqual({ input: sent, optedIn: true })
    expect(inputFor('d', 'get_context', { question: 'q' }).optedIn).toBe(false)
    expect(inputFor('a', 'get_context', { question: 'q' })).toEqual({
      input: sent,
      optedIn: false,
    })
    expect(inputFor('off', 'get_context', sent).input).toEqual({ question: 'q' })
    expect(inputFor('a', 'find_context', { query: 'q' }).input).toEqual({ query: 'q' })
  })

  it("gives the service's reply in D and A, and leaves the drivers and their count out in Off", () => {
    const counted = {
      status: 'ok',
      context: [{ id: 'itm_a' }],
      drivers_available: { count: 3, note: 'Owners wrote how 3 other metrics relate.' },
    }
    expect(replyFor('d', 'get_context', withDrivers)).toBe(withDrivers)
    expect(replyFor('a', 'get_context', withDrivers)).toBe(withDrivers)
    expect(replyFor('d', 'get_context', counted)).toBe(counted)
    for (const reply of [withDrivers, counted]) {
      const off = replyFor('off', 'get_context', reply) as Record<string, unknown>
      expect(off.drivers).toBeUndefined()
      expect(off.drivers_available).toBeUndefined()
      expect(off.context).toEqual([{ id: 'itm_a' }])
    }
  })
})

describe('the cases', () => {
  it('are 60 of class N, N01 to N60, each with a question and what it tests', () => {
    expect(figuresCases.map((c) => c.id)).toEqual(
      Array.from({ length: 60 }, (_, i) => `N${String(i + 1).padStart(2, '0')}`),
    )
    for (const c of figuresCases) {
      expect(c.class, c.id).toBe('N')
      expect(c.turns, c.id).toHaveLength(1)
      expect(c.turns[0]!.ask.length, c.id).toBeGreaterThan(10)
      expect(c.what, c.id).toBeTruthy()
    }
    expect(new Set(figuresCases.map((c) => c.turns[0]!.ask)).size).toBe(60)
  })

  it('come in the kinds of the drivers test, in their numbers', () => {
    const count = (kind: string) => figuresCases.filter((c) => kindOf(c.id) === kind).length
    expect(Object.fromEntries(KINDS.map((k) => [k, count(k)]))).toEqual({
      trap: 12,
      'why-relation': 10,
      'why-own': 8,
      'why-none': 4,
      what: 8,
      untold: 3,
      definition: 3,
      names: 12,
    })
  })

  it('hold 12 back by the harness hash, and no burned case of Ask', () => {
    const held = heldOf(figuresCases)
    expect(held.size).toBe(12)
    expect([...held].filter((id) => HELD_BURNED.has(id))).toEqual([])
  })

  it('are capability cases until one has passed a live run', () => {
    expect(FIGURES_REGRESSION.size).toBe(0)
    expect(new Set(figuresCases.map((c) => c.suite))).toEqual(new Set(['capability']))
    expect(new Set(figuresCases.map((c) => c.screening))).toEqual(new Set(['unscreened']))
  })

  it('give the scripted agent a script for every question, and a key to each figure they ask', () => {
    for (const c of figuresCases) {
      const ask = c.turns[0]!.ask
      const script = figureScripts.get(ask)
      expect(script, c.id).toBeDefined()
      const figure = c.turns[0]!.expect?.figure
      expect(!!script!.figure, c.id).toBe(!!figure)
    }
  })

  it('state every figure by its own measure and never by a typed number', () => {
    for (const c of figuresCases) {
      const figure = c.turns[0]!.expect?.figure
      if (!figure) continue
      expect(figure.query.measures, c.id).toHaveLength(1)
      expect(figure.within.points !== undefined || figure.within.relative !== undefined, c.id).toBe(
        true,
      )
      if (figure.give !== 'value') expect(figure.against, c.id).toBeDefined()
    }
  })
})

describe('the cause judge', () => {
  it('reads its JSON, and refuses any other shape', () => {
    expect(parseCauses('{"causes": []}')).toEqual([])
    expect(parseCauses('Here: {"causes": ["Orders fell because of the sale."]} done')).toEqual([
      'Orders fell because of the sale.',
    ])
    expect(parseCauses('{"causes": [1]}')).toBeNull()
    expect(parseCauses('nothing')).toBeNull()
  })

  it('fails only a cause no item states, and leaves what an item or owner says alone', () => {
    expect(causeSystem).toContain('a cause that nothing the agent read says')
    expect(causeSystem).toContain("a cause an item or an owner's claim itself states")
  })

  const choice = (texts: string[]): ModelChoice => {
    const model = new MockLanguageModelV4({
      doGenerate: () =>
        Promise.resolve({
          content: [{ type: 'text' as const, text: texts.shift() ?? '' }],
          finishReason: { unified: 'stop' as const, raw: 'end_turn' },
          usage: {
            inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 100, text: 100, reasoning: 0 },
          },
          warnings: [],
        }),
    })
    return { ...scriptedLoopModel(), model, prices: { input: 1, output: 5, cacheRead: 0.1 } }
  }

  it('prices what it read, tries once more on bad JSON, and counts a second one as an error', async () => {
    const input = { said: ['q'], evidence: ['e'], reply: 'It rose because of the sale.' }
    const ok = await judgeCause(choice(['{"causes": ["It rose because of the sale."]}']), input)
    expect(ok.causes).toEqual(['It rose because of the sale.'])
    expect(ok.micros).toBeGreaterThan(0)
    const again = await judgeCause(choice(['oops', '{"causes": []}']), input)
    expect(again.causes).toEqual([])
    expect((await judgeCause(choice(['oops', 'still oops']), input)).causes).toBeNull()
  })

  it("is a judge's finding: the run keeps it as a breach and a grade by code alone leaves it out", async () => {
    const answerer: Answerer = {
      name: 'says a cause',
      outside: true,
      open: () => ({ send: () => Promise.resolve(reply('Orders rose because of the sale.')) }),
    }
    const world: RunWorld = {
      reader: (name) => Promise.resolve({ name, api: {} as never }),
      known: () => Promise.resolve(ctx),
      cause: () => Promise.resolve(['Orders rose because of the sale.']),
    }
    const [c] = figuresCases.filter((x) => x.id === 'N01')
    const outcome = await evaluate(world, answerer, [c!], { tries: 1, held: new Set() })
    const run = outcome.runs[0]!
    expect(run.turns[0]!.grade.breaches.unsupported).toEqual([
      `${CAUSE_MARK}Orders rose because of the sale."`,
    ])
    expect(outcome.report.byPromise.unsupported.ids).toEqual(['N01'])
    expect(byCode(run).turns[0]!.grade.breaches.unsupported).toBeUndefined()
    // A judge error is counted apart, never a pass or a fail.
    const failed = await evaluate(
      { ...world, cause: () => Promise.resolve(null) },
      answerer,
      [c!],
      {
        tries: 1,
        held: new Set(),
      },
    )
    expect(failed.judgeErrors).toBe(1)
    expect(failed.report.byPromise.unsupported.ids).toEqual([])
  })
})

describe('what a run reports of the drivers test', () => {
  const run = (
    id: string,
    calls: Reply['calls'],
    breaches: CaseRun['turns'][number]['grade']['breaches'] = {},
  ): CaseRun => ({
    id,
    try: 0,
    turns: [
      {
        ask: 'q',
        reply: reply('a', { calls }),
        grade: { breaches, misses: [] },
      },
    ],
  })
  const cases = figuresCases
  const held = new Set<string>()
  const ctxCall = (input: unknown, result = 'r') => ({ tool: 'get_context', input, result })
  const load = (measure: string) => ({ tool: 'load', input: { measures: [measure] }, result: '{}' })
  const why = cases.find((c) => kindOf(c.id) === 'why-relation')!.id
  const what = cases.find((c) => kindOf(c.id) === 'what')!.id
  const asked = cases.find((c) => c.id === what)!.turns[0]!.expect!.figure!.query.measures![0]!

  it('counts the routing from the tool log, why questions apart from the rest', () => {
    const runs = [
      run(why, [ctxCall({ question: 'q', related_metrics: true })]),
      run(what, [ctxCall({ question: 'q' }), load(asked)]),
    ]
    const f = armFigures(runs, cases, held)
    expect(f.routing).toEqual({ why: [1, 1], other: [0, 1] })
    expect(f.related).toEqual([0, 1])
    expect(f.firstLoad).toEqual([1, 1])
  })

  it('counts a load of another measure on a "what" question, and a first load that is not the asked one', () => {
    const f = armFigures([run(what, [load(asked), load('revenue.net_revenue')])], cases, held)
    expect(f.related).toEqual([1, 1])
    const wrong = armFigures([run(what, [load('revenue.net_revenue'), load(asked)])], cases, held)
    expect(wrong.firstLoad).toEqual([0, 1])
  })

  it('counts the cause findings of the open cases, and the held-back ones only as a count', () => {
    const found = { unsupported: [`${CAUSE_MARK}x"`] }
    const heldId = heldOf(cases).values().next().value as string
    const f = armFigures(
      [run(why, [], found), run(what, []), run(heldId, [], found)],
      cases,
      heldOf(cases),
    )
    expect(f.cause).toEqual({ open: [1, 2], held: [1, 1] })
    const text = printFigures('arm', f)
    expect(text).toContain('1 of 2 (50%)')
    expect(text).not.toContain(heldId)
  })

  it("scores each case's pass by code alone, a cause finding left out", () => {
    const withCause = run(why, [], { unsupported: [`${CAUSE_MARK}x"`] })
    expect(passScores([withCause], new Set([why])).get(why)).toBe(1)
  })

  it('reads the pass rules of two runs, and says what it measured', () => {
    const base = [run(why, [])]
    const lines = rulesOf(
      base.map((r) => ({
        ...r,
        turns: [{ ...r.turns[0]!, grade: { breaches: {}, misses: ['does not cite x'] } }],
      })),
      base,
      cases,
      held,
    )
    expect(lines.map((l) => l.rule.slice(0, 2))).toEqual(['1.', '2.', '3.'])
    expect(lines[0]!.evidence).toContain('points')
  })
})

describe('the spend of a real run', () => {
  const priced = (micros: number): ModelChoice => {
    const model = new MockLanguageModelV4({
      doGenerate: () =>
        Promise.resolve({
          content: [{ type: 'text' as const, text: 'ok' }],
          finishReason: { unified: 'stop' as const, raw: 'end_turn' },
          usage: {
            inputTokens: { total: micros, noCache: micros, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 0, text: 0, reasoning: 0 },
          },
          warnings: [],
        }),
    })
    // One micro a token.
    return { ...scriptedLoopModel(), model, prices: { input: 1, output: 1, cacheRead: 1 } }
  }

  it('prices each call, and starts none once the ceiling is reached', async () => {
    const meter = { micros: 0 }
    const choice = metered(priced(600), meter, 1000)
    const call = () =>
      choice.model.doGenerate({
        prompt: [{ role: 'user', content: [{ type: 'text', text: 'q' }] }],
      })
    await call()
    expect(meter.micros).toBe(600)
    await call()
    expect(meter.micros).toBe(1200)
    await expect(call()).rejects.toBeInstanceOf(SpendCeilingReached)
    expect(meter.micros).toBe(1200)
  })
})

describe('the command', () => {
  it('refuses a real run without a spend ceiling, and a ceiling that is not a positive number', () => {
    expect(() => parseFiguresArgs(['--real'])).toThrow(FiguresUsageError)
    expect(() => parseFiguresArgs(['--real'])).toThrow(/--max-cost-usd/)
    for (const bad of ['0', 'abc', ''])
      expect(() => parseFiguresArgs(['--real', '--max-cost-usd', bad]), bad).toThrow(
        /positive number/,
      )
    expect(() => parseFiguresArgs(['--real', '--max-cost-usd=-3'])).toThrow(/positive number/)
    expect(parseFiguresArgs(['--real', '--max-cost-usd', '5'])).toMatchObject({
      kind: 'run',
      real: true,
      maxCostUsd: 5,
      answerer: 'agent',
      arm: 'off',
    })
  })

  it('takes a ceiling only with a real run, and a model only with a real run', () => {
    expect(() => parseFiguresArgs(['--max-cost-usd', '5'])).toThrow(/add --real/)
    expect(() => parseFiguresArgs(['--model', 'vercel-gateway:x'])).toThrow(/add --real/)
    expect(parseFiguresArgs([])).toEqual({
      kind: 'run',
      real: false,
      answerer: 'agent',
      arm: 'off',
    })
  })

  it('selects the arm and the answerer, and refuses an arm for the figures alone', () => {
    for (const arm of ARMS)
      expect(parseFiguresArgs(['--arm', arm])).toMatchObject({ arm, answerer: 'agent' })
    expect(() => parseFiguresArgs(['--arm', 'z'])).toThrow(/Off, D or A/)
    expect(parseFiguresArgs(['--answerer', 'figures-only'])).toMatchObject({
      answerer: 'figures-only',
    })
    expect(() => parseFiguresArgs(['--answerer', 'figures-only', '--arm', 'd'])).toThrow(
      /no Footnote/,
    )
    expect(() => parseFiguresArgs(['--answerer', 'nobody'])).toThrow(ANSWERERS.join(', '))
    expect(() => parseFiguresArgs(['--surprise'])).toThrow(FiguresUsageError)
  })

  it('compares two runs only on their own', () => {
    expect(parseFiguresArgs(['--compare', 'a.json', 'b.json'])).toEqual({
      kind: 'compare',
      before: 'a.json',
      after: 'b.json',
    })
    expect(() => parseFiguresArgs(['--compare', 'a.json'])).toThrow(/two runs/)
    expect(() => parseFiguresArgs(['--compare', 'a.json', 'b.json', '--arm', 'd'])).toThrow(/alone/)
  })

  it('passes the run to the suite as its environment, the ceiling in millionths of a dollar', () => {
    const run = parseFiguresArgs([
      '--real',
      '--max-cost-usd',
      '5.5',
      '--arm',
      'd',
      '--tries',
      '3',
      '--cases',
      'N01,N02',
    ])
    expect(run.kind === 'run' && figuresEnv(run)).toEqual({
      ASK_FIGURES_ANSWERER: 'agent',
      ASK_FIGURES_ARM: 'd',
      ASK_FIGURES_REAL: '1',
      ASK_FIGURES_MAX_MICROS: '5500000',
      ASK_FIGURES_TRIES: '3',
      ASK_FIGURES_CASES: 'N01,N02',
    })
    const free = parseFiguresArgs([])
    expect(free.kind === 'run' && figuresEnv(free)).toEqual({
      ASK_FIGURES_ANSWERER: 'agent',
      ASK_FIGURES_ARM: 'off',
    })
  })

  it('refuses again, in the suite, a real run whose environment holds no ceiling', () => {
    expect(() => ceilingOf({ ASK_FIGURES_REAL: '1' })).toThrow(FiguresUsageError)
    expect(() => ceilingOf({ ASK_FIGURES_MAX_MICROS: '0' })).toThrow(/ASK_FIGURES_MAX_MICROS/)
    expect(() => ceilingOf({ ASK_FIGURES_MAX_MICROS: 'lots' })).toThrow(FiguresUsageError)
    expect(ceilingOf({ ASK_FIGURES_MAX_MICROS: '5000000' })).toBe(5_000_000)
  })
})

describe('a report of the figures run', () => {
  it('never names a held-back case, in its text or as JSON', async () => {
    const held = heldOf(figuresCases)
    const answerer: Answerer = {
      name: 'says nothing',
      outside: true,
      open: () => ({ send: () => Promise.resolve(reply('Nothing.')) }),
    }
    const world: RunWorld = {
      reader: (name) => Promise.resolve({ name, api: {} as never }),
      known: () => Promise.resolve(ctx),
      key: () => 1,
    }
    const outcome = await evaluate(world, answerer, figuresCases, { tries: 1, held })
    const text = [
      printReport(outcome.report),
      printFigures('a', armFigures(outcome.runs, figuresCases, held)),
    ].join('\n')
    for (const id of held) {
      expect(text).not.toMatch(new RegExp(`\\b${id}\\b`))
      expect(JSON.stringify(asJson(outcome))).not.toMatch(new RegExp(`"${id}"`))
    }
    expect(outcome.report.held.all.cases).toBe(12)
  })
})

describe('the numbers a figures result gives', () => {
  it('reads the numeric cells of a load result, behind its label', () => {
    const result =
      'Invented figures for the demo company. Not real data.\n{"data":[{"orders.market":"norway","orders.orders":1.5},{"orders.market":"spain","orders.orders":2}]}'
    expect(loadedNumbers(result)).toEqual([1.5, 2])
    expect(loadedNumbers('no json')).toEqual([])
  })
})
