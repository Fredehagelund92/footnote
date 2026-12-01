import { describe, expect, it } from 'vitest'
import { liveVersion, type Version, type VersionKind } from '@/model/history'

// The version agents get now: the newest one that changed something, unless an archive came
// after it; never a check.

const v = (n: number, kind: VersionKind, comparable = true): Version => ({
  v: n,
  who: 'Jon Abara',
  on: '2026-10-01',
  kind,
  summary: '',
  field: '',
  before: '',
  after: '',
  ...(comparable ? { comparable: true as const } : {}),
})

describe('liveVersion', () => {
  it('is the newest version agents got, past an owner change that came after it', () => {
    const versions = [v(4, 'owners', false), v(3, 'wording'), v(2, 'wording'), v(1, 'published')]
    expect(liveVersion(versions)?.v).toBe(3)
  })

  it('is never a check: a check confirmed the version before it', () => {
    const versions = [v(4, 'checked'), v(3, 'checked'), v(2, 'link'), v(1, 'published')]
    expect(liveVersion(versions)?.v).toBe(2)
  })

  it('is never a conflict mark, which only flagged the version before it', () => {
    expect(liveVersion([v(3, 'conflict'), v(2, 'wording'), v(1, 'published')])?.v).toBe(2)
  })

  it('is none when the item was archived after its last version', () => {
    expect(liveVersion([v(3, 'archived', false), v(2, 'wording'), v(1, 'published')])).toBe(
      undefined,
    )
  })

  it("is a definition's newest, which carries no mark", () => {
    expect(liveVersion([v(2, 'wording', false), v(1, 'published', false)])?.v).toBe(2)
  })

  it('is none for no versions', () => {
    expect(liveVersion([])).toBe(undefined)
  })
})
