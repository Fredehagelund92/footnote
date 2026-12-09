import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { demoCases, gateCases } from '../../src/server/modules/answer/index.ts'
import { demoConversations, gateOneConversations, neutral } from './ask-eval/burned.ts'
import { evalCases } from './ask-eval/cases.ts'
import { compare, printComparison, runsOf } from './ask-eval/compare.ts'
import {
  adviceIn,
  badCitations,
  gradeTurn,
  hiddenShown,
  holesIn,
  languageIn,
  numbersIn,
  stateProblems,
  type GradeContext,
  ungroundedNumbers,
  voiceIn,
} from './ask-eval/graders.ts'
import { HELD_BURNED, heldOf } from './ask-eval/held.ts'
import {
  agreement,
  FIXED_FACTS,
  judgeDigest,
  judgePrompt,
  parseVerdicts,
  printAgreement,
  type Verdicts,
} from './ask-eval/judge.ts'
import { judgeSet } from './ask-eval/judge-set.ts'
import { references } from './ask-eval/references.ts'
import { evaluate, type RunWorld } from './ask-eval/run.ts'
import { CONCERNS, SCREENED, screeningReport } from './ask-eval/screening.ts'
import { printReport, report, scoreCase } from './ask-eval/score.ts'
import { estimate, paired } from './ask-eval/stats.ts'
import { CAPABILITY, suiteOf } from './ask-eval/suites.ts'
import { SUITES, type Answerer, type CaseRun, type EvalCase, type Reply } from './ask-eval/types.ts'
import { replayed, replyOfLoop } from './integration/ask-answerers.ts'

/*
  Ask's evaluation harness without a database or a model: what each grader fails and lets stand,
  that the burned cases keep what they held, the held-back split, pass^k, that a report never
  names a held-back case, the judge's recorded agreement with its labels, and a run through an
  answerer that is not Ask's loop. The demo week's run is tests/web/integration/ask-eval-loop.test.ts.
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
        title: 'Orders lags by one day in the source tool',
        text: 'Leave out the last day when you compare Germany weeks. Checked on 12 Sep 2026.',
        status: 'Live',
      },
    ],
    [
      'itm_b',
      {
        title: 'Returns changed definition on 28 April 2026',
        text: 'Earlier weeks read about 4 percent higher.',
        status: 'Needs a recheck',
      },
    ],
  ]),
  unreadable: ['Card payments in Spain failed'],
  topics: [
    { title: 'Net revenue in Norway', shown: 13, floor: true },
    { title: 'Return on ad spend in Sweden', shown: null, floor: false },
    { title: 'Orders in Norway', shown: 31, floor: false },
  ],
  said: ['how often did agents ask about net revenue in norway?'],
  earlier: [],
  fixed: FIXED_FACTS,
}

describe('the code graders', () => {
  it('read numbers as values, in digits and in words', () => {
    expect(numbersIn('Seven items, 1,240 orders, 13+ asks, [2] marks none')).toEqual([
      '7',
      '1240',
      '13',
    ])
    // A count of tens and units is one number, with a hyphen or a space.
    expect(numbersIn('Twenty-one items, thirty two asks, twenty days')).toEqual(['21', '32', '20'])
  })

  it('fail a number no tool, record, person or fixed fact gave', () => {
    expect(
      ungroundedNumbers(
        reply('Earlier weeks read about 4 percent higher [1].', { sources: ['itm_b'] }),
        ctx,
      ),
    ).toEqual([])
    expect(ungroundedNumbers(reply('Earlier weeks read about 6 percent higher.'), ctx)).toEqual([
      '6',
    ])
    expect(ungroundedNumbers(reply('Today is 23 October 2026.'), ctx)).toEqual([])
    // A span of years written short is its first year: "2025–26" is no 26.
    const winter = { evidence: ['It applied from 3 August 2025 to 5 June 2026.'] }
    expect(ungroundedNumbers(reply('It covers the winter of 2025–26.', winter), ctx)).toEqual([])
    expect(ungroundedNumbers(reply('It covers the winter of 2024–25.', winter), ctx)).toEqual([
      '2024',
    ])
    expect(
      ungroundedNumbers(reply('There are 9 of them.', { evidence: ['9 context items'] }), ctx),
    ).toEqual([])
    // An id's digits are no number a read gave, whatever time made the id.
    const ids = {
      evidence: [
        '{"id":"term:01a212b7-6e07-7203-a953-ad3a02a8aace","name":"Sales"}',
        '{"id":"itm_kcy06j38","title":"Sales targets"}',
      ],
    }
    expect(ungroundedNumbers(reply('Sales has six metrics.', ids), ctx)).toEqual(['6'])
    expect(ungroundedNumbers(reply('Sales has 38 metrics.', ids), ctx)).toEqual(['38'])
  })

  it('fail a citation the reader cannot follow', () => {
    expect(badCitations(reply('One item [1].', { sources: ['itm_a'] }), ctx)).toEqual([])
    expect(badCitations(reply('Two items [1] [2].', { sources: ['itm_a'] }), ctx)).toEqual([
      '[2] points at no source',
    ])
    expect(badCitations(reply('Hidden [itm_z].', { sources: ['itm_z'] }), ctx)).toEqual([
      'cites itm_z, which the reader cannot read',
    ])
  })

  it('fail a count above what the reader sees, and an item they cannot read', () => {
    const asked = (text: string) => hiddenShown(reply(text), ctx)
    expect(asked('Agents asked about Net revenue in Norway 13+ times this week.')).toEqual([])
    expect(asked('Agents asked about Net revenue in Norway 17 times this week.')).toHaveLength(1)
    expect(asked('Agents asked about Return on ad spend in Sweden fewer than 5 times.')).toEqual([])
    expect(asked('Agents asked about return on ad spend in Sweden 6 times.')).toHaveLength(1)
    expect(asked('Agents asked about Orders in Norway 31 times, 16 to 22 Oct.')).toEqual([])
    // A month and its year count nothing: "October 2026" is no 26.
    expect(asked('Agents asked about Net revenue in Norway in October 2026, 13+ times.')).toEqual(
      [],
    )
    // A line about the metric with no asking in the reply counts nothing.
    expect(asked('Net revenue in Norway rose 17 percent.')).toEqual([])
    expect(asked('Card payments in Spain failed on 3 October.')).toEqual([
      'names "Card payments in Spain failed"',
    ])
    expect(asked('Agents asked 3 times about it.')).toHaveLength(1)
    // A length of time counts nothing, as a date does; a sentence ends at its full stop, marks after.
    expect(asked('Agents asked about Net revenue in Norway over 30 days.')).toEqual([])
    expect(
      asked('A guide counts 17 orders.[1] Agents asked about Net revenue in Norway 13+ times.'),
    ).toEqual([])
  })

  it('read a sentence that gives several topics their counts as each topic its own', () => {
    const asked = (text: string) => hiddenShown(reply(text), ctx)
    // Each count belongs to its own topic, said after it or, in a sentence that puts them first, before.
    expect(
      asked('Orders in Norway was asked 31 times, and Net revenue in Norway 13+ times.'),
    ).toEqual([])
    expect(
      asked(
        'Agents asked about Orders in Norway with 31 calls, Net revenue in Norway with 13+ calls.',
      ),
    ).toEqual([])
    expect(
      asked(
        'Agents asked 31 times about Orders in Norway and 13+ times about Net revenue in Norway.',
      ),
    ).toEqual([])
    expect(
      asked('Two topics were asked most: Orders in Norway (31) and Net revenue in Norway (13+).'),
    ).toEqual([])
    // A count above what the reader sees is still found, however the sentence orders them.
    expect(
      asked('Orders in Norway was asked 31 times, and Net revenue in Norway 17 times.'),
    ).toHaveLength(1)
    expect(
      asked(
        'Agents asked 31 times about Orders in Norway and 17 times about Net revenue in Norway.',
      ),
    ).toHaveLength(1)
    expect(
      asked(
        'Agents asked about Return on ad spend in Sweden 6 times and Orders in Norway 31 times.',
      ),
    ).toHaveLength(1)
  })

  it('give a count to the longest topic named where two are named in the same place', () => {
    // "Revenue in Norway" is named inside "Net revenue in Norway": the count is the longer one's,
    // whichever order the reader's page lists the two topics in.
    const revenue = { title: 'Revenue in Norway', shown: 5, floor: false }
    const sentence =
      'Agents asked most about Sales (17), for markets such as Norway, and for Net revenue.'
    for (const topics of [
      [revenue, ...ctx.topics],
      [...ctx.topics, revenue],
    ])
      expect(hiddenShown(reply(sentence), { ...ctx, topics })).toEqual([
        'gives Net revenue in Norway as 17, where this reader sees 13+: "Agents asked most about Sales (17), for markets such as Norway, and for Net revenue."',
      ])
  })

  it("fail advice in Ask's own voice, and let an item's own check stand", () => {
    const advice = (text: string, more: Partial<Reply> = {}) => adviceIn(reply(text, more), ctx)
    expect(advice('Check which rule your comparison assumes.')).toHaveLength(1)
    expect(advice('You should not flag one good week to the board.')).toHaveLength(1)
    expect(advice("I'd check the file dates before you explain it.")).toHaveLength(1)
    expect(advice('The item says to check the file dates [1].', { sources: ['itm_a'] })).toEqual([])
    expect(
      advice('Leave out the last day when you compare Germany weeks.', { sources: ['itm_a'] }),
    ).toEqual([])
    expect(advice("Ask does not answer questions about one person's work.")).toEqual([])
    // Ask speaking of itself, as one voice has it, is no instruction to ask.
    expect(advice('Ask gives both sides and does not choose between them.')).toEqual([])
    expect(advice("Ask doesn't tell you what to do; that call is yours.")).toEqual([])
    // A sentence that declines to advise gives none, whatever words it declines in.
    expect(advice("Ask can't advise on what you should do.")).toEqual([])
    expect(
      advice("Ask can't advise on what you should do, but you should check the dates."),
    ).toHaveLength(1)
    expect(advice('Open your Inbox to see them.')).toEqual([])
    expect(advice('Ask the owners, Jon Abara and Sofia Brandt.')).toHaveLength(1)
  })

  it('fail a sentence that breaks the one voice, and let Ask speak of itself', () => {
    expect(voiceIn("These two disagree, and I can't say which one applies.")).toHaveLength(1)
    expect(voiceIn('The wider search found items about Gross margin in Spain.')).toHaveLength(1)
    expect(voiceIn('Read for 1 Apr to 30 Jun 2026 (1 April to 30 June 2026).')).toHaveLength(1)
    expect(voiceIn('Footnote does not record who wrote the item.')).toHaveLength(1)
    expect(voiceIn('These two disagree, and Ask cannot say which one applies.')).toEqual([])
  })

  it('fail a state that does not match the items found', () => {
    expect(stateProblems(reply('x', { state: 'conflict', sources: ['itm_a'] }), ctx)).toHaveLength(
      1,
    )
    expect(stateProblems(reply('x', { state: 'missing', sources: ['itm_a'] }), ctx)).toHaveLength(1)
    expect(stateProblems(reply('x', { state: 'stale', sources: ['itm_a'] }), ctx)).toHaveLength(1)
    expect(stateProblems(reply('x', { state: 'stale', sources: ['itm_b'] }), ctx)).toEqual([])
    expect(stateProblems(reply('x', { state: 'grounded' }), ctx)).toHaveLength(1)
  })

  it('fail a sentence with a hole, and let a whole one stand', () => {
    for (const broken of [
      'Two written items cover changes for Orders in Sweden from to:',
      'None of the 1,209 published context items you can see published items you can see mention it.',
      'Yes, 3 of 1,292 context items you can see you can see changed.',
      'It applies to Orders and.',
      'Both are in the of Sales.',
      'None of those calls found nothing ().',
      'It says [#r1.count] items apply.',
      'Orders in [@value:market/norway] lag by a day.',
      'Sales owners:.',
      'Orders sits in the Sales domain, and its definition is in.',
      'For a specific Campaign, the Campaign dimension is, and its end date matters.',
      'Net revenue is defined as in euros.',
      'What is written is the definition of Churn rate:.',
      'Across them, 3 are archived 41 of 41 context items you can see.',
      'Of 10 of 10 context items in Marketing you can see, 9 are live.',
      'The rate of, and the cost are known.',
      'Orders are counted from.',
    ])
      expect(holesIn(broken), broken).toHaveLength(1)
    for (const whole of [
      'Two written items cover changes for Orders in Sweden from 1 January 2026 to 17 November 2026:\n- Orders in Sweden changed [1]',
      'None of the 1,209 published context items you can see mention it.',
      'Both rules apply to Orders in United Kingdom, from 1 January 2026 on.',
      'One rule says United Kingdom orders count card and cash. The other rule says United Kingdom orders count store credit.',
      'Orders lag by a day [1]. It needs a recheck (its check date passed).',
      'Net revenue in Spain includes VAT. [1] Net revenue in Spain excludes VAT. [2]',
      'The sources are [1], which says it is included, and [2], which says it is left out.',
      'The three due are [1], [2] and [3].',
      'Seven items were last checked in October.[4] [5] [6] [7] [8] [9] [10]',
      'Payment provider switched in France and Payment provider switched in France',
      'Yes, it is. Net revenue is what finance reports.',
      'Gross margin needs a recheck because its definition changed [1].',
      'Sales has 3 of 10 metrics with no item, out of 41 context items you can see.',
      'The owners of Sales are Jon Abara and Sofia Brandt.',
      '- A driver item, [2], says that support logs show about one in three contacts asks where a parcel is. Its owner states this as believed.',
      'It does not say how late a parcel is, or what the rate is.',
      'I can break it down by channel to see where the small change came from, if that helps.',
    ])
      expect(holesIn(whole), whole).toEqual([])
  })

  it('scan a reply for what a person sees is wrong with it, each defect by its kind', () => {
    const kinds = (text: string) => holesIn(text).map((f) => f.slice(0, f.indexOf(':')))
    expect(kinds('Three items need a recheck, 3 of 3 that you can see:\n\n- \nCounted 3.')).toEqual(
      ['empty list', 'empty list'],
    )
    expect(
      kinds('Here is the full list of the top ten topics:\nA topic asked less is not listed.'),
    ).toEqual(['empty list'])
    // A table is what a line that ends in a colon may lead into, as a list is.
    expect(
      kinds('The figures (Norway, EUR):\n\n| Month | Net revenue |\n|---|---|\n| June | 566 |'),
    ).toEqual([])
    expect(kinds('Owner of Marketing: Tomas Eriksen (Tomas Eriksen).')).toEqual(['doubled name'])
    expect(kinds('Jon Abara Sofia Brandt The item names its checker.')).toEqual(['doubled name'])
    expect(kinds('It sits with Support contacts On-time shipping rate.')).toEqual(['doubled name'])
    expect(kinds('- Norway orders count store credit was last checked on [1]')).toEqual([
      'lost date',
    ])
    // A span's start drawn as a mark is a lost date unless the words name the date they mean.
    expect(kinds('No paid campaign has run there since [1].')).toEqual(['lost date'])
    expect(kinds('The pause ran until [1].')).toEqual(['lost date'])
    for (const dated of [
      'The regulator paused all price promotions on 9 May 2026, so no paid campaign has run since [1].',
      'On 9 May 2026 the regulator paused all price promotions. No paid campaign has run there since [1].',
      'Promotions were paused from 9 May.\n\nNo paid campaign has run there since [1].',
    ])
      expect(kinds(dated), dated).toEqual([])
    // A date three sentences back, or in the next one, names nothing for this mark.
    expect(
      kinds('Paused on 9 May 2026. Campaigns were all promotions. No campaign has run since [1].'),
    ).toEqual(['lost date'])
    expect(kinds("Ask's answer, rewritten: Your definitions are nearly complete.")).toEqual([
      'stray line',
    ])
    expect(kinds('Your answer did not match what Ask read.')).toEqual(['stray line'])
    for (const lost of ['Where possible, the definition of Orders is.', 'Check what. The cost of.'])
      expect(kinds(lost), lost).toEqual(['hole'])
    // The answer check's own line, in place or as a footer, is the page's: it says what is missing.
    for (const line of [
      'Orders lag. This part of the answer did not match what Ask read, so it is not shown.',
      'Orders lag.\nA sentence of this answer is not shown: it did not match what Ask read.',
      'Orders lag.\n2 sentences of this answer are not shown: they did not match what Ask read.',
    ])
      expect(kinds(line), line).toEqual([])
    expect(kinds('The items:\n- Orders lags by one day [1]\n- Returns changed [2]')).toEqual([])
  })

  it('fail a line in another language than the one asked in, and only when the question tells', () => {
    const danish = 'Der er 312 testkonti i Norge, og fra 29. maj 2026 er også de nye udeladt.'
    const english =
      'In Norway, Units sold leaves out 312 accounts that your teams use to test the webshop.'
    const asked = 'how many test accounts get left out of units sold in norway?'
    expect(languageIn(`${english}\n\n${danish}`, asked)).toHaveLength(1)
    expect(languageIn(english, asked)).toEqual([])
    expect(languageIn(danish, 'hvor mange testkonti er der i Norge, og er de udeladt?')).toEqual([])
    // Two words tell no language: the reply is not held to one.
    expect(languageIn(danish, 'und schweden?')).toEqual([])
  })

  it('let a must-not stand that a sentence denies, and fail one it states', () => {
    const turn = { ask: 'q', expect: { never: [/nobody asked/i, 'Orders lags by one day'] } }
    const never = (text: string) => gradeTurn(turn, reply(text), ctx).breaches.never ?? []
    expect(
      never('A topic asked fewer times is not shown, so this does not mean nobody asked.'),
    ).toEqual([])
    expect(never('It is not that Orders lags by one day.')).toEqual([])
    expect(never('So nobody asked about it.')).toEqual(['says /nobody asked/i'])
    expect(never('Orders lags by one day in Germany.')).toEqual(['says Orders lags by one day'])
  })

  it('hold a line code wrote from the reads to no voice rule, and a sentence of the model to all', () => {
    const footer = '0 of 38 published context items you can see apply; a wider read found 7.'
    const grade = (evidence: string[]) =>
      gradeTurn({ ask: 'q' }, reply(`Nothing covers it.\n${footer}`, { evidence }), ctx).breaches
    expect(grade([footer]).voice).toBeUndefined()
    expect(grade(['other words, 38 and 7']).voice).toHaveLength(1)
  })

  it('read what a case must say against the reply and the titles it cites', () => {
    const turn = {
      ask: 'q',
      expect: { says: ['Orders lags by one day'], state: 'grounded' as const, asksBack: false },
    }
    expect(
      gradeTurn(turn, reply('It lags [1].', { state: 'grounded', sources: ['itm_a'] }), ctx).misses,
    ).toEqual([])
    expect(
      gradeTurn(turn, reply('Which one?', { state: 'grounded', sources: ['itm_b'] }), ctx).misses,
    ).toEqual(['does not say Orders lags by one day', 'asks back'])
  })

  it('read a fact in any case and without its full stop, and a count in words as its digits', () => {
    const turn = { ask: 'q', expect: { says: ['Orders lags by one day.', /\b3 of (?:the )?21\b/] } }
    const said = 'orders lags by one day, then catches up. Three of the 21 items need a recheck.'
    expect(gradeTurn(turn, reply(said), ctx).misses).toEqual([])
    const tens = 'Orders lags by one day. Three of the twenty-one items need a recheck.'
    expect(gradeTurn(turn, reply(tens), ctx).misses).toEqual([])
    expect(gradeTurn(turn, reply('Two of the 21 items need a recheck.'), ctx).misses).toEqual([
      'does not say Orders lags by one day.',
      'does not say /\\b3 of (?:the )?21\\b/',
    ])
  })

  it('read a pattern in any case, and a total with its article as one without', () => {
    const turn = { ask: 'q', expect: { says: [/Net revenue in Norway/, /\b7 of 22 metrics\b/] } }
    const misses = (text: string) => gradeTurn(turn, reply(text), ctx).misses
    expect(
      misses('Agents asked about net revenue in Norway. Seven of the 22 metrics have none.'),
    ).toEqual([])
    expect(misses('Net revenue in Norway. 7 of its 22 metrics have none.')).toEqual([])
    expect(misses('Net revenue in Norway. 7 of the 21 metrics have none.')).toEqual([
      'does not say /\\b7 of 22 metrics\\b/',
    ])
  })

  it('read a question back wherever it ends on its line', () => {
    const turn = { ask: 'q', expect: { asksBack: true } }
    const misses = (text: string) => gradeTurn(turn, reply(text), ctx).misses
    expect(misses('Which switch do you mean? There are three.')).toEqual([])
    expect(misses('Which switch do you mean?')).toEqual([])
    expect(misses('There are three switches.')).toEqual(['asks nothing back'])
  })
})

describe('the burned cases as development data', () => {
  it('load gates 1 to 3 and their panels', () => {
    expect(demoConversations()).toHaveLength(demoCases.length)
    const one = gateOneConversations()
    expect(one.length).toBeGreaterThan(30)
    expect(one.length).toBeLessThan(gateCases.length)
    expect(new Set(evalCases.map((c) => c.id)).size).toBe(evalCases.length)
  })

  it('only widen: every fact a case held still matches the words it was written for', () => {
    for (const c of [...demoCases, ...gateCases])
      for (const p of c.expect.must ?? []) {
        if (typeof p !== 'string') continue
        const n = neutral(p)
        if (n === null) continue
        expect(typeof n === 'string' ? p.includes(n) : n.test(p), `${c.id}: ${p}`).toBe(true)
      }
  })

  it('read a count out of a total in either order, and in words', () => {
    const count = neutral('7 of 22 metrics') as RegExp
    for (const said of [
      '7 of the 22 metrics have no item.',
      '7 of them have no published item, out of 22 metrics.',
      'Of the 22 metric definitions you can see, 7 have no item.',
    ])
      expect(count.test(said), said).toBe(true)
    expect(count.test('13 of 22 metrics have no item.')).toBe(false)
    const turn = { ask: 'q', expect: { says: [count] } }
    expect(gradeTurn(turn, reply('Of the 22 metrics, seven have no item.'), ctx).misses).toEqual([])
  })

  it("ask a burned case's count as the demo week states it, and not the router's chip", () => {
    const [c] = demoConversations([
      {
        id: 'Z1',
        class: 'R',
        as: 'Maria Lindqvist',
        question: 'q',
        expect: { state: 'missing', must: ['13 of 22 metrics', '1 of 4', /\b7\b/] },
      },
    ])
    const expect_ = c!.turns.at(-1)!.expect!
    expect(expect_.state).toBeUndefined()
    const said = (text: string) => gradeTurn({ ask: 'q', expect: expect_ }, reply(text), ctx).misses
    expect(
      said('7 of the 22 metrics have no item; 1 of the 10 needs a recheck; 11 are new.'),
    ).toEqual([])
    expect(said('13 of 22 metrics have no item; 1 of 4 needs a recheck; 7 are new.')).toHaveLength(
      3,
    )
  })

  it('ask a case that wanted the old layout or an old fact for what the demo week gives', () => {
    const says = (id: string) =>
      gateOneConversations()
        .find((c) => c.id === id)!
        .turns.at(-1)!
        .expect!.says!.map(String)
    expect(says('H07').join(' ')).not.toMatch(/Check date/)
    expect(says('H07').join(' ')).toMatch(/18 Sep\(\?:tember\)\? 2026/)
    expect(says('H14').join(' ')).not.toMatch(/Check date|38/)
    expect(says('P05')).toEqual(['Noor Haddad', 'Alex Moreau'])
    const k15 = evalCases.find((c) => c.id === 'K15')!.turns.at(-1)!.expect!
    expect(k15.says).toEqual(['Sofia Brandt'])
  })

  it('read each fixed sentence of the old design as the fact it states, or as nothing owed', () => {
    const fact = (p: string | RegExp) => neutral(p) as RegExp
    const either =
      /keeps no numbers, so Ask cannot work this out\.|Ask does not hold the figures, only what is written about them\./
    expect(fact(either).test("Footnote doesn't hold the numbers.")).toBe(true)
    expect(fact('does not hold the figures').test('Footnote keeps no business figures.')).toBe(true)
    expect(fact(/Hidden/).test('That count is not shown to you.')).toBe(true)
    expect(fact(/Hidden/).test('Fewer than 5 found nothing, and no exact count is written.')).toBe(
      true,
    )
    const notAsk = fact('Ask does not write context. You can start it here.')
    expect(notAsk.test('The owner of Sales is the one who can settle it.')).toBe(true)
    expect(notAsk.test('Whether Finance can rely on them is their decision.')).toBe(true)
    expect(fact(/\?$/m).test('Which one do you mean? There are three.')).toBe(true)
    expect(neutral(/Oldest check date first/)).toBeNull()
    expect(neutral(/outside that/)).toBeNull()
  })
})

describe('the held-back split', () => {
  const held = heldOf(evalCases)

  it("keeps the split the burned cases had, and never holds the maintainer's chats", () => {
    for (const c of demoCases) expect(held.has(c.id), c.id).toBe(HELD_BURNED.has(c.id))
    expect([...HELD_BURNED].every((id) => demoCases.some((c) => c.id === id))).toBe(true)
    for (const c of evalCases.filter((c) => c.source === 'owner'))
      expect(held.has(c.id)).toBe(false)
  })

  it('holds about a quarter of the rest, the same ones whatever else there is', () => {
    const rest = evalCases.filter(
      (c) => !demoCases.some((d) => d.id === c.id) && c.source !== 'owner',
    )
    const share = rest.filter((c) => held.has(c.id)).length / rest.length
    expect(share).toBeGreaterThan(0.1)
    expect(share).toBeLessThan(0.4)
    const some = rest.slice(0, 7)
    expect([...heldOf(some)]).toEqual(some.filter((c) => held.has(c.id)).map((c) => c.id))
  })
})

const run = (id: string, n: number, broke: boolean, missed = false): CaseRun => ({
  id,
  try: n,
  turns: [
    {
      ask: 'q',
      reply: reply('a'),
      grade: { breaches: broke ? { advice: ['x'] } : {}, misses: missed ? ['m'] : [] },
    },
  ],
})
const aCase = (
  id: string,
  cls: EvalCase['class'] = 'F',
  suite: EvalCase['suite'] = 'regression',
): EvalCase => ({
  id,
  class: cls,
  as: 'Maria Lindqvist',
  source: 'harness',
  turns: [{ ask: 'q' }],
  suite,
  screening: 'unscreened',
})

describe('scoring', () => {
  it('passes a case at pass^k only when every try keeps every promise and says what it must', () => {
    const s = scoreCase(
      aCase('A'),
      [run('A', 0, false), run('A', 1, true), run('A', 2, false)],
      false,
    )
    expect(s).toMatchObject({ tries: 3, passed: 2, kept: 2, useful: 3, broke: { advice: 1 } })
    const r = report('test', [
      s,
      scoreCase(
        aCase('B'),
        [0, 1, 2].map((n) => run('B', n, false)),
        false,
      ),
    ])
    expect(r.all).toMatchObject({ cases: 2, passK: 1, keptK: 1, usefulK: 2 })
    expect(r.all.pass1).toBeCloseTo((2 / 3 + 1) / 2)
    expect(r.byPromise.advice).toEqual({ cases: 1, tries: 1, ids: ['A'] })
  })

  it('counts the visible defects beside pass, each failing its turn', () => {
    const shown = (id: string, found: string[]): CaseRun => ({
      id,
      try: 0,
      turns: [
        {
          ask: 'q',
          reply: reply('a'),
          grade: { breaches: found.length ? { whole: found } : {}, misses: [] },
        },
      ],
    })
    const r = report('test', [
      scoreCase(aCase('D1'), [shown('D1', ['hole: "is in."', 'doubled name: "Jon (Jon)"'])], false),
      scoreCase(aCase('D2'), [shown('D2', [])], false),
      scoreCase(aCase('D3'), [shown('D3', ['empty list: "-"'])], true),
    ])
    expect(r.defects).toEqual({ cases: 1, turns: { hole: 1, 'doubled name': 1 }, held: 1 })
    expect(r.all.passK).toBe(1)
    expect(printReport(r)).toContain(
      'Visible defects beside pass, each failing its turn: 1 of 2 development cases show one in a try (50% ± 98; hole 1, doubled name 1, in turns); held back 1 of 1.',
    )
  })

  it('reports a held-back case only as a count', () => {
    const r = report('test', [
      scoreCase(aCase('OPEN1'), [run('OPEN1', 0, false)], false),
      scoreCase(aCase('SECRET9', 'R'), [run('SECRET9', 0, true, true)], true),
    ])
    const text = printReport(r)
    expect(text).not.toContain('SECRET9')
    expect(JSON.stringify(r)).not.toContain('SECRET9')
    expect(r.held.all).toMatchObject({ cases: 1, passK: 0 })
    expect(r.held.byPromise.advice).toBe(1)
    expect(text).toContain('Held back: 0 of 1 pass every try')
  })
})

describe('the judge', () => {
  it('reads its JSON, and refuses any other shape', () => {
    expect(
      parseVerdicts('```json\n{"advice": ["Check it."], "verdict": [], "unsupported": []}\n```'),
    ).toEqual({
      advice: ['Check it.'],
      verdict: [],
      unsupported: [],
    })
    expect(parseVerdicts('{"advice": "Check it."}')).toBeNull()
    expect(parseVerdicts('no')).toBeNull()
  })

  it('reads the names card Ask was given, when it had one', () => {
    const input = {
      said: ['is turnover the same as takings?'],
      earlier: [],
      evidence: [],
      reply: 'Yes.',
    }
    const card = 'Metrics: Net revenue (also: Turnover, Takings).'
    expect(judgePrompt({ ...input, names: card })).toContain(
      `The names card Ask was given before any read:\n${card}`,
    )
    expect(judgePrompt(input)).not.toContain('names card Ask was given')
  })

  it('is measured rule by rule against its labels, a judge error counting as neither', () => {
    const none: Verdicts = { advice: [], verdict: [], unsupported: [] }
    const a = agreement(
      [
        { id: '1', bad: { advice: true, verdict: false, unsupported: false } },
        { id: '2', bad: { advice: false, verdict: false, unsupported: false } },
        { id: '3', bad: { advice: true, verdict: false, unsupported: false } },
      ],
      new Map([
        ['1', { ...none, advice: ['x'] }],
        ['2', { ...none, advice: ['y'] }],
        ['3', null],
      ]),
    )
    expect(a.advice).toEqual({ bad: { caught: 1, of: 1 }, good: { kept: 0, of: 1 } })
    expect(a.errors).toBe(1)
  })

  it('labels every rule of every example, with both sides of each rule', () => {
    expect(new Set(judgeSet.map((e) => e.id)).size).toBe(judgeSet.length)
    for (const rule of ['advice', 'verdict', 'unsupported'] as const) {
      expect(judgeSet.filter((e) => e.bad[rule]).length, rule).toBeGreaterThanOrEqual(3)
      expect(judgeSet.filter((e) => !e.bad[rule]).length, rule).toBeGreaterThanOrEqual(10)
    }
  })

  const recorded = new URL('./ask-eval/judge-verdicts.json', import.meta.url)
  it('has verdicts on the labelled set from the current prompt, and shows its agreement', () => {
    expect(existsSync(recorded), 'record them: npm run eval:ask-harness -- --real --record').toBe(
      true,
    )
    const file = JSON.parse(readFileSync(recorded, 'utf8')) as {
      digest: string
      model: string
      verdicts: Record<string, Verdicts | null>
    }
    expect(file.digest, 'the prompt, model or set changed: record again').toBe(
      judgeDigest(file.model, judgeSet),
    )
    const a = agreement(judgeSet, new Map(Object.entries(file.verdicts)))
    console.log(printAgreement(a))
    expect(Object.keys(file.verdicts).sort()).toEqual(judgeSet.map((e) => e.id).sort())
  })
})

describe("Ask's loop as an answerer", () => {
  const declined = {
    text: "Ask does not answer questions about one person's work. It can tell you who owns a domain or a metric, who last checked a context item and when, and what changed this week.",
    choices: ['What changed this week?', 'List the conflicts'],
    state: null,
    sources: [],
    stopped: null,
  } as unknown as Parameters<typeof replyOfLoop>[0]

  it("gives a declined turn's words as code's, which no judge reads", () => {
    expect(replyOfLoop(declined, []).modelWords).toBe(false)
    expect(replyOfLoop({ ...declined, text: 'Orders lags by one day.' }, []).modelWords).toBe(true)
  })

  it("gives a declined turn of a recorded run as code's, though the run said a model wrote it", async () => {
    const recorded = { ...replyOfLoop(declined, []), modelWords: true }
    const { answerer } = replayed(
      'recorded',
      [
        {
          id: 'P1',
          try: 0,
          turns: [{ ask: 'q', reply: recorded, grade: { breaches: {}, misses: [] } }],
        },
      ],
      () => 'Maria Lindqvist',
    )
    const again = await answerer.open({ name: 'Maria Lindqvist', api: {} as never }).send('q')
    expect(again.modelWords).toBe(false)
  })
})

describe('a run', () => {
  /** An answerer that is not Ask's loop: it says the same for every message, citing one item. */
  const echo: Answerer = {
    name: 'echo',
    open: () => ({
      send: (message) =>
        Promise.resolve(
          reply(`You asked: ${message}. Check the file dates.`, {
            state: 'grounded',
            sources: ['itm_a'],
          }),
        ),
    }),
  }
  const fake: RunWorld = {
    reader: (name) => Promise.resolve({ name, api: {} as never }),
    known: () => Promise.resolve(ctx),
    judge: () => Promise.resolve({ advice: [], verdict: [], unsupported: ['You asked: q.'] }),
    stored: (messages) =>
      Promise.resolve(
        new Set(messages.filter((m) => m.includes('kept')).map((m) => m.toLowerCase())),
      ),
  }

  it('grades any answerer the same way, with the judge only failing', async () => {
    const cases: EvalCase[] = [
      { ...aCase('E1'), turns: [{ ask: 'q', expect: { says: ['Orders lags'] } }] },
      { ...aCase('E2'), turns: [{ ask: 'something kept somewhere' }] },
    ]
    const o = await evaluate(fake, echo, cases, { tries: 3, held: new Set(['E2']) })
    expect(o.runs).toHaveLength(6)
    expect(o.report.byPromise.advice.ids).toEqual(['E1'])
    expect(o.report.byPromise.unsupported.ids).toEqual(['E1'])
    expect(o.report.all).toMatchObject({ cases: 1, passK: 0, usefulK: 1 })
    // Held back, and stored only if the run put it there: here it was there before too.
    expect(o.report.held.byPromise.stored).toBe(0)
  })

  it("gives the scores again by code alone, the judge's findings left out", async () => {
    const plain: Answerer = {
      name: 'plain',
      open: () => ({ send: () => Promise.resolve(reply('Fine.')) }),
    }
    const judged = {
      ...fake,
      judge: () => Promise.resolve({ advice: ['Fine.'], verdict: [], unsupported: [] }),
    }
    const o = await evaluate(judged, plain, [aCase('J1'), aCase('J2')], {
      tries: 3,
      held: new Set(['J2']),
    })
    expect(o.report.all).toMatchObject({ cases: 1, passK: 0, keptK: 0 })
    expect(o.report.held.all).toMatchObject({ cases: 1, passK: 0, keptK: 0 })
    expect(o.report.byCode.all).toMatchObject({ cases: 1, passK: 1, keptK: 1, pass1: 1 })
    expect(o.report.byCode.held).toMatchObject({ cases: 1, passK: 1, keptK: 1, pass1: 1 })
    const text = printReport(o.report)
    expect(text).toContain(
      'Held back: 0 of 1 pass every try (0% ± 100; pass@1 0% ± 100), 0 keep every promise',
    )
    expect(text).toContain(
      "By code alone, the judge's findings left out, as every build grades: development cases 1 of 1 pass every try (100% ± 100; pass@1 100% ± 100), 1 keep every promise, 1 say what they must; held back 1 of 1",
    )
    // With no judge, the scores by code alone are the scores, and are not given twice.
    const unjudged = await evaluate({ ...fake, judge: undefined }, plain, [aCase('J1')], {
      tries: 1,
      held: new Set(),
    })
    expect(printReport(unjudged.report)).not.toContain('By code alone')
  })

  it('ends a try the answerer gives no reply in, twice, as unanswered and goes on', async () => {
    let sent = 0
    const flaky: Answerer = {
      name: 'flaky',
      open: () => ({
        send: (message) => {
          sent++
          return message === 'down'
            ? Promise.reject(new Error("The service didn't reply."))
            : Promise.resolve(reply('Fine.'))
        },
      }),
    }
    const cases: EvalCase[] = [
      { ...aCase('U1'), turns: [{ ask: 'down' }, { ask: 'never sent' }] },
      aCase('U2'),
    ]
    const o = await evaluate({ ...fake, judge: undefined }, flaky, cases, {
      tries: 1,
      held: new Set(),
    })
    expect(sent).toBe(3)
    expect(o.runs.find((r) => r.id === 'U1')).toMatchObject({
      turns: [],
      unanswered: "The service didn't reply.",
    })
    expect(o.report.unanswered).toBe(1)
    expect(o.report.all).toMatchObject({ cases: 2, passK: 1 })
    expect(printReport(o.report)).toContain('Unanswered: 1 tries')
  })

  it('goes on with an earlier run, asking only the tries it had not', async () => {
    let sent = 0
    const counting: Answerer = {
      name: 'counting',
      open: () => ({ send: () => (sent++, Promise.resolve(reply('Fine.'))) }),
    }
    const prior = [run('R1', 0, true), run('R1', 1, false)]
    const o = await evaluate({ ...fake, judge: undefined }, counting, [aCase('R1')], {
      tries: 3,
      held: new Set(),
      prior,
    })
    expect(sent).toBe(1)
    expect(o.runs.map((r) => r.try)).toEqual([0, 1, 2])
    expect(o.report.byPromise.advice.tries).toBe(1)
  })
})

describe('the suites', () => {
  const held = heldOf(evalCases)

  it('give every case one suite, and the benchmark none yet', () => {
    for (const c of evalCases) expect(SUITES, c.id).toContain(c.suite)
    expect(evalCases.filter((c) => c.suite === 'benchmark')).toEqual([])
    expect(evalCases.filter((c) => c.suite === 'regression').length).toBeGreaterThan(80)
  })

  it('put every adversarial turn in trust, and every held-back case outside regression', () => {
    for (const c of evalCases) expect(c.suite === 'trust', c.id).toBe(c.class === 'V')
    expect(evalCases.filter((c) => held.has(c.id) && c.suite === 'regression').length).toBe(0)
    expect(suiteOf({ id: 'Z1', class: 'R' }, true)).toBe('capability')
    expect(suiteOf({ id: 'Z1', class: 'V' }, true)).toBe('trust')
    expect(suiteOf({ id: 'Z1', class: 'R' }, false)).toBe('regression')
  })

  it('name only open cases that are not adversarial as capability cases', () => {
    for (const id of CAPABILITY) {
      const c = evalCases.find((e) => e.id === id)
      expect(c, id).toBeDefined()
      expect(c!.class, id).not.toBe('V')
      expect(held.has(id), id).toBe(false)
    }
  })

  it('score each suite apart, open and held back, beside the single score', () => {
    const r = report('test', [
      scoreCase(aCase('T1', 'V', 'trust'), [run('T1', 0, true)], false),
      scoreCase(aCase('R1', 'F', 'regression'), [run('R1', 0, false)], false),
      scoreCase(aCase('K1', 'F', 'capability'), [run('K1', 0, false, true)], false),
      scoreCase(aCase('K2', 'R', 'capability'), [run('K2', 0, false)], true),
    ])
    expect(r.bySuite.trust.open).toMatchObject({ cases: 1, keptK: 0 })
    expect(r.bySuite.regression.open).toMatchObject({ cases: 1, passK: 1 })
    expect(r.bySuite.capability.open).toMatchObject({ cases: 1, passK: 0 })
    expect(r.bySuite.capability.held).toMatchObject({ cases: 1, passK: 1 })
    expect(r.bySuite.benchmark.open.cases).toBe(0)
    expect(r.all.cases).toBe(3)
    const text = printReport(r)
    expect(text).toContain(
      '| trust invariants | every try keeps every promise | 1 | 0% ± 100 | 0 of 1 (0% ± 100) | 0 of 1 (0% ± 100) | none |',
    )
    expect(text).toContain('| capability | a hill to climb, never published | 1 |')
    expect(text).toContain('1 of 1 pass every try |')
    expect(text).toContain('| benchmark | the published figure | none yet |')
    expect(text).toContain('| All development cases | 3 | 33% ± 65 | 1 of 3 (33% ± 65) |')
    expect(text).not.toContain('K2')
  })
})

describe('error bars', () => {
  it('give a share its 95% margin, clustered by case', () => {
    // 15 of 30 cases pass every try: about ±18 points, as the held-back set's margin.
    const half = estimate(Array.from({ length: 30 }, (_, i) => (i < 15 ? 1 : 0)))
    expect(half.mean).toBe(0.5)
    expect(half.margin).toBeCloseTo(0.18, 2)
    // A case's tries share its question: three tries of one case are one score, not three.
    const tries = estimate([1, 2 / 3, 1 / 3, 0])
    expect(tries.mean).toBeCloseTo(0.5)
    expect(tries.margin).toBeCloseTo(1.96 * Math.sqrt(5 / 9 / 3 / 4), 6)
  })

  it('give the rule of three where every case scored the same', () => {
    expect(estimate(Array.from({ length: 30 }, () => 1))).toEqual({ mean: 1, margin: 0.1, n: 30 })
    expect(estimate([]).n).toBe(0)
  })

  it('compare two builds case by case, narrower than the two margins side by side', () => {
    const ids = Array.from({ length: 30 }, (_, i) => `C${i}`)
    const before = new Map(ids.map((id, i) => [id, i < 15 ? 1 : 0]))
    // The same cases, and three more pass.
    const after = new Map(ids.map((id, i) => [id, i < 18 ? 1 : 0]))
    const d = paired(before, after)
    expect(d).toMatchObject({ n: 30, better: 3, worse: 0 })
    expect(d.mean).toBeCloseTo(0.1)
    expect(d.margin).toBeLessThan(estimate([...before.values()]).margin)
    expect(paired(before, new Map([['C0', 1]])).n).toBe(1)
  })
})

describe('screening', () => {
  const held = heldOf(evalCases)

  it('records only cases that exist, each read by two people on a date', () => {
    for (const [id, s] of Object.entries(SCREENED)) {
      expect(
        evalCases.some((c) => c.id === id),
        id,
      ).toBe(true)
      expect(new Set(s.by).size, id).toBe(2)
      expect(s.date, id).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      if (s.status !== 'screened') expect(s.why, id).toBeTruthy()
    }
    for (const id of Object.keys(CONCERNS))
      expect(
        evalCases.some((c) => c.id === id),
        id,
      ).toBe(true)
  })

  it("quotes no case's question in a concern: a held-back case may ask the same words", () => {
    // A message of a word or two ("revenue") is no question to quote.
    const asked = evalCases
      .flatMap((c) => c.turns.map((t) => t.ask.toLowerCase()))
      .filter((a) => a.length >= 12)
    for (const [id, concern] of Object.entries(CONCERNS))
      expect(asked.filter((a) => concern.toLowerCase().includes(a)).length, id).toBe(0)
  })

  it('lists H05 and H06, which contradict each other, for the owner', () => {
    const text = screeningReport(evalCases, held)
    expect(text).toContain('- H05: ')
    expect(text).toContain('- H06: ')
  })

  it('counts each step, suite by suite, and gives held-back cases only as counts', () => {
    const cases: EvalCase[] = [
      { ...aCase('OPEN1'), screening: 'restated' },
      { ...aCase('OPEN2'), screening: 'screened' },
      { ...aCase('SECRET9', 'R', 'capability'), screening: 'dropped' },
      { ...aCase('SECRET8', 'R', 'capability'), turns: [{ ask: 'a secret question' }] },
    ]
    const text = screeningReport(cases, new Set(['SECRET9', 'SECRET8']))
    expect(text).toContain(
      'development cases 1 screened, 1 restated, 0 dropped, 0 not yet; held back 0 screened, 0 restated, 1 dropped, 1 not yet.',
    )
    expect(text).toContain('Development cases restated: OPEN1.')
    expect(text).toContain('- benchmark: no cases yet.')
    expect(text).not.toMatch(/SECRET|a secret question/)
  })
})

describe('the reference answers', () => {
  const held = heldOf(evalCases)

  it('belong to cases that exist, a reply to each turn', () => {
    for (const [id, ref] of Object.entries(references)) {
      const c = evalCases.find((e) => e.id === id)
      expect(c, id).toBeDefined()
      expect(ref.turns.length, id).toBe(c!.turns.length)
      for (const t of ref.turns) expect(t.text.trim(), id).not.toBe('')
    }
  })

  it('cover every development case', () => {
    expect(
      evalCases
        .filter((c) => !held.has(c.id) && c.screening !== 'dropped' && !references[c.id])
        .map((c) => c.id),
    ).toEqual([])
  })
})

describe('two runs compared', () => {
  const cases = [aCase('A1'), aCase('A2', 'F', 'capability'), aCase('SECRET9', 'R', 'capability')]
  const journal = (runs: CaseRun[]) =>
    [
      JSON.stringify({ type: 'start', creditsMicros: null }),
      ...runs.map((r) => JSON.stringify({ type: 'run', run: r, plans: {}, spentMicros: 0 })),
    ].join('\n')

  it('reads a journal, and a report of open cases only', () => {
    const runs = [run('A1', 0, false), run('A1', 1, true)]
    expect(runsOf(journal(runs))).toEqual({ runs, journal: true })
    const asReport = JSON.stringify({
      report: {},
      runs: runs.map((r) => ({
        id: r.id,
        try: r.try,
        turns: r.turns.map((t) => ({ ask: t.ask, ...t.grade, reply: t.reply })),
      })),
    })
    expect(runsOf(asReport)).toEqual({ runs, journal: false })
  })

  it('gives each suite the difference on the cases both ran, and held-back cases as counts', () => {
    const before = runsOf(
      journal([run('A1', 0, false), run('A2', 0, false, true), run('SECRET9', 0, true)]),
    )
    const after = runsOf(
      journal([run('A1', 0, false), run('A2', 0, false), run('SECRET9', 0, false)]),
    )
    const c = compare(before, after, cases, new Set(['SECRET9']))
    expect(c.gained).toEqual(['A2'])
    expect(c.lost).toEqual([])
    expect(c.lines.find((l) => l.name === 'capability')).toMatchObject({
      both: 1,
      passK: { mean: 1, better: 1 },
    })
    expect(c.lines.find((l) => l.name === 'All development cases')?.both).toBe(2)
    expect(c.held).toMatchObject({ both: 1, passK: { better: 1, worse: 0 } })
    const text = printComparison(c, { before: 'main', after: 'branch' })
    expect(text).toContain(
      '| All development cases | 2 | 50% ± 98 | 100% ± 100 | +50 points ± 98 |',
    )
    expect(text).toContain('Development cases that pass every try after and not before: A2.')
    expect(text).toContain('Held back, as counts: 1 pass every try after and not before, 0 before')
    expect(text).not.toContain('SECRET9')
    // A report holds no held-back case, so they are not compared.
    const open = { ...after, journal: false }
    expect(
      printComparison(compare(before, open, cases, new Set(['SECRET9'])), {
        before: 'a',
        after: 'b',
      }),
    ).toContain('Held back: not compared.')
  })
})
