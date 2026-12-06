/*
  The Ready line of the review (design contract, section 5.3): what can honestly be said about a
  suggestion before it is published, from its difference (doc-diff.ts), its claims against the
  copied sentence (claim-check.ts) and any clash with live context. It never says more than was
  checked: a new number or date without a new source says "not compared with a source", and
  only then.

  It also decides two rules of publishing:
  - only a clash with no answer, or a version with no source, holds Publish (FR-225): a detail
    to compare, a draft or a withdrawn retirement may still be published, by an owner who knows it
    is right; a suggestion sent from a question link without a source waits until its owner adds
    or confirms one;
  - "Publish the N you've read" takes only plain changes (FR-226): never a draft, a claim, a
    clash, a retirement, an unchecked value or a new link.

  Pure: no clock, no input or output. The words are the web app's (glossary v2).
*/
import type { ClaimRow } from './claim-check.ts'
import { claimsToCheck } from './claim-check.ts'
import { longDayWords } from './dates.ts'
import type { DocDiff } from './doc-diff.ts'
import { driverRelationWords, relationWords, type ClashRelation } from './clash-relations.ts'

export {
  clashRelations,
  driverRelationWords,
  relationWords,
  type ClashRelation,
} from './clash-relations.ts'

export type ReadinessInput = {
  diff: DocDiff
  /** Drafted for a Nothing written yet card: nobody wrote it. */
  drafted: boolean
  /** Its claims against the copied sentence, when an agent or a draft brought one; else null. */
  claims: readonly ClaimRow[] | null
  /** A live item it clashes with, and the owner's answer once given. */
  clash: { itemId: string; relation: ClashRelation | null } | null
  /** A retirement its proposer took back in the comments. */
  withdrawn: boolean
  /** Made by a read of a document, never by a person. */
  synced: boolean
  /**
   * Sent from a question link without a source: its owner adds one, or confirms the link its
   * sender gave without a sentence from it.
   */
  needsSource?: 'add' | 'confirm'
}

export const readinessStates = [
  'no_source',
  'confirm_source',
  'draft',
  'claims',
  'clash',
  'related',
  'withdrawn',
  'archive',
  'unsourced',
  'link',
  'layout',
  'order',
  'synced',
  'ready',
] as const
export type ReadinessState = (typeof readinessStates)[number]

export type Readiness = {
  state: ReadinessState
  /** It reads as Ready. */
  ok: boolean
  /** It may go out with "Publish the N you've read" (FR-226). */
  bulk: boolean
  /** Publish is open: only a clash with no answer, or no source, holds it (FR-225). */
  publishable: boolean
  /** Claims the copied sentence does not plainly say. */
  claimsToCheck: number
  /** New numbers and dates of an edit that came without a new source, in their words. */
  unsourced: string[]
  relation: ClashRelation | null
}

/** A changed or added address: someone should open the page before it goes out. */
const newLink = (diff: DocDiff) =>
  diff.blocks.some((b) => b.kind === 'link' && 'after' in b && b.after !== null)

/** An edit's new numbers and dates, when no new source came with them. */
function unsourcedValues(diff: DocDiff): string[] {
  if (diff.mode !== 'edit' || newLink(diff)) return []
  return diff.values
    .filter((v) => (v.what === 'number' || v.what === 'date') && v.after !== null)
    .map((v) => (/^\d{4}-\d{2}-\d{2}$/.test(v.after!) ? longDayWords(v.after!) : v.after!))
}

/**
 * What the Ready line is decided from, apart from the document it came from: the web's mock builds
 * these from a review it has no diff for, and `readiness` builds them from a diff. One rule chain
 * reads them both.
 */
export type ReadinessFacts = {
  drafted: boolean
  /** How many claims the copied sentence does not plainly say; 0 when none, or no sentence. */
  claimsToCheck: number
  clash: { relation: ClashRelation | null } | null
  mode: DocDiff['mode']
  withdrawn: boolean
  /** An edit's new numbers and dates that came without a new source, in their words. */
  unsourced: string[]
  newLink: boolean
  only: DocDiff['only']
  synced: boolean
  needsSource?: 'add' | 'confirm'
}

/** The facts of one suggestion, read from its difference and the rest of its input. */
export function readinessFacts(input: ReadinessInput): ReadinessFacts {
  const { diff } = input
  return {
    drafted: input.drafted,
    claimsToCheck: input.claims ? claimsToCheck(input.claims) : 0,
    clash: input.clash ? { relation: input.clash.relation } : null,
    mode: diff.mode,
    withdrawn: input.withdrawn,
    unsourced: unsourcedValues(diff),
    newLink: newLink(diff),
    only: diff.only,
    synced: input.synced,
    ...(input.needsSource ? { needsSource: input.needsSource } : {}),
  }
}

/** What can be said of a suggestion from its facts, and what publishing it may do. */
export function readinessFrom(facts: ReadinessFacts): Readiness {
  const relation = facts.clash?.relation ?? null
  const base = {
    claimsToCheck: facts.claimsToCheck,
    unsourced: [] as string[],
    relation,
    publishable: !facts.clash || relation !== null,
  }
  const out = (state: ReadinessState, ok: boolean, bulk = false): Readiness => ({
    ...base,
    state,
    ok,
    bulk,
  })
  if (facts.needsSource)
    return {
      ...out(facts.needsSource === 'add' ? 'no_source' : 'confirm_source', false),
      publishable: false,
    }
  if (facts.drafted) return out('draft', false)
  if (facts.claimsToCheck) return out('claims', false)
  if (facts.clash) return relation ? out('related', true) : out('clash', false)
  if (facts.mode === 'retire')
    return facts.withdrawn ? out('withdrawn', false) : out('archive', true)
  if (facts.unsourced.length) return { ...out('unsourced', false), unsourced: facts.unsourced }
  if (facts.newLink) return out('link', true)
  if (facts.only === 'formatting') return out('layout', true, true)
  if (facts.only === 'order') return out('order', true, true)
  if (facts.synced) return out('synced', true, true)
  return out('ready', true, true)
}

/** What can be said of a suggestion before it is published, and what publishing it may do. */
export const readiness = (input: ReadinessInput): Readiness => readinessFrom(readinessFacts(input))

/** Whether it needs care before publishing: a detail to compare, or a clash with live context. */
export const needsCare = (r: Pick<Readiness, 'claimsToCheck' | 'state' | 'relation'>) =>
  r.claimsToCheck > 0 || r.state === 'clash' || r.state === 'related'

const list = (xs: readonly string[]) =>
  xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`

/** The Ready line in words: its title and the sentence under it. */
export function readinessWords(
  r: Readiness,
  context: {
    withdrawnBy?: string
    diff?: Pick<DocDiff, 'counts'>
    /** How many live items it clashes with: each needs its own answer. */
    clashes?: number
    /** Who sent it, by name. */
    from?: string
    /** It is a driver, which no agent gets yet (FR-150). */
    driver?: boolean
  } = {},
): { title: string; text: string } {
  const n = r.claimsToCheck
  switch (r.state) {
    case 'no_source':
      return {
        title: 'Add a source first',
        text: `${context.from ?? 'Its sender'} sent what they know without a link to where it is written. Edit it to add one, or to say who or what says so, then publish.`,
      }
    case 'confirm_source':
      return {
        title: 'Confirm the source first',
        text: `${context.from ?? 'Its sender'} gave a link without a sentence from it. Edit it: open the link, copy the sentence that says this, then publish.`,
      }
    case 'draft':
      return {
        title: 'A draft to check',
        text: 'Nobody has checked it yet. Read each detail against the source, edit what is off, then publish.',
      }
    case 'claims':
      return {
        title: `Compare ${n === 1 ? '1 detail' : `${n} details`} with the source first`,
        text: `${n === 1 ? "One detail isn't" : `${n} details aren't`} plainly in the copied sentence. Return it with a note, or publish anyway if you know it's right.`,
      }
    case 'clash':
      // A driver clashes only with a published driver about the same two metrics (FR-225).
      if (context.driver)
        return {
          title: 'Compare it with the published driver',
          text:
            (context.clashes ?? 1) > 1
              ? `${context.clashes} published drivers say something about the same two metrics, where and when this one holds. Unless you choose, all of them hold.`
              : 'A published driver says something about the same two metrics, where and when this one holds. Unless you choose, both hold.',
        }
      return {
        title: "Compare it with what's published",
        text:
          (context.clashes ?? 1) > 1
            ? `It is about the same thing as ${context.clashes} published items. Unless you choose, they stay as they are.`
            : 'It is about the same thing as a published item. Unless you choose, that item stays as it is.',
      }
    case 'related':
      return {
        title: 'Ready',
        text: (context.driver ? driverRelationWords : relationWords)[r.relation!].hint,
      }
    case 'withdrawn':
      return {
        title: `Withdrawn by ${context.withdrawnBy ?? 'the person who suggested it'}`,
        text: 'In the comments they chose to suggest something else. Close the suggestion, or archive anyway if you disagree.',
      }
    case 'archive':
      return {
        title: 'Ready to archive',
        text: context.driver
          ? 'Nothing else depends on it. People stop seeing it under What moves it.'
          : 'Nothing else depends on it. Questions it answered get Not found.',
      }
    case 'unsourced':
      return {
        title: 'Ready, not compared with a source',
        text: `Nothing compares ${list(r.unsourced)} with a source. Compare it yourself, or return it with a note.`,
      }
    case 'link':
      return {
        title: 'Ready',
        text: context.diff?.counts.every((c) => c.kind === 'link')
          ? 'The words are the same. Open the new page to see that it says the same thing.'
          : 'The new values come with a new source page. Open it to compare them.',
      }
    case 'layout':
      return { title: 'Ready', text: 'The words are the same; only the layout changes.' }
    case 'order':
      return { title: 'Ready', text: 'The words are the same; only the order changes.' }
    case 'synced':
      return {
        title: 'Ready',
        text: 'It says what the quoted document says. Who owns it is yours to decide.',
      }
    case 'ready':
      return context.driver
        ? { title: 'Ready', text: "Agents don't get drivers yet. People read it on both metrics." }
        : { title: 'Ready', text: 'It reaches the questions it is meant for.' }
  }
}

/**
 * How long a change has to be on screen before it counts as read (FR-226): longer for more words,
 * from a second and a half for a date to eight seconds for a long rewording. Opening a suggestion
 * is not reading it.
 */
export const readTimeMs = (storedMarkdown: string) =>
  Math.min(8000, Math.max(1500, 1000 + 12 * storedMarkdown.length))
