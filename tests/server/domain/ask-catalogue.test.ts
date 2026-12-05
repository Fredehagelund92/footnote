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
  })
})
