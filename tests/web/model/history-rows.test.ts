import { describe, expect, it } from 'vitest'
import {
  lastCheckOf,
  numbered,
  periodOf,
  rowNote,
  rowWords,
  versionAtRow,
  type Version,
  type VersionKind,
} from '@/model/history'

// History's rows in one line that names the field, a second only for what the first leaves out,
// and the window's versions: numbered from the first, opened from any row, read for a while.

const v = (n: number, kind: VersionKind, more: Partial<Version> = {}): Version => ({
  v: n,
  who: 'Jon Abara',
  on: `2026-10-${String(n).padStart(2, '0')}`,
  kind,
  summary: '',
  field: '',
  before: '',
  after: '',
  ...(kind === 'owners' || kind === 'archived' ? {} : { comparable: true as const }),
  ...more,
})

describe('a row of the history', () => {
  it('names the field it changed, in one line', () => {
    expect(rowWords(v(3, 'wording', { field: 'What agents should know' }), false)).toEqual({
      who: 'Jon',
      what: 'changed the text',
    })
    expect(rowWords(v(3, 'wording', { field: 'Title' }), false).what).toBe('changed the title')
    expect(rowWords(v(3, 'link', { field: 'Source' }), false).what).toBe('changed the link')
    expect(rowWords(v(3, 'dates', { field: 'When' }), false).what).toBe('changed the dates')
    expect(rowNote(v(3, 'wording', { field: 'Title', summary: 'Changed the title.' }))).toBe('')
  })

  it('is one line for a check and a plain publish', () => {
    expect(rowWords(v(4, 'checked'), false).what).toBe('checked it: still true')
    expect(rowNote(v(4, 'checked', { summary: 'Checked against the source: still true.' }))).toBe(
      '',
    )
    expect(rowWords(v(1, 'published'), true).what).toBe('published it')
    expect(rowNote(v(1, 'published', { summary: 'Published.' }))).toBe('')
  })

  it('says on a second line who suggested or sent it, and an owner’s permission', () => {
    const sent = v(2, 'wording', {
      field: 'What agents should know',
      sentBy: 'Claude Code for Lars Dahl',
    })
    expect(rowWords(sent, false).what).toBe('changed the text')
    expect(rowNote(sent)).toBe('Sent by Claude Code for Lars Dahl.')
    const sentTitle = v(2, 'wording', { field: 'Title', sentBy: 'Claude Code for Lars Dahl' })
    expect(rowWords(sentTitle, false).what).toBe('changed the title')
    expect(rowNote(sentTitle)).toBe('Sent by Claude Code for Lars Dahl.')
    const policy = v(3, 'wording', {
      sentBy: 'Claude Code for Ravi Kapoor',
      policy: { undo: null, undone: true },
    })
    expect(rowWords(policy, false)).toEqual({ who: "Ravi's agent", what: 'published it' })
    expect(rowNote(policy)).toBe("With Jon's permission to publish without review. Undone since.")
  })
})

describe('the versions of the window', () => {
  const versions = [
    v(7, 'owners', { after: 'Ines Duarte added as an owner.' }),
    v(6, 'checked'),
    v(5, 'checked'),
    v(4, 'wording', { field: 'Title' }),
    v(3, 'checked'),
    v(2, 'link', { field: 'Source' }),
    v(1, 'published'),
  ]

  it('numbers only the versions that changed something, from the first', () => {
    expect(numbered(versions).map((x) => [x.version.v, x.n])).toEqual([
      [4, 3],
      [2, 2],
      [1, 1],
    ])
  })

  it('opens a check at the version it confirmed, and a version at itself', () => {
    expect(versionAtRow(versions, versions[1]!)?.v).toBe(4)
    expect(versionAtRow(versions, versions[4]!)?.v).toBe(2)
    expect(versionAtRow(versions, versions[3]!)?.v).toBe(4)
    expect(versionAtRow(versions, versions[0]!)?.v).toBe(4)
  })

  it('says when agents read it, and the last check while they did', () => {
    expect(periodOf(versions, versions[5]!)).toBe(
      'Agents read this from 2 Oct 2026 until 4 Oct 2026.',
    )
    expect(periodOf(versions, versions[3]!)).toBe('Agents read this now, since 4 Oct 2026.')
    expect(lastCheckOf(versions, versions[3]!)?.v).toBe(6)
    expect(lastCheckOf(versions, versions[5]!)?.v).toBe(3)
    expect(lastCheckOf(versions, versions[6]!)).toBe(undefined)
  })

  it('reads a version archived since until the archive', () => {
    const archived = [v(3, 'archived'), v(2, 'wording'), v(1, 'published')]
    expect(periodOf(archived, archived[1]!)).toBe(
      'Agents read this from 2 Oct 2026 until 3 Oct 2026.',
    )
  })
})
