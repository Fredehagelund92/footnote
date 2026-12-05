import { describe, expect, it } from 'vitest'
import {
  catalogueReads,
  catalogueWords,
  confirmWords,
  leadWords,
} from '../../src/server/modules/answer/loop-catalogue.ts'

/*
  The answers of Ask's catalogue (src/server/modules/answer/loop-catalogue.ts): the reads each
  entry makes, and the words code writes from what they return, on an invented workspace (a
  support team's metrics, its domains Support and Billing), so nothing here is the demo week's.
*/

const names = [
  { id: 'metric:first_reply_time', name: 'First reply time', of: null, type: null },
  { id: 'metric:reopen_rate', name: 'Reopen rate', of: null, type: null },
  { id: 'metric:refund_volume', name: 'Refund volume', of: null, type: null },
  { id: 'metric:csat', name: 'CSAT', of: null, type: null },
]
const row = (name: string, metrics: number, noItem: string[], of: string) => ({
  key: name === 'no domain' ? null : `domain:area_${name.toLowerCase()}`,
  name,
  metrics,
  noItem: noItem.length,
  noOwner: 0,
  outOf: { count: metrics, of },
  noItemMetrics: noItem,
})
const audit = {
  metrics: { count: 9, of: 'metrics you can see' },
  noItem: {
    count: 3,
    metrics: ['metric:first_reply_time', 'metric:reopen_rate', 'metric:csat'],
    more: 0,
  },
  noOwner: { count: 1, metrics: ['metric:csat'], more: 0 },
  byDomain: {
    order: 'the largest share of metrics with no published item first',
    rows: [
      row(
        'Support',
        4,
        ['metric:first_reply_time', 'metric:reopen_rate'],
        'metrics in Support you can see',
      ),
      row('Billing', 4, [], 'metrics in Billing you can see'),
      row('no domain', 1, ['metric:csat'], 'metric with no domain you can see'),
    ],
  },
  byGroup: { order: '', rows: [] },
  twice: {
    count: 1,
    items: 2,
    outOf: { count: 14, of: 'published context items you can see' },
    sets: [
      {
        title: 'Refunds over 500 need a second approver',
        domainId: 'domain:area_billing',
        items: ['itm_refund0001', 'itm_refund0002'],
      },
    ],
    more: 0,
  },
  names,
  ids: [],
}
const words = (...args: Parameters<typeof catalogueWords>) => catalogueWords(...args)

describe('coverage', () => {
  it('reads the audit, of a domain when one is named', () => {
    expect(catalogueReads({ id: 'coverage', domain: null, focus: 'missing' })).toEqual([
      { tool: 'audit', input: {} },
    ])
    expect(catalogueReads({ id: 'coverage', domain: 'Support', focus: 'missing' })).toEqual([
      { tool: 'audit', input: { domain: 'Support' } },
    ])
  })

  it('says what is missing out of its total, by domain, then what has no owner and what is written twice', () => {
    expect(words({ id: 'coverage', domain: null, focus: 'missing' }, '', [audit], [])).toBe(
      [
        '3 of 9 metrics you can see have no published context item: First reply time, Reopen rate and CSAT.',
        [
          'By domain, the largest share with no published context item first:',
          '- Support: 2 of 4 metrics (First reply time and Reopen rate)',
          '- Billing: 0 of 4 metrics',
          '- In no domain: 1 of 1 metric (CSAT)',
        ].join('\n'),
        '1 of 9 metrics you can see has no owner: CSAT.',
        'Of the 14 published context items you can see, 1 is written twice: “Refunds over 500 need a second approver” [itm_refund0001] [itm_refund0002]',
      ].join('\n\n'),
    )
  })

  it('leads with the domain covered least, or says what is written twice, or unowned, alone', () => {
    expect(words({ id: 'coverage', domain: null, focus: 'least' }, '', [audit], [])).toMatch(
      /^Support is covered least: 2 of its 4 metrics have no published context item\.\n\nBy domain/,
    )
    expect(words({ id: 'coverage', domain: null, focus: 'twice' }, '', [audit], [])).toBe(
      'Of the 14 published context items you can see, 1 is written twice: “Refunds over 500 need a second approver” [itm_refund0001] [itm_refund0002]',
    )
    expect(words({ id: 'coverage', domain: null, focus: 'unowned' }, '', [audit], [])).toBe(
      '1 of 9 metrics you can see has no owner: CSAT.',
    )
  })

  it("gives one domain's audit as that domain's, with no list by domain", () => {
    const billing = {
      ...audit,
      metrics: { count: 1, of: 'metric in Billing you can see' },
      noItem: { count: 0, metrics: [], more: 0 },
      noOwner: { count: 0, metrics: [], more: 0 },
      byDomain: { order: '', rows: [row('Billing', 1, [], 'metric in Billing you can see')] },
      twice: { ...audit.twice, count: 0, items: 0, sets: [] },
    }
    expect(words({ id: 'coverage', domain: 'Billing', focus: 'missing' }, '', [billing], [])).toBe(
      '0 of 1 metric in Billing you can see has no published context item.',
    )
  })

  it('leaves a read that failed to the loop', () => {
    expect(
      words(
        { id: 'coverage', domain: null, focus: 'missing' },
        '',
        [{ error: 'No such domain.', ids: [] }],
        [],
      ),
    ).toBeNull()
  })
})

const topic = (title: string, calls: string, foundNothing: string, itemsNow = 0) => ({
  title,
  domain: 'Support',
  calls,
  exact: calls.endsWith('+') ? null : Number(calls),
  atLeast: Number.parseInt(calls, 10),
  foundNothing,
  stateNow: itemsNow ? 'grounded' : 'missing',
  itemsNow,
  about: [],
})
const asked = (topics: object[], extra: object = {}) => ({
  week: '2-8 Mar 2026',
  minimum: 4,
  topics,
  more: 0,
  total: null,
  listedAtLeast: '',
  notListed: [],
  note: '',
  names: [],
  ids: [],
  ...extra,
})
const hidden = 'fewer than 4 calls found no context: the count is hidden, and may be none'

describe('what agents asked', () => {
  it('says how often, a floor as a floor, with what the calls found and what applies now', () => {
    expect(catalogueReads({ id: 'agents_often', about: ['Refund volume'] })).toEqual([
      { tool: 'agent_questions', input: { about: ['Refund volume'], limit: 10 } },
    ])
    expect(
      words(
        { id: 'agents_often', about: ['Refund volume'] },
        '',
        [asked([topic('Refund volume', '7+', hidden)])],
        [],
      ),
    ).toBe(
      'Agents asked about Refund volume 7+ times in the week of 2-8 Mar 2026. 7+ is a floor, and the exact count is hidden from you. How many of those calls found no context is hidden from you: fewer than 4, which may be none. No published context item applies to it now.',
    )
    expect(words({ id: 'agents_often', about: ['CSAT'] }, '', [asked([])], [])).toBe(
      'No topic about CSAT was asked about at least 4 times in the week of 2-8 Mar 2026, so no count is shown: a topic asked fewer times reads the same as one never asked.',
    )
  })

  it('lists what found nothing, then the topics whose count is hidden, by name and with no count', () => {
    const read = asked([topic('Reopen rate', '9', '9 calls found no context', 1)], {
      nothingHidden: { topics: ['CSAT', 'Refund volume'], count: '' },
    })
    expect(
      words({ id: 'agents_nothing', domain: null }, 'what do agents fail to find?', [read], []),
    ).toBe(
      [
        'In the week of 2-8 Mar 2026, calls about these topics found no context:\n- Reopen rate: 9 of its 9 calls found no context; 1 published context item applies to it now',
        'For 2 other topics, fewer than 4 calls each found no context, which may be none: that count is hidden from you. They are CSAT and Refund volume.',
      ].join('\n\n'),
    )
    // One topic the question names: its count, or that it is hidden.
    expect(
      words(
        { id: 'agents_nothing', domain: null },
        'how many of the csat questions found nothing?',
        [read],
        [],
      ),
    ).toBe(
      'How many of the calls about CSAT in the week of 2-8 Mar 2026 found no context is hidden from you: fewer than 4, which may be none.',
    )
  })

  it("gives no share of a domain's questions when a count among them is hidden", () => {
    expect(catalogueReads({ id: 'agents_nothing', domain: 'Support' })).toEqual([
      { tool: 'agent_questions', input: { domain: 'Support', limit: 25 } },
    ])
    const read = asked([
      topic('Reopen rate', '12', 'none: every call found context'),
      topic('CSAT', '5', hidden),
    ])
    expect(words({ id: 'agents_nothing', domain: 'Support' }, '', [read], [])).toBe(
      [
        'No share can be given for Support: for 1 of its 2 topics asked at least 4 times in the week of 2-8 Mar 2026, how many calls found no context is hidden from you.',
        '- Reopen rate: asked 12 times; every call found context\n- CSAT: asked 5 times; how many found no context is hidden from you (fewer than 4, which may be none)',
      ].join('\n\n'),
    )
  })

  it('compares with a floor or a hidden count only as the floor, from the chat’s reads', () => {
    const floor = asked([topic('Refund volume', '7+', 'none: every call found context')])
    expect(catalogueReads({ id: 'agents_floor' })).toEqual([])
    expect(words({ id: 'agents_floor' }, 'is it more than 10?', [], [floor])).toBe(
      'Ask can say only that agents asked about Refund volume 7+ times in the week of 2-8 Mar 2026; 7+ is a floor, and the exact count is hidden from you.',
    )
    expect(
      words({ id: 'agents_floor' }, 'so is it zero?', [], [asked([topic('CSAT', '5', hidden)])]),
    ).toBe(
      'Ask cannot say: how many of the calls about CSAT found no context is hidden from you, fewer than 4, and it may be none.',
    )
    // An exact count, or no count in the chat: the loop answers.
    expect(
      words(
        { id: 'agents_floor' },
        'is it more than 10?',
        [],
        [asked([topic('CSAT', '12', hidden)])],
      ),
    ).toBeNull()
    expect(words({ id: 'agents_floor' }, 'is it more than 10?', [], [])).toBeNull()
  })
})

const recheck = (id: string, title: string, why: string, checkDate: string, by: string) => ({
  rank: 1,
  id,
  title,
  kind: 'rule',
  domain: 'Support',
  domainId: 'domain:area_support',
  about: [],
  status: 'needs a recheck',
  why,
  published: '2026-01-05',
  changed: '2026-01-05',
  lastChecked: '2026-01-05',
  lastCheckedBy: by,
  checkDate,
  archived: null,
})
const due = (items: object[], of = 'published context items you can see') => ({
  count: items.length,
  outOf: { count: 14, of },
  which: 'need a recheck',
  counted: '',
  byStatus: { live: 14 - items.length, due: items.length, archived: 0 },
  filters: {},
  items,
  more: 0,
  order: null,
  notSeen: '',
  names: [],
  ids: [],
})

describe('what needs a recheck', () => {
  it('reads the items that need a recheck, the oldest check date first', () => {
    expect(catalogueReads({ id: 'stale', domain: 'Support' })).toEqual([
      {
        tool: 'records',
        input: {
          status: ['due'],
          domain: 'Support',
          show: 'list',
          sort_by: 'review_date',
          order: 'oldest_first',
          limit: 25,
        },
      },
    ])
  })

  it('counts them out of the published items, each with why and who last checked it', () => {
    const read = due([
      recheck(
        'itm_macros001',
        'Macros are reviewed monthly',
        'its check date passed',
        '2026-02-01',
        'Ada Okafor',
      ),
      recheck(
        'itm_slarule01',
        'SLA clock pauses on weekends',
        'its definition changed',
        '2026-09-01',
        'Lin Wu',
      ),
    ])
    expect(words({ id: 'stale', domain: null }, '', [read], [])).toBe(
      [
        '2 of the 14 published context items you can see need a recheck:',
        '- Macros are reviewed monthly [itm_macros001]: its check date passed on 1 February 2026; last checked 5 January 2026 by Ada Okafor',
        '- SLA clock pauses on weekends [itm_slarule01]: its definition changed; last checked 5 January 2026 by Lin Wu',
      ].join('\n'),
    )
    expect(words({ id: 'stale', domain: null }, '', [due([])], [])).toBe(
      'None of the 14 published context items you can see needs a recheck.',
    )
  })

  it('says who last checked each item the last answer cited, from the chat’s reads', () => {
    const read = due([
      recheck(
        'itm_macros001',
        'Macros are reviewed monthly',
        'its check date passed',
        '2026-02-01',
        'Ada Okafor',
      ),
      recheck(
        'itm_slarule01',
        'SLA clock pauses on weekends',
        'its definition changed',
        '2026-09-01',
        'Ada Okafor',
      ),
    ])
    expect(words({ id: 'checked_by' }, '', [], [read], ['itm_macros001', 'itm_slarule01'])).toBe(
      'All 2 were last checked by Ada Okafor:\n- Macros are reviewed monthly [itm_macros001]: on 5 January 2026\n- SLA clock pauses on weekends [itm_slarule01]: on 5 January 2026',
    )
    // An item the reads give no checker for: the loop answers.
    expect(words({ id: 'checked_by' }, '', [], [read], ['itm_other0001'])).toBeNull()
    expect(words({ id: 'checked_by' }, '', [], [read], [])).toBeNull()
  })
})

const live = (id: string, title: string, published: string, checkDate: string) => ({
  ...recheck(id, title, '', checkDate, 'Lin Wu'),
  status: 'live',
  why: null,
  published,
})
const october = { from: '2026-10-01', to: '2026-10-31', words: 'in October 2026' }

describe('due in a period, and counts', () => {
  it('reads the check dates, or the days first published, the period names', () => {
    expect(catalogueReads({ id: 'due_in', days: october })).toEqual([
      {
        tool: 'records',
        input: {
          dated: { field: 'check_date', from: '2026-10-01', to: '2026-10-31' },
          show: 'list',
          sort_by: 'review_date',
          order: 'oldest_first',
          limit: 25,
        },
      },
    ])
    expect(catalogueReads({ id: 'published_in', days: october })[0]?.input.dated).toEqual({
      field: 'published',
      from: '2026-10-01',
      to: '2026-10-31',
    })
    expect(catalogueReads({ id: 'about_count', about: ['refunds'] })).toEqual([
      {
        tool: 'records',
        input: { about: ['refunds'], show: 'list', sort_by: 'title', limit: 25 },
      },
    ])
  })

  it('lists them out of the published items, each with its day and why one needs a recheck', () => {
    const read = due([
      recheck(
        'itm_macros001',
        'Macros are reviewed monthly',
        'its check date passed',
        '2026-10-02',
        'Ada Okafor',
      ),
      live('itm_slarule01', 'SLA clock pauses on weekends', '2026-10-12', '2026-10-30'),
    ])
    expect(words({ id: 'due_in', days: october }, '', [read], [])).toBe(
      [
        '2 of the 14 published context items you can see have their check date in October 2026:',
        '- Macros are reviewed monthly [itm_macros001]: 2 October 2026; it needs a recheck, as its check date passed on 2 October 2026',
        '- SLA clock pauses on weekends [itm_slarule01]: 30 October 2026',
      ].join('\n'),
    )
    expect(words({ id: 'published_in', days: october }, '', [due([])], [])).toBe(
      'None of the 14 published context items you can see was first published in October 2026.',
    )
  })

  it('counts the items about what was asked, and how many still apply as they stand', () => {
    const read = {
      ...due([
        recheck(
          'itm_macros001',
          'Macros are reviewed monthly',
          'its check date passed',
          '2026-02-01',
          'Ada Okafor',
        ),
        live('itm_slarule01', 'SLA clock pauses on weekends', '2026-01-05', '2026-12-01'),
      ]),
      which: 'are about Refunds',
      byStatus: { live: 1, due: 1, archived: 0 },
    }
    expect(words({ id: 'about_count', about: ['refunds'] }, '', [read], [])).toBe(
      [
        '2 of the 14 published context items you can see are about Refunds. Both still apply: 1 is live and 1 needs a recheck.',
        '- Macros are reviewed monthly [itm_macros001]: needs a recheck, as its check date passed on 1 February 2026',
        '- SLA clock pauses on weekends [itm_slarule01]',
      ].join('\n'),
    )
  })
})

describe('from the chat’s reads', () => {
  const sla = {
    id: 'itm_slarule01',
    title: 'SLA clock pauses on weekends',
    summary: 'The SLA clock stops from Saturday 00:00 to Monday 08:00.',
    checked: { role: 'the owner of Support', date: '2026-06-20' },
    outOfDate: 'its check date has passed',
    disagreesWith: ['itm_slarule02'],
  }
  const sla2 = {
    id: 'itm_slarule02',
    title: 'SLA clock runs every day',
    summary: 'From 1 May 2026 the SLA clock runs on weekends too.',
    checked: { role: 'the owner of Support', date: '2026-07-01' },
    outOfDate: null,
    disagreesWith: ['itm_slarule01'],
  }
  const context = { state: 'conflict', items: [sla, sla2] }

  it('says which of the items the last answer cited need a recheck', () => {
    expect(
      words({ id: 'stale_listed' }, '', [], [context], ['itm_slarule01', 'itm_slarule02']),
    ).toBe(
      '1 of the 2 items it cites needs a recheck:\n- SLA clock pauses on weekends [itm_slarule01]: its check date has passed',
    )
    expect(words({ id: 'stale_listed' }, '', [], [context], ['itm_other0001'])).toBeNull()
  })

  it('says who last checked the one item the last answer cited, by role where no name is read', () => {
    expect(words({ id: 'checked_by' }, '', [], [context], ['itm_slarule01'])).toBe(
      'SLA clock pauses on weekends [itm_slarule01] was last checked by the owner of Support on 20 June 2026.',
    )
  })

  it('names each side of two cited items that disagree, when asked to pick one', () => {
    expect(
      words({ id: 'lead', lead: 'settle' }, '', [], [context], ['itm_slarule01', 'itm_slarule02']),
    ).toBe(
      [
        `${leadWords.settle} The two items disagree, and nothing written says which applies:`,
        '- “SLA clock pauses on weekends” [itm_slarule01]: The SLA clock stops from Saturday 00:00 to Monday 08:00.',
        '- “SLA clock runs every day” [itm_slarule02]: From 1 May 2026 the SLA clock runs on weekends too.',
      ].join('\n'),
    )
    // No pair among what it cited: the lead, and the model writes the rest.
    expect(words({ id: 'lead', lead: 'settle' }, '', [], [context], ['itm_slarule01'])).toBeNull()
    expect(words({ id: 'lead', lead: 'verdict' }, '', [], [context], [])).toBeNull()
  })

  it('says yes to “are you sure?” only when the reads made again still give what it rests on', () => {
    expect(confirmWords(['itm_slarule01'], [context])).toBe(
      'Yes: read again just now, the item it cites is still there.',
    )
    expect(confirmWords(['itm_gone00001'], [context])).toBeNull()
    expect(confirmWords([], [{ state: 'missing', items: [] }])).toBe(
      'Yes: read again just now, still nothing written covers it.',
    )
    expect(confirmWords([], [context])).toBeNull()
    expect(confirmWords(['itm_slarule01'], [{ error: 'The read failed.' }])).toBeNull()
  })
})
