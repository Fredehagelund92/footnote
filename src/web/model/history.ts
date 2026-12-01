import { DEMO_TODAY, today } from '@/lib/today'
import { dayMonth, dayMonthYear, monthYearLong } from '@/lib/dates'
import type { LogEntry } from '@/model/items'
import type { FieldSide } from '@/model/review'
// A context item's or a definition's versions as the app reads them (src/web/api): a number,
// who, when and what changed. Pure types and the words a version list says them with.

export type VersionKind =
  | 'wording'
  | 'link'
  | 'formatting'
  | 'dates'
  | 'published'
  | 'returned'
  | 'checked'
  | 'synced'
  | 'archived'
  | 'moved'
  | 'retyped'
  | 'owners'
  | 'conflict'
  | 'family'
  | 'split'
  | 'joined'

export type Version = {
  v: number
  who: string
  /** ISO date. */
  on: string
  kind: VersionKind
  /** One sentence: what this version changed. */
  summary: string
  /** The field it changed, and its words before and after, for the read-only diff. */
  field: string
  before: string
  after: string
  /** The agent that sent the suggestion this version published, and for whom (FR-420). */
  sentBy?: string
  /** Who wrote the suggestion this version published, when the history knows it. */
  from?: string
  /**
   * Published under an owner's policy, without a review round (FR-421): `who` is the owner who set
   * it. `undo` takes the publish back, while the signed-in person may; null when they may not.
   */
  policy?: { undo: string | null; undone: boolean }
  /**
   * A version agents got, with words and fields of its own, which History compares with any other
   * such version. A return, an archive or a change of owners has none.
   */
  comparable?: true
}

/**
 * Two versions of an item as History compares them, the way the review compares a suggestion:
 * every field of each and the stored text of each, mentions as the app's tokens.
 */
export type VersionPair = {
  fields: { before: FieldSide; after: FieldSide }
  source: { before: string; after: string }
}

/** The version History compares one with first: the comparable one just before it, else after. */
export function compareWith(versions: readonly Version[], v: Version): Version | undefined {
  const others = versions.filter((x) => x.comparable && x.v !== v.v)
  return others.find((x) => x.v < v.v) ?? others.at(-1)
}

/** Whether a version changed the words, so it can be restored (a check or a return changed nothing). */
export const restorable = (v: Version) =>
  !['checked', 'returned', 'synced', 'archived', 'moved', 'retyped', 'owners', 'conflict'].includes(
    v.kind,
  )

/**
 * A version of the item's words and fields, as History numbers and opens them: one agents got that
 * changed something. A check confirmed the one before it and a conflict mark only flagged it, so
 * neither is a version of its own here, though the service serves each.
 */
export const isVersion = (v: Version) =>
  !!v.comparable && v.kind !== 'checked' && v.kind !== 'conflict'

/**
 * The version agents get now: the newest one that changed something, unless an archive came after
 * it. A check never is: it confirmed the version before it. A list with no mark on any version (a
 * definition's) has its newest.
 */
export function liveVersion(versions: readonly Version[]): Version | undefined {
  const newest = versions.find((v) => isVersion(v) || v.kind === 'archived')
  if (!newest) return versions.find((v) => v.comparable) ?? versions[0]
  return newest.kind === 'archived' ? undefined : newest
}

/** The versions of an item, newest first, each with its number counted from the first: 1, 2, 3. */
export function numbered(versions: readonly Version[]): { version: Version; n: number }[] {
  const only = versions.filter(isVersion)
  return only.map((version, i) => ({ version, n: only.length - i }))
}

/**
 * The version a row of the history opens: the row itself when it is a version, else the one agents
 * read when it happened, so a check opens the version it confirmed. The first, for a row before any.
 */
export function versionAtRow(versions: readonly Version[], row: Version): Version | undefined {
  const only = versions.filter(isVersion)
  return only.find((v) => v.v <= row.v) ?? only.at(-1)
}

/**
 * How long agents read a version: from its day until the next version's, or an archive's, or
 * still. "Agents read this from 2 Nov 2026 until 13 Nov 2026."
 */
export function periodOf(versions: readonly Version[], version: Version): string {
  const after = versions.filter((v) => v.v > version.v && (isVersion(v) || v.kind === 'archived'))
  const next = after.at(-1)
  return next
    ? `Agents read this from ${dayMonthYear(version.on)} until ${dayMonthYear(next.on)}.`
    : `Agents read this now, since ${dayMonthYear(version.on)}.`
}

/** The last check while a version was the one agents read; none when nobody checked it then. */
export function lastCheckOf(versions: readonly Version[], version: Version): Version | undefined {
  const next = versions.filter((v) => v.v > version.v && isVersion(v)).at(-1)
  return versions.find((v) => v.kind === 'checked' && v.v > version.v && (!next || v.v < next.v))
}

/** A person's first name: "Jon" of "Jon Abara". */
const firstName = (name: string) => name.split(' ')[0] ?? name

/** The person an agent sent a suggestion for: "Lars Dahl" of "Claude Code for Lars Dahl". */
export const sentFor = (sentBy: string) => sentBy.split(' for ').at(-1) ?? sentBy

/** The field a version changed, as a row says it after "changed": "the title", "the text". */
const FIELD_WORDS: Record<string, string> = {
  Title: 'the title',
  'What agents should know': 'the text',
  Source: 'the link',
  When: 'the dates',
  "Don't conclude": "Don't conclude",
}

/** The field a version changed, as the window's list names it in two or three words. */
const FIELD_SHORT: Record<string, string> = {
  Title: 'title',
  'What agents should know': 'text',
  Source: 'link',
  When: 'dates',
  Domain: 'domain',
  Kind: 'kind',
  "Don't conclude": "Don't conclude",
}

/**
 * Who did a row and what, in one line that names the field: "Jon" and "changed the text". A
 * publish under an owner's policy is the agent's: "Ravi's agent" and "published it". `first` is
 * the item's first version.
 */
export function rowWords(v: Version, first: boolean): { who: string; what: string } {
  if (v.policy && v.sentBy)
    return { who: `${firstName(sentFor(v.sentBy))}'s agent`, what: 'published it' }
  const who = firstName(v.who)
  if (v.sentBy) return { who, what: 'published a suggestion' }
  const what = (() => {
    switch (v.kind) {
      case 'published':
        return first ? 'published it' : 'published a suggestion'
      case 'wording':
      case 'link':
      case 'dates':
        return FIELD_WORDS[v.field] ? `changed ${FIELD_WORDS[v.field]}` : VERB[v.kind]
      case 'moved':
        return v.before ? `moved it to ${v.after}` : VERB.moved
      case 'retyped':
        return v.before ? `changed its kind to ${v.after}` : VERB.retyped
      case 'conflict':
        return v.field !== 'Disagrees with'
          ? 'settled a conflict'
          : v.summary.startsWith('Removed')
            ? 'removed the Conflict mark'
            : 'marked a conflict'
      default:
        return VERB[v.kind]
    }
  })()
  return { who, what }
}

/**
 * The second line of a row: only what its first line leaves out. Who suggested or sent it, an
 * owner's permission to publish without review, that it was undone, a settled conflict's reason,
 * an archive's reason or the new owners. Empty for a check, a plain edit or a plain publish.
 */
export function rowNote(v: Version): string {
  const said = (s: string) => (s.endsWith('.') ? s : `${s}.`)
  const lines = [
    v.policy && v.sentBy && `With ${firstName(v.who)}'s permission to publish without review.`,
    !v.policy && v.sentBy && `Sent by ${v.sentBy}.`,
    !v.sentBy && v.from && `From a suggestion by ${v.from}.`,
    v.policy?.undone && 'Undone since.',
    v.kind === 'conflict' && v.field !== 'Disagrees with' && v.after && said(v.after),
    v.kind === 'archived' &&
      v.after &&
      !v.after.startsWith('Archived: agents stop getting it') &&
      said(v.after),
    v.kind === 'owners' && v.after && said(v.after),
  ]
  return lines.filter(Boolean).join(' ')
}

/** Where a version came from, as the window's header says it after who and when. */
export function originOf(v: Version): string {
  return [
    v.policy && v.sentBy && `With ${firstName(v.who)}'s permission to publish without review.`,
    !v.policy && v.sentBy && `Sent by ${v.sentBy}.`,
    !v.sentBy && v.from && `From a suggestion by ${v.from}.`,
    v.policy?.undone && 'Undone since.',
  ]
    .filter(Boolean)
    .join(' ')
}

/** What a version changed, as the window's list says it: "text", "first version". */
export const changedWords = (v: Version, first: boolean) =>
  first
    ? 'first version'
    : (FIELD_SHORT[v.field] ?? (v.field ? v.field.toLowerCase() : VERB[v.kind]))

/** A short plain verb for each kind, as a row says it: "Jon Abara edited wording". */
export const VERB: Record<VersionKind, string> = {
  wording: 'edited wording',
  link: 'changed the link',
  formatting: 'changed formatting',
  dates: 'changed the dates',
  published: 'published a suggestion',
  returned: 'returned a suggestion',
  checked: 'checked it: still true',
  synced: 'read a change from its tool',
  archived: 'archived it',
  moved: 'moved it',
  retyped: 'changed its kind',
  owners: 'changed its owners',
  conflict: 'changed a conflict',
  family: 'published it as a family',
  split: 'split it into its metrics',
  joined: 'made it one family',
}

/** The demo world's today, as the mock dates its data; the app reads the service's (`today()`). */
export const TODAY = DEMO_TODAY

/** "today", "yesterday", "4 days ago", "12 Oct", "3 Oct 2025". */
export function relativeDate(iso: string) {
  const days = Math.round((Date.parse(today()) - Date.parse(iso)) / 86400000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  return iso.slice(0, 4) === today().slice(0, 4) ? dayMonth(iso) : dayMonthYear(iso)
}

/** "October 2026": a version list's group header. */
export const monthOf = (iso: string) => monthYearLong(iso)

/** A change to many items, as the History log says it: "Archived “A”, “B” and 3 more". */
export function logLine(e: Pick<LogEntry, 'what' | 'summary' | 'items'>) {
  const names = e.items.map((i) => `“${i.title}”`)
  const titles =
    names.length > 2
      ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
      : names.join(' and ')
  const verb = {
    archived: 'Archived',
    deleted: 'Deleted',
    moved: 'Moved',
    kind: 'Changed the kind of',
    owners: 'Changed the owners of',
    checked: 'Checked',
    settled: 'Settled the conflict between',
    published: 'Published',
  }[e.what]
  const detail =
    e.what === 'moved'
      ? e.summary.replace(/^Moved /, '').replace(/\.$/, '')
      : e.what === 'kind' || e.what === 'owners'
        ? e.summary.replace(/\.$/, '')
        : ''
  return `${verb} ${titles}${detail ? `: ${detail.charAt(0).toLowerCase()}${detail.slice(1)}` : ''}`
}
