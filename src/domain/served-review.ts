import { dayWords } from './calendar.ts'
import { concepts } from './words.ts'

/*
  Reviewed before served: how a fact an agent receives was reviewed (FR-326, amended 18 Oct
  2026). Every delivered item says it was accepted, on which day, by which role in which domain,
  and in which edition. What an agent receives names the role ("the owner of Sales"),
  never the person; inside Footnote, behind sign-in, the review stamp may name the person too
  (design contract 7.2, `ReviewStamp`).
*/

/** The capacity an acceptance was decided in. */
export type AcceptedAs = 'owner' | 'administrator'

/** How a served item version was accepted: the decision's day, capacity and domain, and the edition that first served it. */
export type ServedReview = {
  /** The UTC day of the accept decision. */
  acceptedOn: string
  acceptedAs: AcceptedAs
  /** The domain the decision was made in. */
  areaId: string
  /** The first edition that served this version. */
  edition: string
  /**
   * Published under an owner's permission to publish without review (FR-421): nobody read it before
   * agents got it, so it is never called checked.
   */
  withoutReview: boolean
}

/** The id a proposal's own item has in its preview: the item it changes, or the new one it makes. */
export const previewItemId = (proposal: { id: string; itemId?: string | null }) =>
  proposal.itemId ?? `itm_${proposal.id.replaceAll('-', '').slice(-16)}`

/** The id a new item's draft is answered under in the editor's Try it: it has none until published. */
export const TRY_ITEM_ID = 'itm_draft'

/** Who looks after a domain's items, as a role: "the owner of Sales". */
export const ownerRole = (domain: string) => `the ${concepts.owner.name} of ${domain}`

/** The role that accepted a version, as agents read it: the owner of the domain, or an admin. */
export const acceptedByRole = (as: AcceptedAs, domain: string) =>
  as === 'administrator' ? `an admin` : ownerRole(domain)

/** A review in one sentence: "Published 12 Jun 2026 by the owner of Sales, in edition 2026-06-12.1." */
export const acceptedWords = (on: string, by: string, edition: string) =>
  `Published ${dayWords(on)} by ${by}, in edition ${edition}.`

/** A check in one sentence, as the agent contract's reply gives it: "Checked 12 Jun 2026 by the owner of Sales." */
export const checkedWords = (on: string, by: string) => `Checked ${dayWords(on)} by ${by}.`

/**
 * A publish nobody read first, in one sentence: "Published 12 Jun 2026 without review, with the
 * permission of the owner of Sales."
 */
export const withoutReviewWords = (on: string, by: string) =>
  `Published ${dayWords(on)} without review, with the permission of ${by}.`

/** A served review in one sentence, naming the role that accepted it. */
export const reviewedWords = (review: ServedReview, domain: string) =>
  acceptedWords(review.acceptedOn, acceptedByRole(review.acceptedAs, domain), review.edition)
