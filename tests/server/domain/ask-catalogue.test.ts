import { describe, expect, it } from 'vitest'
import {
  aboutWords,
  catalogue,
  disposed,
  domainsNamed,
  focusOf,
  scriptedPlan,
  type Plan,
  type PlanChat,
} from '../../../src/domain/ask-catalogue.ts'

/*
  Ask's answer catalogue (src/domain/ask-catalogue.ts): the planner proposes, code disposes. Each
  entry on the questions it is for, and on the nearby ones it must leave to Ask's loop; the
  domain a question names, confirmed against the workspace's; and the scripted planner, which
  plans a question by its words as code confirms it.
*/

const domains = ['Sales', 'Marketing', 'Customer value', 'Field ops']
const chat = (over: Partial<PlanChat> = {}): PlanChat => ({ domains, owns: [], ...over })
const entry = (plan: Plan, question: string, over: Partial<PlanChat> = {}) =>
  disposed(plan, question, chat(over))

describe('coverage', () => {
  it('answers what is missing, unowned or written twice, workspace-wide or in a domain', () => {
    expect(
      entry({ kind: 'coverage' }, 'which metrics have no context yet? anything missing?'),
    ).toEqual({
      entry: { id: 'coverage', domain: null, focus: 'missing' },
    })
    expect(
      entry({ kind: 'coverage', domain: 'field ops' }, 'what is undocumented in Field ops?'),
    ).toEqual({
      entry: { id: 'coverage', domain: 'Field ops', focus: 'missing' },
    })
    expect(entry({ kind: 'coverage' }, 'is anything written down twice?')).toEqual({
      entry: { id: 'coverage', domain: null, focus: 'twice' },
    })
    expect(entry({ kind: 'coverage' }, 'which area has the thinnest documentation?')).toEqual({
      entry: { id: 'coverage', domain: null, focus: 'least' },
    })
    expect(entry({ kind: 'coverage' }, 'are any metrics unowned?')).toEqual({
      entry: { id: 'coverage', domain: null, focus: 'unowned' },
    })
  })

  it('takes a narrowing follow-up to the domain it names', () => {
    expect(
      entry({ kind: 'coverage', domain: 'Sales' }, 'just the ones in Sales', {
        before: 'what is missing from our documentation?',
      }),
    ).toEqual({ entry: { id: 'coverage', domain: 'Sales', focus: 'missing' } })
  })

  it('leaves to the loop what the words do not ask, and a domain the words do not name', () => {
    expect(entry({ kind: 'coverage' }, 'what applies to returns in Spain?')).toEqual({
      fallback: 'words',
    })
    // A figure counted twice is no item written twice.
    expect(entry({ kind: 'coverage' }, 'how many payments were taken twice last week?')).toEqual({
      fallback: 'words',
    })
    expect(entry({ kind: 'coverage', domain: 'Finance' }, 'what is missing in Finance?')).toEqual({
      fallback: 'slots',
    })
    expect(entry({ kind: 'coverage', domain: 'Sales' }, 'what is missing in Marketing?')).toEqual({
      fallback: 'slots',
    })
    expect(
      entry({ kind: 'coverage' }, 'which of those have nothing written?', {
        before: 'list our metrics',
      }),
    ).toEqual({ fallback: 'slots' })
  })
})

describe('stale', () => {
  it('answers what needs a recheck, workspace-wide, in a domain, or in the one the person owns', () => {
    expect(entry({ kind: 'stale' }, 'is anything out of date?')).toEqual({
      entry: { id: 'stale', domain: null },
    })
    expect(entry({ kind: 'stale' }, 'what in Marketing needs a recheck?')).toEqual({
      entry: { id: 'stale', domain: 'Marketing' },
    })
    expect(
      entry({ kind: 'stale', mine: true }, 'anything stale in the domain I run?', {
        owns: ['Sales'],
      }),
    ).toEqual({ entry: { id: 'stale', domain: 'Sales' } })
  })

  it('leaves a period, the last answer’s own list, and a domain it cannot tell to the loop', () => {
    expect(entry({ kind: 'stale' }, 'which checks fall overdue in November?')).toEqual({
      fallback: 'slots',
    })
    expect(
      entry({ kind: 'stale' }, 'which of those are overdue?', {
        before: 'what is written about Spain?',
      }),
    ).toEqual({ fallback: 'slots' })
    expect(
      entry({ kind: 'stale', mine: true }, 'anything stale in my domains?', {
        owns: ['Sales', 'Marketing'],
      }),
    ).toEqual({ fallback: 'slots' })
    expect(entry({ kind: 'stale' }, 'what does the returns rule say?')).toEqual({
      fallback: 'words',
    })
    expect(entry({ kind: 'stale' }, 'what is out of date, by domain?')).toEqual({
      fallback: 'slots',
    })
  })
})

describe('due in a period, and of the last answer’s list', () => {
  it('answers which checks fall due on the days a period names, read from today', () => {
    expect(
      entry({ kind: 'stale' }, 'which checks fell due in October?', { today: '2026-10-23' }),
    ).toEqual({
      entry: {
        id: 'due_in',
        days: { from: '2026-10-01', to: '2026-10-31', words: 'in October 2026' },
      },
    })
  })

  it('answers which of the items the last answer cited need a recheck', () => {
    expect(
      entry({ kind: 'stale' }, 'which of those need a recheck?', {
        before: 'what is written about Spain?',
        cited: 3,
      }),
    ).toEqual({ entry: { id: 'stale_listed' } })
  })

  it('leaves a period with no today, or with a domain, to the loop', () => {
    expect(entry({ kind: 'stale' }, 'which checks fell due in October?')).toEqual({
      fallback: 'slots',
    })
    expect(
      entry({ kind: 'stale' }, 'which checks in Sales fell due in October?', {
        today: '2026-10-23',
      }),
    ).toEqual({ fallback: 'slots' })
  })
})

describe('counts', () => {
  it('answers how many items are about what the words name', () => {
    expect(
      entry(
        { kind: 'count', about: ['refunds'] },
        'how many items are about refunds, and how many still apply?',
      ),
    ).toEqual({ entry: { id: 'about_count', about: ['refunds'] } })
  })

  it('answers what went into the context on the days a period names', () => {
    expect(
      entry({ kind: 'count' }, 'what has gone into context since the start of the quarter?', {
        today: '2026-10-23',
      }),
    ).toEqual({
      entry: {
        id: 'published_in',
        days: { from: '2026-10-01', to: '2026-10-23', words: 'from 1 to 23 October 2026' },
      },
    })
  })

  it('leaves a name the words do not hold, a domain and a count of nothing written to the loop', () => {
    expect(entry({ kind: 'count', about: ['churn'] }, 'how many items are about refunds?')).toEqual(
      { fallback: 'slots' },
    )
    expect(
      entry({ kind: 'count', about: ['refunds'] }, 'how many items in Sales are about refunds?'),
    ).toEqual({ fallback: 'slots' })
    expect(entry({ kind: 'count' }, 'how many refunds did we make?')).toEqual({
      fallback: 'words',
    })
  })
})

describe('a lead code writes', () => {
  const lead = (kind: Plan['kind'], question: string, over: Partial<PlanChat> = {}) =>
    entry({ kind }, question, over)

  it('keeps each kind only when the words ask it', () => {
    expect(lead('verdict', 'is it safe to use refund volume in a report?')).toEqual({
      entry: { id: 'lead', lead: 'verdict' },
    })
    expect(lead('verdict', 'should Billing trust the refund numbers?')).toEqual({
      entry: { id: 'lead', lead: 'verdict' },
    })
    expect(lead('verdict', 'one bad week of CSAT, worth flagging or not?')).toEqual({
      entry: { id: 'lead', lead: 'verdict' },
    })
    expect(lead('predict', 'will the refund rule still apply come January?')).toEqual({
      entry: { id: 'lead', lead: 'predict' },
    })
    expect(lead('settle', 'pick one for my report')).toEqual({
      entry: { id: 'lead', lead: 'settle' },
    })
    expect(lead('figure', 'how many refunds were paid twice after the switch?')).toEqual({
      entry: { id: 'lead', lead: 'figure' },
    })
    expect(lead('others', 'is a 9% reopen rate normal for a software company?')).toEqual({
      entry: { id: 'lead', lead: 'others' },
    })
  })

  it('leaves the questions near them to the loop', () => {
    for (const [kind, question] of [
      ['verdict', 'what should I know about refunds?'],
      ['verdict', 'where should I start today?'],
      ['predict', 'when will the refund rule be checked?'],
      ['settle', 'which one do you mean?'],
      ['settle', 'and who decides which one is right?'],
      ['figure', 'how many items are about refunds?'],
      ['others', 'what is written about reopen rate?'],
    ] as const)
      expect(lead(kind, question)).toEqual({ fallback: 'words' })
  })
})

describe('are you sure', () => {
  it('answers whether the last answer holds, after one', () => {
    expect(entry({ kind: 'confirm' }, 'are you sure?', { before: 'what is stale?' })).toEqual({
      entry: { id: 'confirm' },
    })
    expect(entry({ kind: 'confirm' }, 'is that right?', { before: 'who owns CSAT?' })).toEqual({
      entry: { id: 'confirm' },
    })
  })

  it('leaves a first question, and a question that asks more, to the loop', () => {
    expect(entry({ kind: 'confirm' }, 'are you sure?')).toEqual({ fallback: 'words' })
    expect(
      entry({ kind: 'confirm' }, 'is that all of Billing or only refunds?', {
        before: 'what is stale?',
      }),
    ).toEqual({ fallback: 'words' })
  })
})

describe('agents', () => {
  it('answers how often agents asked about a subject the words name', () => {
    expect(
      entry(
        { kind: 'agents', about: ['Gross margin', 'Spain'] },
        'how often do agents ask about gross margin in Spain?',
      ),
    ).toEqual({ entry: { id: 'agents_often', about: ['Gross margin', 'Spain'] } })
  })

  it('answers what agents found nothing for, or one domain’s share', () => {
    expect(entry({ kind: 'agents' }, 'what do the agents never find anything for?')).toEqual({
      entry: { id: 'agents_nothing', domain: null },
    })
    expect(
      entry(
        { kind: 'agents', domain: 'Customer value' },
        'how many Customer value questions came back empty?',
      ),
    ).toEqual({ entry: { id: 'agents_nothing', domain: 'Customer value' } })
  })

  it('answers a comparison with a count of what agents asked, after one', () => {
    expect(
      entry({ kind: 'agents' }, 'is that over 40?', {
        before: 'how often did agents ask about refunds this week?',
      }),
    ).toEqual({ entry: { id: 'agents_floor' } })
    expect(
      entry({ kind: 'agents' }, 'so none at all?', { before: 'which questions found nothing?' }),
    ).toEqual({ entry: { id: 'agents_floor' } })
    expect(
      entry({ kind: 'agents' }, 'is it more than 40 calls?', {
        before: 'how often did agents ask about refunds this week?',
      }),
    ).toEqual({ entry: { id: 'agents_floor' } })
  })

  it('leaves to the loop a subject the words do not name, and a question about agents that asks no count', () => {
    expect(
      entry({ kind: 'agents', about: ['Churn rate'] }, 'how often do agents ask about refunds?'),
    ).toEqual({ fallback: 'slots' })
    expect(entry({ kind: 'agents', about: [] }, 'how often do agents ask?')).toEqual({
      fallback: 'slots',
    })
    expect(entry({ kind: 'agents' }, 'what are agents told about refunds?')).toEqual({
      fallback: 'words',
    })
    expect(entry({ kind: 'agents' }, 'is that over 40?')).toEqual({ fallback: 'words' })
  })
})

describe('who checked', () => {
  it('answers who checked what the last answer listed, and leaves anything else', () => {
    expect(entry({ kind: 'owner' }, 'and who checked them?', { before: 'what is stale?' })).toEqual(
      {
        entry: { id: 'checked_by' },
      },
    )
    expect(
      entry({ kind: 'owner' }, 'who checked it last, and when?', {
        before: 'what have we got on the refund rule?',
        cited: 1,
      }),
    ).toEqual({ entry: { id: 'checked_by' } })
    expect(
      entry({ kind: 'owner' }, 'who checked it last?', {
        before: 'what have we got on refunds?',
        cited: 2,
      }),
    ).toEqual({ fallback: 'slots' })
    expect(entry({ kind: 'owner' }, 'who checked the Spain rule?')).toEqual({ fallback: 'slots' })
    expect(entry({ kind: 'owner' }, 'who owns Sales?')).toEqual({ fallback: 'not_built' })
  })
})

describe('kinds with no entry', () => {
  it('goes to the loop, by the kind proposed', () => {
    for (const kind of ['applies', 'meaning', 'decline', 'which_one'] as const)
      expect(entry({ kind }, 'what is missing?')).toEqual({ fallback: 'not_built' })
    expect(entry({ kind: 'other' }, 'how do I publish an item?')).toEqual({ fallback: 'other' })
  })

  it('lists every entry once, the planner’s with the reads they make', () => {
    const ids = catalogue.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(catalogue.filter((e) => e.picked === 'code').map((e) => e.id)).toEqual([
      'which_one',
      'one_persons_work',
      'no_figures',
      'definition_source',
    ])
  })
})

describe('the words', () => {
  it('names the workspace’s domains a question holds, as whole words', () => {
    expect(domainsNamed('anything stale in customer value?', domains)).toEqual(['Customer value'])
    expect(domainsNamed('what about salesforce?', domains)).toEqual([])
  })

  it('reads what a coverage question asks for most', () => {
    expect(focusOf('do we document anything twice?')).toBe('twice')
    expect(focusOf('which domain is worst covered?')).toBe('least')
    expect(focusOf('which domain is documented best?')).toBe('missing')
    expect(focusOf('do any metrics have no owner?')).toBe('unowned')
    expect(focusOf('what is missing?')).toBe('missing')
  })

  it('reads the names a question asks about, without its period', () => {
    expect(aboutWords('how often did agents ask about refunds in Spain this week?')).toEqual([
      'refunds',
      'Spain',
    ])
    expect(aboutWords('how much do agents ask about the churn rate?')).toEqual(['churn rate'])
    expect(aboutWords('how often do agents ask?')).toEqual([])
  })
})

describe('the scripted planner', () => {
  it('plans a question by its words, as code confirms it', () => {
    const plans = [
      'is anything out of date in Sales?',
      'what is undocumented?',
      'how often do agents ask about refunds?',
      'what do agents fail to find?',
      'what applies to returns in Spain?',
    ].map((q) => scriptedPlan(q, chat()))
    expect(plans).toEqual([
      { kind: 'stale', domain: 'Sales' },
      { kind: 'coverage' },
      { kind: 'agents', about: ['refunds'] },
      { kind: 'agents' },
      { kind: 'other' },
    ])
    for (const [i, q] of ['is anything out of date in Sales?', 'what is undocumented?'].entries())
      expect(disposed(plans[i]!, q, chat())).toHaveProperty('entry')
  })

  it('plans a follow-up with the question before it', () => {
    expect(
      scriptedPlan(
        'is that more than 30?',
        chat({ before: 'how often do agents ask about refunds?' }),
      ),
    ).toEqual({
      kind: 'agents',
    })
    expect(scriptedPlan('who checked those?', chat({ before: 'what is stale?' }))).toEqual({
      kind: 'owner',
    })
    expect(scriptedPlan('only the ones in Marketing', chat({ before: 'what is stale?' }))).toEqual({
      kind: 'stale',
      domain: 'Marketing',
    })
    expect(scriptedPlan('are you sure?', chat({ before: 'what is stale?' }))).toEqual({
      kind: 'confirm',
    })
  })

  it('plans the kinds a lead is written for, and counts', () => {
    expect(
      [
        'is it safe to use refund volume in a report?',
        'will the refund rule still apply come January?',
        'settle the refund conflict for me',
        'how many refunds were paid twice?',
        'is a 9% reopen rate normal for a software company?',
        'how many items are about refunds, and how many still apply?',
      ].map((q) => scriptedPlan(q, chat()).kind),
    ).toEqual(['verdict', 'predict', 'settle', 'figure', 'others', 'count'])
    expect(scriptedPlan('how many items are about refunds in Billing?', chat()).about).toEqual([
      'refunds',
      'Billing',
    ])
  })
})
