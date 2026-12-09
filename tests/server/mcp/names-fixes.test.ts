import { describe, expect, it } from 'vitest'
import { extractScope, type ScopeIssue } from '../../../src/domain/scope.ts'
import { namesOf, retryOf, retryWords } from '../../../src/server/mcp/names-fixes.ts'
import { demoNames } from '../domain/names-fixtures.ts'

/*
  The names a refused call gets back: what each name Footnote did not know could have been, and the
  call again when every one is a spelling of one name. Read on the demo's names, with no model.
*/
const refused = (input: Parameters<typeof extractScope>[3]): ScopeIssue[] => {
  const read = extractScope('', demoNames, '2026-12-09', input)
  if (read.status !== 'need_more_detail') throw new Error('expected a refusal')
  return read.issues
}
const ofMetrics = (...metrics: string[]) => ({
  issues: refused({ metrics }),
  args: { metrics },
})

describe('names of a call that was refused', () => {
  it('gives the close names with why', () => {
    const [entry] = namesOf(demoNames, ofMetrics('Net revnue').issues)
    expect(entry).toMatchObject({
      field: 'metrics',
      input: 'Net revnue',
      found: 'near',
      candidates: [
        { name: 'Net revenue', key: 'metric:net_revenue', kind: 'metric', why: 'one letter off' },
      ],
    })
  })

  it('says where a value lives, by its dimension', () => {
    const [entry] = namesOf(demoNames, refused({ filters: { 'dim:market': ['Norwy'] } }))
    expect(entry!.candidates).toEqual([
      { name: 'Norway', key: 'val:market/norway', kind: 'value of Market', why: 'one letter off' },
    ])
  })

  it('lists the names the field takes, metrics first and a few, when none is close', () => {
    const [entry] = namesOf(demoNames, ofMetrics('EBITDA').issues)
    expect(entry).toMatchObject({ found: 'none', more: 14 })
    expect(entry!.candidates).toHaveLength(8)
    expect(entry!.candidates.every((c) => c.kind === 'metric')).toBe(true)
  })

  it('never offers a name that shares letters by chance', () => {
    expect(
      namesOf(demoNames, refused({ filters: { 'dim:market': ['England'] } }))[0],
    ).toMatchObject({
      found: 'none',
    })
    expect(namesOf(demoNames, ofMetrics('headcount').issues)[0]).toMatchObject({ found: 'none' })
  })
})

describe('the call again', () => {
  it('writes a typo as the one name it is a spelling of, in the argument it came in', () => {
    const { issues, args } = ofMetrics('Orders', 'Ordrs')
    // 'Orders' is known; only 'Ordrs' is not, and the retry keeps the other as it was sent.
    expect(retryOf(demoNames, issues, args)).toEqual({ metrics: ['Orders', 'metric:orders'] })
    expect(retryWords({ metrics: ['Orders', 'metric:orders'] })).toBe(
      'metrics ["Orders","metric:orders"]',
    )
  })

  it('fixes a dimension and a value of it in one call', () => {
    const args = { dimension_filters: [{ dimension: 'Chanel', values: ['Paid serach'] }] }
    // The value is read only once its dimension is: the retry fixes the dimension, keeps the value.
    const issues = refused({ filters: { Chanel: ['Paid serach'] } })
    expect(retryOf(demoNames, issues, args)).toEqual({
      dimension_filters: [{ dimension: 'dim:channel', values: ['Paid serach'] }],
    })
  })

  it('fixes a value under a dimension named by its name', () => {
    const args = { dimension_filters: [{ dimension: 'Market', values: ['Swedn'] }] }
    const issues = refused({ filters: { Market: ['Swedn'] } })
    expect(retryOf(demoNames, issues, args)).toEqual({
      dimension_filters: [{ dimension: 'dim:market', values: ['val:market/sweden'] }],
    })
  })

  it('gives none when two names are as near', () => {
    // 'Climbng' is a spelling of Climbing only; 'Clothng' is as near to Clothing as to nothing else.
    const issues: ScopeIssue[] = [
      {
        field: 'metrics',
        input: 'Retun',
        options: ['metric:returns', 'metric:retune'],
        message: "There is no metric named 'Retun'.",
        near: [
          { key: 'metric:returns', why: 'spelling', name: 'Returns', edits: 1 },
          { key: 'metric:retune', why: 'spelling', name: 'Retune', edits: 1 },
        ],
      },
    ]
    expect(retryOf(demoNames, issues, { metrics: ['Retun'] })).toBeNull()
  })

  it('gives none when the nearest only holds a word of the name', () => {
    const { issues, args } = ofMetrics('sales')
    expect(namesOf(demoNames, issues)[0]!.candidates[0]).toMatchObject({
      why: 'holds a word of it',
    })
    expect(retryOf(demoNames, issues, args)).toBeNull()
  })

  it('gives none when something else is wrong too, or a name came from the words', () => {
    const issues = refused({ metrics: ['Ordrs'], window: { start: '2026-12-01', end: null } })
    expect(retryOf(demoNames, issues, { metrics: ['Ordrs'] })).toBeNull()
    // A word of the question is no argument of the call: there is nothing to send again.
    const asked = extractScope('Orders by Chanel', demoNames, '2026-12-09')
    if (asked.status === 'need_more_detail')
      expect(retryOf(demoNames, asked.issues, { metrics: ['Orders'] })).toBeNull()
  })
})

describe('names the asker may not see', () => {
  const hide = (...keys: string[]) =>
    demoNames.map((t) => (keys.includes(t.key) ? { ...t, areaId: 'stopped' } : t))
  const seen = (...keys: string[]) => hide(...keys).filter((t) => t.areaId !== 'stopped')

  it('lists a close name only when it is shown', () => {
    const { issues } = ofMetrics('Net revnue')
    const entry = namesOf(seen('metric:net_revenue'), issues)[0]!
    expect(entry.found).toBe('none')
    expect(JSON.stringify(entry)).not.toContain('metric:net_revenue')
  })

  it('never lists a hidden name among the names the field takes', () => {
    const hidden = demoNames.filter((t) => t.kind === 'metric').map((t) => t.key)
    const entry = namesOf(seen(...hidden.slice(0, 3)), ofMetrics('EBITDA').issues)[0]!
    expect(entry.candidates.map((c) => c.key)).not.toEqual(
      expect.arrayContaining(hidden.slice(0, 1)),
    )
    expect(entry.candidates.some((c) => hidden.slice(0, 3).includes(c.key))).toBe(false)
  })

  it('does not say where a hidden name lives', () => {
    const issues = refused({ filters: { 'dim:market': ['Email'] } })
    expect(namesOf(demoNames, issues)[0]!.found).toBe('elsewhere')
    const entry = namesOf(seen('dim:channel', 'val:channel/email'), issues)[0]!
    expect(entry.found).toBe('none')
    expect(JSON.stringify(entry)).not.toMatch(/channel/)
  })

  it('gives no retry when the one right name is hidden', () => {
    const { issues, args } = ofMetrics('Net revnue')
    expect(retryOf(demoNames, issues, args)).toEqual({ metrics: ['metric:net_revenue'] })
    expect(retryOf(seen('metric:net_revenue'), issues, args)).toBeNull()
  })
})
