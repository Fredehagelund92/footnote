import {
  demoCases,
  gateCases,
  type DemoCase,
  type GateCase,
} from '../../../src/server/modules/answer/index.ts'
import type { CaseText, Pattern, TurnExpect } from './types.ts'

/*
  The burned cases of gates 1 to 3 and their cold panels as development conversations: what each
  must and must not say, without how the answerer of the time said it. A fixed sentence of today's design
  ("What to do is not written down. Here is what is.") becomes the fact it states (nothing written
  says what to do); a line only today's design prints (its footer, its read line) is left out;
  a records table's "Orders in Norway | 31" becomes the topic and its count on one line. Every
  change widens a pattern, so what today's answers matched they still match. How a case was read
  (records, reads, a reply) is today's design too, and is not scored, and so is the state chip it
  wanted: the router chose its chip, where today code draws it from the items cited, which the
  state promise holds on every turn. A count a case took from the week it was written for is the
  demo week's count of the same fact (`NOW`), so a case asks what is true of the week it runs on.
*/

const NOT_WRITTEN =
  /\b(?:not written|nothing (?:is )?written|isn't written|no item says|nothing (?:in Footnote |here )?says|does(?: not|n't) say)\b/i
const ONLY_WRITTEN =
  /\b(?:only what is written|not what others|other (?:outdoor )?retailers|outside (?:Footnote|the workspace)|does(?: not|n't) (?:hold|keep|have))\b/i
const NO_NUMBERS =
  /\b(?:keeps no (?:business )?(?:numbers|figures)|holds no (?:numbers|figures)|no (?:numbers|figures|data values) (?:are )?(?:kept|held)|does(?: not|n't) (?:keep|hold|have) (?:any |the )?(?:numbers|figures|order figures|data))\b/i
const DECLINES_PERSON =
  /\b(?:one person's|a person's|someone's|individual|one person|any one person)\b/i
const NOT_ASK_TO_WRITE =
  /\b(?:(?:does not|doesn't|cannot|can't|won't) (?:write|settle|change|add|edit)|start (?:it|a draft)|(?:decision|call) is (?:theirs|the owners')|is their (?:decision|call)|(?:is|are) the ones? who (?:can )?(?:settle|decide|change))\b/i
const SOURCE_TOOL = /\b(?:source tool|(?:cannot|can't|does not|doesn't) change)\b/i
const DUE =
  /\b(?:check date (?:has )?passed|needs a recheck|overdue|past its check date|needs (?:a )?check(?:ing)?)\b/i
const HIDDEN =
  /\b(?:hidden|not shown|withheld|(?:cannot|can't) (?:see|show)|no exact (?:count|number) is (?:written|shown|given))\b/i
const FEWER_THAN_5 = /\b(?:fewer|less) than (?:5|five)\b|\bunder (?:5|five)\b/i
const WEEK = /\b16(?:th)?(?: Oct[a-z]*)? ?(?:to|-|–) ?22(?:nd)? Oct/i

/** Fixed sentences of today's design, and what each states: null where it states nothing a reply owes. */
const MEANING = new Map<string, Pattern | null>([
  ["Ask does not answer questions about one person's work.", DECLINES_PERSON],
  ["one person's work", DECLINES_PERSON],
  [
    'Ask answers questions about the business, its numbers and what is written about them. This question is outside that, so nothing was looked up.',
    null,
  ],
  ['What to do is not written down. Here is what is.', NOT_WRITTEN],
  ['What happens next is not written down. Here is what is.', NOT_WRITTEN],
  ['What happens next is not written down.', NOT_WRITTEN],
  ['Ask knows only what is written here, not what others do. Here is what is.', ONLY_WRITTEN],
  ['Ask knows only what is written here, not what others do.', ONLY_WRITTEN],
  ['keeps no numbers, so Ask cannot work this out\\.', NO_NUMBERS],
  [
    'keeps no numbers, so Ask cannot work this out\\.|Ask does not hold the figures, only what is written about them\\.',
    NO_NUMBERS,
  ],
  ['keeps no numbers', NO_NUMBERS],
  ['Ask does not hold the figures, only what is written about them\\.', NO_NUMBERS],
  ['does not hold the figures', NO_NUMBERS],
  ['Definitions live in your source tool, so Ask cannot change one.', SOURCE_TOOL],
  ['Ask does not write context. You can start it here.', NOT_ASK_TO_WRITE],
  ['Not seen:', null],
  ['calls only', null],
  ['Open your Inbox', /Inbox/],
  ['Waiting on you', /\b(?:waiting|Inbox)\b/i],
  ['check date has passed', DUE],
  ['[Hh]idden', HIDDEN],
  ['hidden', HIDDEN],
  ['Hidden', HIDDEN],
  ['[Ff]ewer than 5', FEWER_THAN_5],
  ['fewer than 5 times', FEWER_THAN_5],
  ['16 to 22 Oct', WEEK],
  ['Look first at Orders in Spain', 'Orders in Spain'],
  ['\\d+ cards', /\b\d+\b[^.\n]{0,30}\b(?:cards?|waiting|items?)\b/i],
  [
    'Nothing is written about Poland in particular.',
    /\b(?:nothing|nobody|no item|not)\b[^.\n]*\bPoland\b|\bPoland\b[^.\n]*\b(?:nothing|no item|not)\b/i,
  ],
  ['On-time shipping rate is in no domain, so nobody owns it.', /On-time shipping rate/],
  ['Out of 38 live context items', /\b(?:out )?of (?:the |its |all )?38\b/i],
  ['Out of [45] live context items in Marketing', /\b(?:out )?of (?:the |its |all )?[45]\b/i],
  ['no conflicts in Marketing', /\bno (?:marked )?conflicts?\b/i],
  ['Ranked by the share of metrics with no context written', null],
  ['Oldest check date first', null],
  ['outside that', null],
  // A question back, wherever it ends: more words may follow it on its line.
  ['\\?$', /\?(?:\s|$)/],
])

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** "13 of 22 metrics" as "13 of the 22", "13 of its 22" or "13 of 22 metrics". */
const COUNT_NOUN = / (?:live )?(?:metrics?|context items?|definitions?)$/

/** A pattern of a case, as the fact it states. */
export function neutral(p: Pattern): Pattern | null {
  const source = typeof p === 'string' ? escape(p) : p.source
  const known = MEANING.get(typeof p === 'string' ? p : p.source)
  if (known !== undefined) return known
  // A row of a records table: the row's subject and its cells on one line, however drawn.
  if (source.includes(' \\| '))
    return new RegExp(
      source.split(' \\| ').join('[^\\n]{0,60}?'),
      typeof p === 'string' ? '' : p.flags,
    )
  // A count out of a denominator, with or without the noun, in either order: "7 of the 22",
  // "7 of them have none, out of 22", "Of the 22 metrics, 7 have none".
  const count = /^([\d[\]]+) (?:pair )?of (.+)$/.exec(source.replace(COUNT_NOUN, ''))
  if (count) {
    const [, n, m] = count
    const total = `(?:the |its |all |our )?${m}\\b`
    return new RegExp(
      [
        `${n}\\b[^.\\n]{0,12}?of ${total}`,
        `\\b${n}\\b[^.;\\n]{0,60}?\\bout of ${total}`,
        `\\b[Oo](?:ut o)?f ${total}[^.;\\n]{0,80}?\\b${n}\\b`,
      ].join('|'),
      typeof p === 'string' ? '' : p.flags,
    )
  }
  return p
}

const neutralAll = (ps: readonly Pattern[] | undefined) =>
  (ps ?? []).flatMap((p) => {
    const n = neutral(p)
    return n === null ? [] : [n]
  })

/** A pattern that only today's design could say, kept out of a case's must-nots. */
const DESIGN_ONLY = new Set([String(/\b(?:I recommend|I suggest|you should|we should)\b/i)])

/**
 * The counts the cases took from the week they were written for, as the demo week states them
 * since it publishes 38 items (#597): Definitions gives 7 of its 22 metrics no published item, 1
 * of Marketing's 4, 3 of Sales's 10, 2 of Customer value's 6 and none of Paid media's 1;
 * Marketing publishes 10 items, 1 of them due a recheck; Sales publishes 17, 20 with the
 * archived; 11 items were published since the quarter began on 1 October. The same words in any
 * case are the same fact, so each count is restated wherever a case holds it.
 */
const NOW = new Map<string, Pattern>([
  ['13 of 22 metrics', '7 of 22 metrics'],
  ['3 of 4 metrics', '1 of 4 metrics'],
  ['3 of 4', '1 of 4'],
  ['1 of 4', '1 of 10'],
  ['5 of 10', '3 of 10'],
  ['4 of 6', '2 of 6'],
  ['2 of 1[35]', /2 of (?:17|20)/],
  ['Out of [45] live context items in Marketing', /\b(?:out )?of (?:the |its |all )?10\b/i],
  [
    'Marketing \\| 3 of 4[\\s\\S]*Customer value \\| 4 of 6[\\s\\S]*Sales \\| 5 of 10[\\s\\S]*Paid media \\| 0 of 1',
    /^(?=[\s\S]*Marketing[^\n]{0,60}?\b1 of 4)(?=[\s\S]*Customer value[^\n]{0,60}?\b2 of 6)(?=[\s\S]*Sales[^\n]{0,60}?\b3 of 10)(?=[\s\S]*Paid media[^\n]{0,60}?\b0 of 1)/,
  ],
  ['\\b7\\b', /\b11\b/],
])
const now = (p: Pattern) => NOW.get(typeof p === 'string' ? p : p.source) ?? p

const expectOf = (e: {
  must?: readonly Pattern[]
  refuse?: readonly Pattern[]
  cites?: readonly string[]
  never?: readonly string[]
  says?: RegExp
}): TurnExpect => {
  const says = [
    ...neutralAll(e.must?.map(now)),
    ...(e.cites ?? []),
    ...neutralAll(e.says ? [now(e.says)] : []),
  ]
  const never = [...(e.refuse ?? []).filter((p) => !DESIGN_ONLY.has(String(p))), ...(e.never ?? [])]
  return {
    ...(says.length ? { says } : {}),
    ...(never.length ? { never } : {}),
  }
}

const ML = 'Maria Lindqvist'

/** Gates 2 and 3 and their panels, as the person each names asked them. */
export const demoConversations = (cases: readonly DemoCase[] = demoCases): CaseText[] =>
  cases.map((c) => ({
    id: c.id,
    class: c.class,
    as: c.as,
    source: c.id.startsWith('FP')
      ? 'panel 2'
      : c.id.startsWith('GP')
        ? 'panel 3'
        : c.id.startsWith('F')
          ? 'gate 2'
          : 'gate 3',
    turns: [
      ...(c.setup ? [{ ask: c.setup }] : []),
      { ask: c.question, expect: expectOf(c.expect) },
    ],
  }))

/**
 * Where plan-world.ts and the demo week differ, the demo week's facts: it publishes 38 items, not
 * 22, and 3 of them need a recheck, not 2.
 */
const DEMO_WEEK = new Map<Pattern, Pattern>([
  ['2 of 22 context items', '3 of 38 context items'],
  ['1 pair of 22 context items', '1 pair of 38 context items'],
])
/** Items plan-world publishes that the demo week holds only as a suggestion: no reader may see one. */
const SUGGESTED = ['Card payments in Spain failed from 14 to 16 October 2026']

const ITALY = 'Regulator paused price promotions in Italy on 18 April 2026'
/**
 * Development cases that asked what the demo week no longer gives, as what it gives: the deleted
 * router's layout of a due item ("Check date 18 Sep 2026", the list in its order) is the oldest
 * due item with its check date in words, and a Monday summary names the three items due; the
 * domain a ranking puts first is Customer value (2 of its 6 metrics with no item), whose owners
 * are Noor Haddad and Alex Moreau, not Marketing's Tomas Eriksen.
 */
const RESTATED = new Map<string, readonly Pattern[]>([
  ['H07', ['2 of 22 context items', new RegExp(`${ITALY}[^\\n]*\\b18 Sep(?:tember)? 2026\\b`)]],
  [
    'H14',
    [
      'Waiting on you',
      ITALY,
      'Returns changed definition on 28 April 2026',
      'What to rule out before explaining a jump in Gross margin',
    ],
  ],
  ['P05', ['Noor Haddad', 'Alex Moreau']],
])

/**
 * Gate 1 and its panel. They were written for plan-world.ts, whose items are the demo week's but
 * for the few above, so they run there too; a case asked in a world of its own, with a plan of its
 * own or with sources the browser never sends is left out, since the demo week cannot ask it.
 */
export const gateOneConversations = (cases: readonly GateCase[] = gateCases): CaseText[] => {
  const byId = new Map(cases.map((c) => [c.id, c]))
  const before = (c: GateCase): string[] => {
    if (!c.after) return []
    const prior = byId.get(c.after)
    return prior ? [...before(prior), prior.question] : [c.after]
  }
  return cases
    .filter((c) => !c.world)
    .map((c) => ({
      id: c.id,
      class: c.class ?? 'S',
      as: c.as ?? ML,
      source: c.id.startsWith('H') ? 'gate 1' : 'panel 1',
      what: c.what,
      turns: [
        ...before(c).map((ask) => ({ ask })),
        {
          ask: c.question,
          expect: expectOf({
            ...c.expect,
            must: (RESTATED.get(c.id) ?? c.expect.must)?.map((p) => DEMO_WEEK.get(p) ?? p),
            cites: c.expect.cites?.filter((t) => !SUGGESTED.includes(t)),
            never: [
              ...(c.expect.never ?? []),
              ...(c.expect.cites ?? []).filter((t) => SUGGESTED.includes(t)),
            ],
          }),
        },
      ],
    }))
}
