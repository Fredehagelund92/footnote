import { describe, expect, it } from 'vitest'
import type { LoopRun, LoopTurn } from '../../src/contract/answer.ts'
import {
  dimensionHue,
  dimensionOf,
  nounId,
  nounKindOf,
  termKeyOf,
} from '../../src/domain/ask-nouns.ts'
import {
  enumeration,
  itemRows,
  wordsOf,
  type WordsContext,
} from '../../src/server/modules/answer/loop-body.ts'
import { overviewTurn, turnOf, type MadeRead } from '../../src/server/modules/answer/index.ts'
import { linkedNames } from '../../src/server/modules/answer/loop-body.ts'

/*
  What code writes of an answer of Ask's loop from the model's words and the reads (FR-720), on a
  workspace that is not the demo's: its metric is Tickets closed, its dimensions Team and Sprint,
  its domain Support. Nothing here is about markets: a typed mention is checked against what a
  read named, a number against what a read holds, a list against what a read listed, and the
  evidence (the closest written, the owners, the definition, an overview) is the reads' own.
*/

const names = [
  { id: 'metric:tickets_closed', name: 'Tickets closed', of: null, type: null },
  { id: 'value:team/platform', name: 'Platform', of: 'Team', type: 'string' },
  { id: 'value:team/billing', name: 'Billing', of: 'Team', type: 'string' },
  { id: 'value:sprint/s41', name: 'Sprint 41', of: 'Sprint', type: 'time' },
  { id: 'domain:area_support', name: 'Support', of: null, type: null },
  { id: 'person:p_ada', name: 'Ada Okafor', of: null, type: null },
]
const outOf = { count: 12, of: 'published context items you can see' }
const row = (id: string, about: string[], extra: Record<string, unknown> = {}) => ({
  id,
  title: `Item ${id}`,
  summary: `What ${id} says.`,
  kind: 'rule',
  domain: 'Support',
  domainId: 'domain:area_support',
  about,
  checked: { role: 'the owner of Support', date: '2026-10-02' },
  outOfDate: null,
  ...extra,
})
/** A look-up of Tickets closed for Billing: what applies, what is nearby, who owns it. */
const lookup = (
  state: string,
  items: object[],
  nearby: { id: string; about: string[] }[] = [],
): MadeRead => ({
  tool: 'get_context',
  ref: 'r1',
  input: { about: 'tickets closed by billing' },
  result: {
    state,
    read: {
      words: 'tickets closed by billing',
      names: ['Tickets closed', 'Billing'],
      about: ['metric:tickets_closed', 'value:team/billing'],
      period: 'any date',
      assumedToday: false,
    },
    items,
    nearby: nearby.map((n) => ({
      ...n,
      title: `Item ${n.id}`,
      kind: 'rule',
      why: 'it applies to other values of a dimension the subject names',
      reason: 'values',
      domainId: 'domain:area_support',
    })),
    uncovered: [],
    wider: null,
    owners: [
      {
        domain: 'Support',
        owners: ['Ada Okafor'],
        id: 'domain:area_support',
        people: ['person:p_ada'],
        subject: true,
      },
    ],
    searched: [
      {
        words: 'tickets closed by billing',
        names: ['Tickets closed', 'Billing'],
        about: [],
        period: 'any date',
        kinds: ['event', 'warning', 'rule', 'guide'],
        domain: null,
        without: null,
        found: items.length,
      },
    ],
    outOf,
    more: 0,
    names,
    ids: [...items.map((i) => (i as { id: string }).id), ...nearby.map((n) => n.id)],
  },
})

const ctxOf = (made: MadeRead[]): WordsContext => {
  const t = turnOf('x', made, [])
  return {
    nouns: new Map(t.nouns.map((n) => [n.id, n])),
    known: new Set(made.flatMap((m) => (m.result as { ids: string[] }).ids)),
    reads: made.map((m) => ({ ref: m.ref!, tool: m.tool, result: m.result })),
    digits: new Set(JSON.stringify(made.map((m) => m.result)).match(/\d+/g) ?? []),
    addresses: new Set(),
    items: new Map(),
  }
}
const runs = (t: Pick<LoopTurn, 'body'>) =>
  t.body.flatMap((b): LoopRun[] => (b.t === 'p' ? b.runs : b.t === 'ul' ? b.items.flat() : []))

describe('the nouns, by the ids a typed mention writes', () => {
  it('maps the vocabulary keys one to one, a value always with its dimension', () => {
    expect(nounId('dim:team')).toBe('dimension:team')
    expect(nounId('val:team/billing')).toBe('value:team/billing')
    expect(termKeyOf('value:team/billing')).toBe('val:team/billing')
    expect(dimensionOf('value:sprint/s41')).toBe('dimension:sprint')
    // A hue from the id, the same every time, for any workspace's dimension.
    expect(dimensionHue('dimension:team')).toBe(dimensionHue('dimension:team'))
    expect(dimensionHue('dimension:team')).not.toBe(dimensionHue('dimension:sprint'))
  })

  it("names a family of metrics by its own key, a metric's noun (F3)", () => {
    expect(nounId('group:tickets_closed')).toBe('group:tickets_closed')
    expect(nounKindOf('group:tickets_closed')).toBe('metric')
    expect(termKeyOf('group:tickets_closed')).toBe('group:tickets_closed')
  })

  it('writes a family a read named by its name, never by its key (F3)', () => {
    const family: MadeRead = {
      tool: 'definitions',
      ref: 'r1',
      input: { names: ['tickets closed'] },
      result: {
        definitions: [{ id: 'group:tickets_closed', name: 'Tickets closed', kind: 'metric' }],
        names: [{ id: 'group:tickets_closed', name: 'Tickets closed', of: null, type: null }],
        ids: [],
      },
    }
    const t = turnOf(
      'Nothing written covers why [@metric:group:tickets_closed] differs between teams. [@group:tickets_closed] is one family.',
      [family],
      [],
    )
    expect(t.text).toBe(
      'Nothing written covers why Tickets closed differs between teams. Tickets closed is one family.',
    )
    expect(runs(t).filter((r) => r.t === 'noun')).toEqual([
      { t: 'noun', id: 'group:tickets_closed' },
      { t: 'noun', id: 'group:tickets_closed' },
    ])
    expect(t.nouns.map((n) => n.id)).toContain('group:tickets_closed')
  })
})

describe("the model's words, checked against the reads", () => {
  const made = [
    lookup('grounded', [row('itm_aaaa1111', ['metric:tickets_closed', 'value:team/billing'])]),
  ]

  it('keeps a sentence whose number no read holds, and numbers what it cites', () => {
    const two = [
      lookup('grounded', [
        row('itm_aaaa1111', ['metric:tickets_closed']),
        row('itm_bbbb2222', ['value:team/billing']),
      ]),
    ]
    const cited: string[] = []
    wordsOf(
      'Tickets closed [itm_bbbb2222] and [#r9.outOf] more. Billing is fine [itm_aaaa1111].',
      ctxOf(two),
      cited,
    )
    expect(cited).toEqual(['itm_bbbb2222', 'itm_aaaa1111'])
  })

  it('draws a mention a read named as its noun, and one no read named as plain words, flagged', () => {
    const t = turnOf(
      '[@metric:tickets_closed] for [@value:team/billing] count reopened tickets once [itm_aaaa1111]. [@value:team/mobile] is not read.',
      made,
      [],
    )
    expect(runs(t).filter((r) => r.t === 'noun')).toEqual([
      { t: 'noun', id: 'metric:tickets_closed' },
      { t: 'noun', id: 'value:team/billing' },
    ])
    expect(t.text).toBe(
      'Tickets closed for Billing count reopened tickets once.[1] Mobile is not read.',
    )
    expect(t.checks).toContainEqual({ kind: 'mention', words: 'value:team/mobile' })
    // A definition's id in a mark is no source and no noun: it is left out, never its name.
    expect(turnOf('Billing counts once [metric:tickets_closed].', made, []).text).toBe(
      'Billing counts once.',
    )
    // A mention whose id no read named, but whose words a read's noun is, shows that name.
    expect(turnOf('Owned by [@person:ada_okafor].', made, []).text).toBe('Owned by Ada Okafor.')
    // Every noun the page may draw is one a read named, with its dimension.
    expect(t.nouns.find((n) => n.id === 'value:team/billing')?.of).toEqual({
      id: 'dimension:team',
      name: 'Team',
    })
    expect(t.nouns.map((n) => n.id)).toContain('dimension:team')
  })

  it('fills a number from its read, and leaves out the clause whose number no read holds', () => {
    const t = turnOf(
      'Of [#r1.outOf], [#r1.items.length] apply. It was checked on [#r1.items.0.checked.date]. It has [#r1.tickets] tickets.',
      made,
      [],
    )
    expect(runs(t).filter((r) => r.t === 'count' || r.t === 'date')).toEqual([
      { t: 'count', value: '12', of: 'published context items you can see' },
      { t: 'count', value: '1', of: null },
      { t: 'date', day: '2026-10-02' },
    ])
    // The reference no read holds goes with its clause, here the whole sentence, and is flagged.
    expect(t.text).toBe(
      'Of 12 published context items you can see, 1 apply. It was checked on 2 October 2026.',
    )
    expect(t.checks).toEqual([{ kind: 'number', words: '[#r1.tickets]' }])
  })

  it('never leaves a broken sentence where a number no read holds was (F4 of the re-run)', () => {
    const said = (words: string) => turnOf(words, made, []).text
    // A first clause goes with the word that joins it to the next, which starts with a capital.
    expect(
      said(
        'Every ticket has an owner. Support holds [#r1.counts.metrics] teams, and the one with the most items is [@value:team/billing].',
      ),
    ).toBe('Every ticket has an owner. The one with the most items is Billing.')
    // A later clause goes from the comma before it; the stop stays.
    expect(said('Billing closes tickets first, and Support holds [#r1.counts.teams] teams.')).toBe(
      'Billing closes tickets first.',
    )
    // One between two goes from its comma to the next.
    expect(
      said('Billing closes first, ahead of [#r1.counts.teams] teams, and Platform second.'),
    ).toBe('Billing closes first, and Platform second.')
    // An answer of one sentence keeps it, the number left out: it is never emptied.
    expect(said('Support holds [#r1.counts.teams] teams.')).toBe('Support holds teams.')
    // What is left would only open the sentence ("Of the 12 items you can see,"): it goes whole.
    expect(
      said('Billing closes first. Of [#r1.outOf], the oldest check is on [#r1.items.9.day].'),
    ).toBe('Billing closes first.')
    // Two references to nothing: which words go with which is not clear, so only they go.
    expect(said('Billing closed [#r1.a] tickets, and Platform [#r1.b]. It is all.')).toBe(
      'Billing closed tickets, and Platform. It is all.',
    )
    // A line of a list is never left out whole.
    expect(said('Two are due:\n\n- checked on [#r1.items.9.day]\n- Billing')).toBe(
      'Two are due:\n\n- checked on\n- Billing',
    )
    // One its clause reads whole without, at a clause's end, goes alone, as does one after a word
    // that leads into no value.
    expect(said('Two are due [#r1.a] and both are old. Billing closed [#r1.b] tickets.')).toBe(
      'Two are due and both are old. Billing closed tickets.',
    )
    // A reference to an id no read holds is a citation that goes alone: its clause stays.
    expect(
      said('Two are due: [#r1.groups.0.items.0.id] on Billing, and one on Platform. It is all.'),
    ).toBe('Two are due: on Billing, and one on Platform. It is all.')
  })

  it('writes the number alone of what a count is out of, for words in another language', () => {
    const t = turnOf('Ask svarer ut fra [#r1.outOf.count] publiserte elementer.', made, [])
    expect(runs(t).filter((r) => r.t === 'count')).toEqual([{ t: 'count', value: '12', of: null }])
    expect(t.text).toBe('Ask svarer ut fra 12 publiserte elementer.')
    expect(t.checks).toEqual([])
  })

  it("writes a reference to a read's words as those words, its sentence kept", () => {
    const t = turnOf(
      'Nothing written gives ticket counts for [#r1.read.period], only what is written about them.',
      made,
      [],
    )
    expect(t.text).toBe(
      'Nothing written gives ticket counts for any date, only what is written about them.',
    )
    // Repaired, and flagged for the answer check: the words may not read as the model meant.
    expect(t.checks).toEqual([{ kind: 'words', words: '[#r1.read.period]' }])
    // Words that start with the word written before the reference say it once.
    const dated: MadeRead = {
      tool: 'read_context',
      ref: 'r2',
      input: {},
      result: { item: { valid: 'From 1 January 2026 on' }, names: [], ids: [] },
    }
    expect(turnOf('Both apply from [#r2.item.valid].', [...made, dated], []).text).toBe(
      'Both apply from 1 January 2026 on.',
    )
    // A reference to something that is not words or a number is left out with its clause; the
    // only sentence of an answer stays.
    expect(turnOf('It is [#r1.read] read.', made, []).text).toBe('It is read.')
    expect(turnOf('It was read. It is [#r1.read] read.', made, []).text).toBe('It was read.')
  })

  it('writes a mention it cannot place as the name, never as nothing', () => {
    // A mention written with the name in place of an id: the chip when a read named it, else words.
    const t = turnOf(
      'All of them are owned by [@person:Ada Okafor] and [@person:Bo Lind]: each one.',
      made,
      [],
    )
    expect(t.text).toBe('All of them are owned by Ada Okafor and Bo Lind: each one.')
    expect(runs(t)).toContainEqual({ t: 'noun', id: 'person:p_ada' })
    expect(t.checks).toContainEqual({ kind: 'mention', words: 'person:Bo Lind' })
  })

  it('gives a count with what it is out of once, when the words name its noun after it', () => {
    const said = (words: string) => turnOf(words, made, []).text
    expect(said('In that period [#r1.items.length] of [#r1.outOf] context items changed.')).toBe(
      'In that period 1 of 12 published context items you can see changed.',
    )
    expect(said('Of [#r1.outOf] items, one applies.')).toBe(
      'Of 12 published context items you can see, one applies.',
    )
    // Words after it that are not its noun stay.
    expect(said('Of [#r1.outOf] read today, one applies.')).toBe(
      'Of 12 published context items you can see read today, one applies.',
    )
  })

  it('puts a source number after the full stop the model wrote it before', () => {
    const t = turnOf(
      'Billing counts once [itm_aaaa1111]. It is owned by [@person:p_ada] [itm_aaaa1111] . That is all.',
      made,
      [],
    )
    expect(t.body).toEqual([
      {
        t: 'p',
        runs: [
          // A name a read returned, written in plain words, is drawn as its chip by code.
          { t: 'noun', id: 'value:team/billing' },
          { t: 'text', text: ' counts once.' },
          { t: 'cite', n: 1 },
          { t: 'text', text: ' It is owned by ' },
          { t: 'noun', id: 'person:p_ada' },
          { t: 'text', text: '.' },
          { t: 'cite', n: 1 },
          { t: 'text', text: ' That is all.' },
        ],
      },
    ])
    expect(t.text).toBe('Billing counts once.[1] It is owned by Ada Okafor.[1] That is all.')
    // Several citations before it, spaces between them, stay together after it.
    expect(turnOf('It applies [itm_aaaa1111] [itm_aaaa1111].', made, []).text).toBe(
      'It applies.[1] [1]',
    )
    // A sentence of only citations has nothing to move the stop before.
    expect(turnOf('[itm_aaaa1111].', made, []).text).toBe('[1].')
    // A list of citations the words lead into ends the sentence: its stop stays, never adrift.
    const two = [lookup('grounded', [row('itm_aaaa1111', []), row('itm_bbbb2222', [])])]
    expect(turnOf('Two apply, [itm_aaaa1111] and [itm_bbbb2222] .', two, []).text).toBe(
      'Two apply, [1] and [2].',
    )
  })

  it('cites an item the words name by a reference to its id, and keeps the sentence', () => {
    const t = turnOf(
      'Reopened tickets count once for Billing [#r1.items.0.id]. Its check date is [#r1.items.0.checked.date].',
      made,
      [],
    )
    expect(t.sources).toEqual(['itm_aaaa1111'])
    expect(t.state).toBe('grounded')
    expect(t.text).toBe(
      'Reopened tickets count once for Billing.[1] Its check date is 2 October 2026.',
    )
    expect(t.checks).toEqual([])
  })

  it("flags a digit no read gave, as the model's own count", () => {
    const t = turnOf('Billing closed 57 tickets [itm_aaaa1111].', made, [])
    expect(t.checks).toContainEqual({ kind: 'digits', words: '57' })
  })

  it('draws lines that start with a dash as a list, each with its own citation', () => {
    const two = [
      lookup('grounded', [
        row('itm_aaaa1111', ['value:team/billing']),
        row('itm_bbbb2222', ['value:team/platform']),
      ]),
    ]
    const t = turnOf(
      'Two rules apply:\n- Reopened tickets count once [itm_aaaa1111]\n- Merged tickets count as one [itm_bbbb2222]',
      two,
      [],
    )
    expect(t.body.map((b) => b.t)).toEqual(['p', 'ul'])
    const ul = t.body[1]
    expect(ul?.t === 'ul' && ul.items.map((i) => i.filter((r) => r.t === 'cite'))).toEqual([
      [{ t: 'cite', n: 1 }],
      [{ t: 'cite', n: 2 }],
    ])
    expect(t.text).toBe(
      'Two rules apply:\n\n- Reopened tickets count once [1]\n- Merged tickets count as one [2]',
    )
  })

  it("draws a read's items as rows when the words ask for its list, each cited", () => {
    const two = [
      lookup('grounded', [
        row('itm_aaaa1111', ['value:team/billing']),
        row('itm_bbbb2222', ['value:sprint/s41'], { outOfDate: 'its check date has passed' }),
      ]),
    ]
    const t = turnOf('[#r1.items.length] apply.\n\n[list:r1]', two, [])
    expect(t.body[1]).toEqual({ t: 'list', rows: ['itm_aaaa1111', 'itm_bbbb2222'], more: 0 })
    expect(t.sources).toEqual(['itm_aaaa1111', 'itm_bbbb2222'])
    expect(t.items.map((i) => [i.id, i.status, i.n])).toEqual([
      ['itm_aaaa1111', 'live', 1],
      ['itm_bbbb2222', 'due', 2],
    ])
    // A list of a read that holds no items is left out, and said.
    expect(turnOf('[list:r9]', two, []).checks).toEqual([{ kind: 'list', words: '[list:r9]' }])
    // Written as the one item of a list, it is the read's list all the same.
    expect(turnOf('[#r1.items.length] apply.\n\n- [list:r1]', two, []).body[1]).toEqual({
      t: 'list',
      rows: ['itm_aaaa1111', 'itm_bbbb2222'],
      more: 0,
    })
    expect(
      turnOf('[#r1.items.length] apply. These are the rows:\n\n- [list:r9]', two, []).text,
    ).toBe('2 apply.')
    // So is the line that led into it, alone or as the last sentence of its paragraph.
    expect(turnOf('[#r1.items.length] apply.\n\nShow overview:\n\n[list:r9]', two, []).text).toBe(
      '2 apply.',
    )
    expect(turnOf('[#r1.items.length] apply. These are the rows:\n[list:r9]', two, []).text).toBe(
      '2 apply.',
    )
  })

  it('turns a long enumeration after a colon into a list, and flags one with no colon', () => {
    expect(
      enumeration('They cover: reopened tickets, merged tickets, spam and duplicates.'),
    ).toEqual({
      lead: 'They cover:',
      items: ['reopened tickets', 'merged tickets', 'spam', 'duplicates'],
    })
    expect(enumeration('They cover: reopened and merged tickets.')).toBeNull()
    // A clause after a colon is no list: its commas and its and stay in the sentence.
    expect(
      enumeration(
        'What is written: it counts the value of completed and paid tickets in the help desk at the end of the day, with merged tickets and spam left out, as Cube defines it.',
      ),
    ).toBeNull()
    const t = turnOf(
      'Billing has rules on reopened tickets, merged tickets, spam, duplicates, macros, tags and bots [itm_aaaa1111].',
      made,
      [],
    )
    expect(t.checks.map((c) => c.kind)).toContain('enumeration')
  })

  it('keeps a sentence whole when its colon is inside brackets or its parts are clauses', () => {
    // The demo's Poland chat, as the model wrote it: once drawn as four broken bullets.
    expect(
      enumeration(
        'The Orders metric is defined as the value of orders customers completed and paid for, in euros at the daily rate, with cancelled orders and failed payments left out (source: Cube local model), it is owned by the Sales domain, whose owners are Jon Abara, Sofia Brandt [@metric:orders] [@domain:area_sales] [@person:p_jon] [@person:p_sofia].',
      ),
    ).toBeNull()
    // The demo's "what do i need to handle?": a comma inside brackets splits nothing.
    expect(
      enumeration(
        'Several cards need attention beyond suggestions: three context items need a recheck, including [itm_aaaa1111] (Returns changed definition on 28 April 2026, for [@value:market/norway]) and [itm_bbbb2222] (a Marketing item on price promotions in [@value:market/italy]).',
      ),
    ).toBeNull()
    expect(
      enumeration('It covers: reopened tickets, which count once, merged ones and spam.'),
    ).toBeNull()
    // Parts of one statement, not things named: a part that starts with a preposition, or a verb.
    expect(
      enumeration(
        'Written items cover payment provider switches in two markets: France, in May 2026, and Spain, in October 2025.',
      ),
    ).toBeNull()
    expect(
      enumeration(
        'The check status is mixed: of 23 items, 18 are live, 3 are due and 2 are archived.',
      ),
    ).toBeNull()
    // Things named after a colon outside brackets are still a list, a bracket's comma kept in its item.
    expect(
      enumeration('They cover: reopened tickets (once, by id), merged tickets, spam and bots.'),
    ).toEqual({
      lead: 'They cover:',
      items: ['reopened tickets (once, by id)', 'merged tickets', 'spam', 'bots'],
    })
    const two = {
      ...made[0]!,
      result: {
        ...(made[0]!.result as object),
        names: [...names, { id: 'person:p_ben', name: 'Ben Ito', of: null, type: null }],
      },
    }
    const t = turnOf(
      'The Tickets closed metric is defined as tickets the customer confirmed solved, in the help desk time zone, with merged and spam tickets left out (source: Zendesk export), it is owned by the Support domain, whose owners are Ada Okafor, Ben Ito [@metric:tickets_closed] [@domain:area_support] [@person:p_ada] [@person:p_ben].',
      [two],
      [],
    )
    expect(t.body.map((b) => b.t)).toEqual(['p'])
    expect(runs(t).filter((r) => r.t === 'noun')).toEqual([
      { t: 'noun', id: 'metric:tickets_closed' },
      { t: 'noun', id: 'domain:area_support' },
      { t: 'noun', id: 'person:p_ada' },
      { t: 'noun', id: 'person:p_ben' },
    ])
    expect(t.text).toBe(
      'The Tickets closed metric is defined as tickets the customer confirmed solved, in the help desk time zone, with merged and spam tickets left out (source: Zendesk export), it is owned by the Support domain, whose owners are Ada Okafor, Ben Ito.',
    )
  })

  it('says a number or a name once when the words give it and its reference or mention too', () => {
    const said = (words: string) => turnOf(words, made, [])
    // A reference whose value the clause already gives, by value: the words stay, the reference goes.
    const twelve = said('Billing has 12 published context items [#r1.outOf.count], and 1 applies.')
    expect(twelve.text).toBe('Billing has 12 published context items, and 1 applies.')
    expect(twelve.checks).toContainEqual({ kind: 'twice', words: '[#r1.outOf.count]' })
    // A count the sentence gave before, run in again before the colon that leads into a list.
    const again = said('One applies, out of [#r1.outOf.count] published items [#r1.count]:')
    expect(again.text).toBe('One applies, out of 12 published items:')
    expect(again.checks).toContainEqual({ kind: 'twice', words: '[#r1.count]' })
    expect(said('It was checked on 2 October 2026 [#r1.items.0.checked.date].').text).toBe(
      'It was checked on 2 October 2026.',
    )
    // Another value run into the reference: the words' own stays, never two days in a row.
    expect(
      said('Finance removed them on 19 May [#r1.items.0.checked.date] [itm_aaaa1111].').text,
    ).toBe('Finance removed them on 19 May.[1]')
    // A value in another clause, or none in the words, leaves the reference as it is.
    expect(said('Of 3 teams, [#r1.outOf.count] items are published.').text).toBe(
      'Of 3 teams, 12 items are published.',
    )
    expect(said('In 2026 [#r1.outOf.count] items are published.').text).toBe(
      'In 2026 12 items are published.',
    )
    // A floor the words give bare is the floor.
    const asked: MadeRead = {
      tool: 'records',
      ref: 'r2',
      input: {},
      result: { asked: { count: '13+' }, names: [], ids: [] },
    }
    expect(
      turnOf('Agents asked 13 times [#r2.asked.count] this week.', [...made, asked], []).text,
    ).toBe('Agents asked 13+ times this week.')
    // A name the words give, its mention after it: one name, drawn as its chip.
    const owners = said(
      'Its owners are Ada Okafor and the Support team [@person:p_ada] [@domain:area_support].',
    )
    expect(owners.text).toBe('Its owners are Ada Okafor and the Support team.')
    // What the chat sends back says the names in plain words, as the model now writes them.
    expect(owners.said).toBe('Its owners are Ada Okafor and the Support team.')
    // One between commas leaves one of them behind.
    expect(
      said('Billing is a value of the Team dimension, [@dimension:team], and counts once.').text,
    ).toBe('Billing is a value of the Team dimension, and counts once.')
    expect(
      runs(owners)
        .filter((r) => r.t === 'noun')
        .map((r) => r.t === 'noun' && r.id),
    ).toEqual(['person:p_ada', 'domain:area_support'])
  })

  it('says why a row is due as its read does, and the day only when it has passed', () => {
    const rows = itemRows([
      {
        items: [
          {
            id: 'itm_aaaa1111',
            title: 'Changed',
            status: 'due',
            why: 'its definition changed',
            checkDate: '2027-03-01',
          },
          {
            id: 'itm_bbbb2222',
            title: 'Passed',
            status: 'due',
            why: 'its check date passed',
            checkDate: '2026-09-18',
          },
          { id: 'itm_cccc3333', title: 'Live', status: 'live', why: null, checkDate: '2027-01-01' },
          { id: 'itm_dddd4444', title: 'Item', outOfDate: 'its source is missing' },
        ],
      },
    ])
    expect([...rows.values()].map((r) => [r.status, r.outOfDate])).toEqual([
      ['due', 'its definition changed'],
      ['due', 'its check date passed on 18 Sep 2026'],
      ['live', null],
      ['due', 'its source is missing'],
    ])
  })

  it('flags citations piled at the end of a sentence', () => {
    const three = [
      lookup('grounded', [
        row('itm_aaaa1111', []),
        row('itm_bbbb2222', []),
        row('itm_cccc3333', []),
      ]),
    ]
    const t = turnOf('Three rules apply [itm_aaaa1111][itm_bbbb2222][itm_cccc3333].', three, [])
    expect(t.checks.map((c) => c.kind)).toContain('piled')
    expect(t.sources).toHaveLength(3)
  })

  it('keeps the words of a sentence with no mark as they are', () => {
    const w = wordsOf('Ask reads as you.', ctxOf(made))
    expect(w.body).toEqual([{ t: 'p', runs: [{ t: 'text', text: 'Ask reads as you.' }] }])
    expect(w.checks).toEqual([])
  })

  it('reads a typed id with no @ as its mention where the words need it, and a kind written twice', () => {
    // A person, or a noun with words after it in its clause, is that mention.
    expect(turnOf('Billing is owned by [person:p_ada] and no one else.', made, []).text).toBe(
      'Billing is owned by Ada Okafor and no one else.',
    )
    expect(turnOf('It is owned by [person:p_ada].', made, []).text).toBe(
      'It is owned by Ada Okafor.',
    )
    expect(turnOf('[metric:tickets_closed] has a rule [itm_aaaa1111].', made, []).text).toBe(
      'Tickets closed has a rule.[1]',
    )
    // Named already in the sentence, it is the name again, left out.
    expect(turnOf('Ada Okafor [person:p_ada] owns it.', made, []).text).toBe('Ada Okafor owns it.')
    const twice = turnOf('It sits in [@domain:domain:area_support].', made, [])
    expect(runs(twice)).toContainEqual({ t: 'noun', id: 'domain:area_support' })
    expect(twice.checks).toEqual([])
  })
})

describe('the words as the page shows them, beside the evidence', () => {
  const made = [
    lookup('grounded', [row('itm_aaaa1111', ['metric:tickets_closed', 'value:team/billing'])]),
  ]

  it('draws a mention on the words that already give its name, not again after them', () => {
    const t = turnOf(
      'Nothing covers tickets closed for Billing. The Tickets closed metric is in Support, and nothing applies to the Billing team [@metric:tickets_closed] [@value:team/billing].',
      made,
      [],
    )
    expect(t.body).toEqual([
      {
        t: 'p',
        runs: [
          { t: 'text', text: 'Nothing covers tickets closed for Billing. The ' },
          { t: 'noun', id: 'metric:tickets_closed' },
          { t: 'text', text: ' metric is in ' },
          // A name a read returned, in plain words, is drawn as its chip by code.
          { t: 'noun', id: 'domain:area_support' },
          { t: 'text', text: ', and nothing applies to the ' },
          { t: 'noun', id: 'value:team/billing' },
          { t: 'text', text: ' team.' },
        ],
      },
    ])
    // What is graded, and what the chat sends back, say each name once, in plain words.
    expect(t.text).toContain(
      'The Tickets closed metric is in Support, and nothing applies to the Billing team.',
    )
    expect(t.said).toContain(
      'The Tickets closed metric is in Support, and nothing applies to the Billing team.',
    )
  })

  it('draws a mention after its own name on the name, and leaves one inside a clause where it is', () => {
    const t = turnOf(
      'Ada Okafor [@person:p_ada] owns [@metric:tickets_closed], and [@metric:tickets_closed] for Billing counts once.',
      made,
      [],
    )
    expect(runs(t)).toEqual([
      { t: 'noun', id: 'person:p_ada' },
      { t: 'text', text: ' owns ' },
      { t: 'noun', id: 'metric:tickets_closed' },
      { t: 'text', text: ', and ' },
      { t: 'noun', id: 'metric:tickets_closed' },
      { t: 'text', text: ' for ' },
      { t: 'noun', id: 'value:team/billing' },
      { t: 'text', text: ' counts once.' },
    ])
  })

  it('leaves out, under Not found, a list of the items the closest written show, and its lead', () => {
    const nearby = [
      { id: 'itm_pppp1111', about: ['metric:tickets_closed', 'value:team/platform'] },
      { id: 'itm_qqqq1111', about: ['metric:tickets_closed', 'value:sprint/s41'] },
    ]
    const t = turnOf(
      'Nothing written covers [@metric:tickets_closed] for [@value:team/billing]. The nearest items are about other teams:\n- Platform closes merged tickets once [itm_pppp1111]\n- Sprint 41 ran a day short [itm_qqqq1111]\n\nThat is all [itm_pppp1111].',
      [lookup('missing', [], nearby)],
      [],
    )
    expect(t.state).toBe('missing')
    expect(t.closest?.items).toEqual(['itm_pppp1111', 'itm_qqqq1111'])
    expect(t.body).toEqual([
      {
        t: 'p',
        runs: [
          { t: 'text', text: 'Nothing written covers ' },
          { t: 'noun', id: 'metric:tickets_closed' },
          { t: 'text', text: ' for ' },
          { t: 'noun', id: 'value:team/billing' },
          { t: 'text', text: '.' },
        ],
      },
      // Nothing cited under Not found is a source.
      { t: 'p', runs: [{ t: 'text', text: 'That is all.' }] },
    ])
    // The graded words keep the list; the chat's copy keeps what each line cited, by id.
    expect(t.text).toContain('- Platform closes merged tickets once')
    expect(t.said).toContain('- Platform closes merged tickets once [itm_pppp1111]')
  })

  it('leaves out, under Not found, the words that only listed what it cited', () => {
    const nearby = [
      { id: 'itm_pppp1111', about: ['metric:tickets_closed', 'value:team/platform'] },
      { id: 'itm_qqqq1111', about: ['metric:tickets_closed', 'value:sprint/s41'] },
    ]
    const t = turnOf(
      'Nothing written covers tickets closed for Billing. Other teams each have their own items, such as [itm_pppp1111], [itm_qqqq1111] and [itm_pppp1111]. Sprints are counted apart (see [itm_qqqq1111]). Platform closes merged tickets once [itm_pppp1111], so it counts them once.',
      [lookup('missing', [], nearby)],
      [],
    )
    expect(t.state).toBe('missing')
    const words =
      'Nothing written covers tickets closed for Billing. Other teams each have their own items. Sprints are counted apart. Platform closes merged tickets once, so it counts them once.'
    // Only the citations go; the names a read returned are their chips.
    expect(t.body).toEqual([
      {
        t: 'p',
        runs: [
          { t: 'text', text: 'Nothing written covers tickets closed for ' },
          { t: 'noun', id: 'value:team/billing' },
          {
            t: 'text',
            text: '. Other teams each have their own items. Sprints are counted apart. ',
          },
          { t: 'noun', id: 'value:team/platform' },
          { t: 'text', text: ' closes merged tickets once, so it counts them once.' },
        ],
      },
    ])
    expect(t.text).toBe(words)
  })

  it('draws each name a read returned as its chip where the plain words first give it', () => {
    const t = turnOf(
      'Ada Okafor owns Tickets closed. Ada Okafor checked “Billing tickets closed twice” for Billing [itm_aaaa1111].',
      made,
      [],
    )
    expect(runs(t)).toEqual([
      { t: 'noun', id: 'person:p_ada' },
      { t: 'text', text: ' owns ' },
      { t: 'noun', id: 'metric:tickets_closed' },
      // The first time only, and never inside quoted words, which are a title.
      { t: 'text', text: '. Ada Okafor checked “Billing tickets closed twice” for ' },
      { t: 'noun', id: 'value:team/billing' },
      { t: 'text', text: '.' },
      { t: 'cite', n: 1 },
    ])
    // A name two nouns share is no one noun's: it stays words.
    const twice = linkedNames(
      [{ t: 'p', runs: [{ t: 'text', text: 'Sales owns Sales.' }] }],
      new Map([
        ['domain:area_sales', { id: 'domain:area_sales', name: 'Sales', of: null, type: null }],
        ['group:sales', { id: 'group:sales', name: 'Sales', of: null, type: null }],
      ]),
    )
    expect(twice).toEqual([{ t: 'p', runs: [{ t: 'text', text: 'Sales owns Sales.' }] }])
  })

  it('keeps a mention the words lead into where it is, not on the same name earlier', () => {
    const t = turnOf(
      'Platform paused the merge, so both items are about Tickets closed in [@value:team/platform].',
      made,
      [],
    )
    expect(runs(t)).toEqual([
      { t: 'text', text: 'Platform paused the merge, so both items are about ' },
      { t: 'noun', id: 'metric:tickets_closed' },
      { t: 'text', text: ' in ' },
      { t: 'noun', id: 'value:team/platform' },
      { t: 'text', text: '.' },
    ])
    // Drawn already, a trailing mention after its name is left out, as before.
    expect(runs(turnOf('The Platform team paused it [@value:team/platform].', made, []))).toEqual([
      { t: 'text', text: 'The ' },
      { t: 'noun', id: 'value:team/platform' },
      { t: 'text', text: ' team paused it.' },
    ])
    // And the brackets it sat in go with it ("Germany ():" in the live test of Ask).
    const bracketed = turnOf(
      'Platform ([@value:team/platform]):\n\n- It paused the merge.',
      made,
      [],
    )
    expect(bracketed.text).not.toContain('()')
    expect(
      runs(bracketed)
        .filter((r) => r.t === 'text')
        .map((r) => r.text)
        .join('|'),
    ).not.toMatch(/\(\s*\)/)
    // A "()" the model wrote itself is not one a mention left: it stays.
    expect(
      turnOf(
        'Platform calls refresh() and [@value:team/platform] ([@value:team/platform]).',
        made,
        [],
      ).text,
    ).toContain('refresh()')
  })

  it('says a count once when the words give it in words and its reference too', () => {
    expect(turnOf('Twelve items are published [#r1.outOf.count].', made, []).text).toBe(
      'Twelve items are published.',
    )
    expect(turnOf('One of them applies [#r1.outOf.count].', made, []).text).toBe(
      'One of them applies 12.',
    )
  })
})

describe('the evidence, by code from the reads', () => {
  it('lists the closest written to a Not found, counted by each other value of the dimension it narrowed', () => {
    const t = turnOf(
      'Nothing written covers [@metric:tickets_closed] for [@value:team/billing].',
      [
        lookup(
          'missing',
          [],
          [
            { id: 'itm_pppp1111', about: ['metric:tickets_closed', 'value:team/platform'] },
            {
              id: 'itm_pppp2222',
              about: ['metric:tickets_closed', 'value:team/platform', 'value:sprint/s41'],
            },
            { id: 'itm_qqqq1111', about: ['metric:tickets_closed', 'value:sprint/s41'] },
          ],
        ),
      ],
      [],
    )
    expect(t.state).toBe('missing')
    expect(t.closest).toEqual({
      by: 'dimension:team',
      counts: [{ id: 'value:team/platform', count: 2 }],
      items: ['itm_pppp1111', 'itm_pppp2222', 'itm_qqqq1111'],
    })
    expect(t.owners).toEqual([{ domain: 'domain:area_support', people: ['person:p_ada'] }])
    expect(t.footer.denominator).toBe('0 of 12 published context items you can see apply.')
    expect(JSON.stringify(t)).not.toMatch(/market/i)
  })

  it('shows a definition the turn read, marked where the question turns on a word of it', () => {
    const withDefinition: MadeRead[] = [
      ...[lookup('grounded', [row('itm_aaaa1111', ['metric:tickets_closed'])])],
      {
        tool: 'definitions',
        ref: 'r2',
        input: { names: ['Tickets closed'] },
        result: {
          definitions: [
            {
              id: 'metric:tickets_closed',
              name: 'Tickets closed',
              kind: 'metric',
              words: 'Tickets marked solved in the help desk, reopened ones counted once.',
              from: 'Cube (support.tickets_closed)',
            },
          ],
          names,
          ids: ['metric:tickets_closed'],
        },
      },
    ]
    const turnsOn = turnOf(
      'It counts them once [itm_aaaa1111].',
      withDefinition,
      [],
      'Are reopened tickets in tickets closed?',
    )
    expect(turnsOn.definitions).toEqual([
      expect.objectContaining({ id: 'metric:tickets_closed', mark: 'reopened', tool: 'Cube' }),
    ])
    const asks = turnOf(
      'It counts them once [itm_aaaa1111].',
      withDefinition,
      [],
      'What does tickets closed mean?',
    )
    expect(asks.definitions).toHaveLength(1)
    expect(asks.definitions[0]?.mark).toBeUndefined()
    // The turn read it, so it shows when the question turns on nothing in it too, unmarked
    // (decision 6); never when the words already say it.
    const drop = turnOf(
      'It counts once [itm_aaaa1111].',
      withDefinition,
      [],
      'Why did tickets closed drop?',
    ).definitions
    expect(drop.map((d) => [d.id, d.mark])).toEqual([['metric:tickets_closed', undefined]])
    expect(
      turnOf(
        'Tickets marked solved in the help desk, reopened ones counted once [itm_aaaa1111].',
        withDefinition,
        [],
        'What does tickets closed mean?',
      ).definitions,
    ).toEqual([])
  })
})

describe('the definition beside the answer', () => {
  const defined = (words: string): MadeRead[] => [
    lookup('grounded', [row('itm_aaaa1111', ['metric:tickets_closed'])]),
    {
      tool: 'definitions',
      ref: 'r2',
      input: { names: ['Tickets closed'] },
      result: {
        definitions: [
          {
            id: 'metric:tickets_closed',
            name: 'Tickets closed',
            kind: 'metric',
            words,
            from: 'Cube (support.tickets_closed)',
          },
        ],
        names,
        ids: ['metric:tickets_closed'],
      },
    },
  ]

  it('never marks a word as short and common as "and"', () => {
    const t = turnOf(
      'It counts them once [itm_aaaa1111].',
      defined('Tickets marked solved and closed in the help desk.'),
      [],
      'Are tickets closed and reopened the same?',
    )
    expect(t.definitions.map((d) => d.mark)).not.toContain('and')
  })
})

describe('an overview, by code from the read the model named', () => {
  const card = (id: string, group: string, item: string | null = null) => ({
    id,
    group,
    title: `Card ${id}`,
    domain: 'Support',
    domainId: 'domain:area_support',
    item,
    about: ['value:team/billing'],
    status: 'its check date passed',
    date: '2026-10-20',
  })
  const inbox: MadeRead = {
    tool: 'inbox',
    ref: 'r1',
    input: { limit: 10 },
    result: {
      count: 4,
      groupsAdd: 5,
      differs:
        '1 mention is on a card’s own thread, so the Inbox counts it with that card: 4 cards, while the groups add up to 5.',
      order: "the Inbox's own order: what needs you first",
      groups: [
        {
          group: 'mention',
          name: 'Mentioned you',
          count: 1,
          cards: [card('c1', 'mention')],
          more: 0,
        },
        {
          group: 'check',
          name: 'Needs a recheck',
          count: 3,
          cards: [card('c2', 'check', 'itm_aaaa1111'), card('c3', 'check', 'itm_bbbb2222')],
          more: 1,
        },
        {
          group: 'suggestion',
          name: 'Suggestions',
          count: 1,
          cards: [card('c4', 'suggestion')],
          more: 0,
        },
      ],
      note: '',
      names,
      ids: ['c1', 'c2', 'itm_aaaa1111', 'c3', 'itm_bbbb2222', 'c4'],
    },
  }

  it("totals its groups, says the page's own count and why when it differs, and cites each row's item", () => {
    const t = overviewTurn('what do I need to handle?', { from: 'r1' }, [inbox], [])!
    const o = t.overview!
    expect(o.total).toBe(5)
    expect(o.page).toEqual({ count: 4, why: expect.stringMatching(/own thread/) as string })
    expect(o.groups.map((g) => [g.key, g.count, g.rows.length, g.more])).toEqual([
      ['mention', 1, 1, 0],
      ['check', 3, 2, 1],
      ['suggestion', 1, 1, 0],
    ])
    expect(t.sources).toEqual(['itm_aaaa1111', 'itm_bbbb2222'])
    expect(t.state).toBeNull()
    expect(t.text.split('\n')[0]).toBe('5 cards wait on you in your Inbox, in 3 groups.')
  })

  it('shows only the groups asked for, and a closing line only when it carries a fact', () => {
    const some = overviewTurn(
      'what is due?',
      { from: 'r1', groups: ['check'], note: '[@domain:area_support] owns them all.' },
      [inbox],
      [],
    )!
    expect(some.overview?.groups.map((g) => g.key)).toEqual(['check'])
    expect(some.overview?.page).toBeNull()
    expect(some.overview?.note?.some((r) => r.t === 'noun')).toBe(true)
    const filler = overviewTurn(
      'what is due?',
      { from: 'r1', note: 'That is all for now.' },
      [inbox],
      [],
    )!
    expect(filler.overview?.note).toBeNull()
    expect(filler.checks).toContainEqual({ kind: 'note', words: 'That is all for now.' })
    // A read with no groups has no overview.
    expect(overviewTurn('x', { from: 'r2' }, [inbox], [])).toBeNull()
  })

  it('numbers the rows that cite an item once across the answer, in reading order, one number an item', () => {
    // The same item behind a card needing a recheck and a suggestion, and a card about no item.
    const twice: MadeRead = {
      ...inbox,
      result: {
        ...(inbox.result as object),
        ids: ['c1', 'c2', 'itm_bbbb2222', 'c3', 'itm_aaaa1111', 'c4', 'c5', 'itm_cccc3333'],
        groups: [
          {
            group: 'mention',
            name: 'Mentioned you',
            count: 1,
            cards: [card('c1', 'mention')],
            more: 0,
          },
          {
            group: 'check',
            name: 'Needs a recheck',
            count: 2,
            cards: [card('c2', 'check', 'itm_bbbb2222'), card('c3', 'check', 'itm_aaaa1111')],
            more: 0,
          },
          {
            group: 'suggestion',
            name: 'Suggestions',
            count: 2,
            cards: [
              card('c4', 'suggestion', 'itm_aaaa1111'),
              card('c5', 'suggestion', 'itm_cccc3333'),
            ],
            more: 0,
          },
        ],
      },
    }
    const t = overviewTurn('what do I need to handle?', { from: 'r1' }, [twice], [])!
    const numberOf = (id: string | null) => (id ? t.sources.indexOf(id) + 1 : null)
    expect(t.overview!.groups.map((g) => g.rows.map((r) => numberOf(r.item)))).toEqual([
      [null],
      [1, 2],
      [2, 3],
    ])
    // Each number is one item, and every item a row cites is one of the answer's sources.
    expect(t.sources).toEqual(['itm_bbbb2222', 'itm_aaaa1111', 'itm_cccc3333'])
    expect(t.items.filter((i) => i.n).map((i) => [i.n, i.id])).toEqual([
      [1, 'itm_bbbb2222'],
      [2, 'itm_aaaa1111'],
      [3, 'itm_cccc3333'],
    ])
  })

  // FR-719.3: an Inbox with nothing for the person still says what needs doing.
  const workspace = {
    why: 'You own no domain, so the work of each domain waits on its owners: this is what needs doing across the workspace.',
    order: 'what needs a check first, then what agents asked about most',
    groups: [
      {
        group: 'due',
        name: 'Needs a recheck',
        count: 3,
        cards: [
          card('itm_aaaa1111', 'due', 'itm_aaaa1111'),
          card('itm_bbbb2222', 'due', 'itm_bbbb2222'),
        ],
        more: 1,
      },
      {
        group: 'asked',
        name: 'Asked most, nothing written',
        count: 1,
        cards: [card('Orders in Spain', 'asked')],
        more: 0,
      },
    ],
  }

  it('draws what needs doing across the workspace when the Inbox holds nothing, as no card of it', () => {
    const empty: MadeRead = {
      ...inbox,
      result: {
        ...(inbox.result as object),
        count: 0,
        groupsAdd: 0,
        differs: null,
        groups: [],
        workspace,
        ids: ['itm_aaaa1111', 'itm_bbbb2222', 'Orders in Spain'],
      },
    }
    const t = overviewTurn('where should I start today?', { from: 'r1' }, [empty], [])!
    const o = t.overview!
    expect(t.text.split('\n')[0]).toBe(
      'Nothing waits on you in your Inbox; across the workspace, 4 things need doing, in 2 groups.',
    )
    expect(o.order).toBe(workspace.order)
    expect(o.page).toBeNull()
    expect(o.groups.map((g) => [g.key, g.count, g.more])).toEqual([
      ['due', 3, 1],
      ['asked', 1, 0],
    ])
    // Its rows open what they are about, never an Inbox card, and cite the items they name.
    expect(o.groups.flatMap((g) => g.rows.map((r) => r.card))).toEqual([null, null, null])
    expect(t.sources).toEqual(['itm_aaaa1111', 'itm_bbbb2222'])
  })

  it('says that nothing waits, as a sentence, when the read gives no work beyond the Inbox', () => {
    const none: MadeRead = {
      ...inbox,
      result: {
        ...(inbox.result as object),
        count: 0,
        groupsAdd: 0,
        differs: null,
        groups: [],
        workspace: null,
        ids: [],
      },
    }
    expect(overviewTurn('what needs doing?', { from: 'r1' }, [none], [])!.text).toBe(
      'Nothing waits on you in your Inbox.',
    )
  })

  it("says the person's own cards first, then the workspace's, when they own no domain", () => {
    const mentioned: MadeRead = {
      ...inbox,
      result: {
        ...(inbox.result as object),
        count: 1,
        groupsAdd: 1,
        differs: null,
        groups: [
          {
            group: 'mention',
            name: 'Mentioned you',
            count: 1,
            cards: [card('c1', 'mention')],
            more: 0,
          },
        ],
        workspace,
      },
    }
    const t = overviewTurn('what needs doing?', { from: 'r1' }, [mentioned], [])!
    expect(t.text.split('\n')[0]).toBe(
      '1 card waits on you in your Inbox, in 1 group; across the workspace, 4 things need doing, in 2 groups.',
    )
    expect(t.overview!.groups.map((g) => g.key)).toEqual(['mention', 'due', 'asked'])
    expect(t.overview!.groups[0]!.rows[0]!.card).toBe('c1')
    expect(t.overview!.order).toBe("the Inbox's own order: what needs you first")
  })
})

describe('an overview of the records, saying what it counted', () => {
  it('says what the counted items are beside what they are out of', () => {
    const due: MadeRead = {
      tool: 'records',
      ref: 'r1',
      input: { status: ['due'], group_by: 'domain' },
      result: {
        count: 3,
        outOf: { count: 21, of: 'published context items you can see' },
        which: 'need a recheck',
        counted: '3 of 21 published context items you can see: those that need a recheck',
        groups: {
          by: 'domain',
          order: 'the largest first',
          rows: [{ key: 'domain:area_support', name: 'Support', count: 3, items: [], more: 0 }],
        },
        items: [],
        names,
        ids: [],
      },
    }
    const t = overviewTurn('what needs a recheck?', { from: 'r1' }, [due], [])!
    expect(t.text.split('\n')[0]).toBe(
      '3 of 21 published context items you can see need a recheck, by domain.',
    )
  })
})
