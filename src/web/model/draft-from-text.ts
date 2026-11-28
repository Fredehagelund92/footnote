import {
  emptyIn,
  fieldList,
  sameField,
  sessionFields,
  takeField,
  type SessionField,
  type SessionForm,
} from './draft-session'

/*
  Draft from text in the editor's dock, where no AI model is connected (Route 3, slice A2): the
  person pastes a message or a link, or says what happened, and the fields of an empty draft fill
  in from it by rule, the same read as Draft from text in the More menu. It is the app's own read,
  not a model: it says so at the top, it never says "I", and it cannot talk the draft through. What
  it filled in is one Undo, from the form as it was; the marks and the strip last for the visit, and
  the draft's writer stays the person, since filling it in was their own action.
*/

/** The dock's name, its header toggle's and the strip's, where no model is connected. */
export const RULE_NAME = 'Draft from text'

/**
 * The dock's one line: what it does with no model and what it cannot. An admin is led to the guide
 * for connecting one; anyone else is told who can.
 */
export function ruleLine({ admin }: { admin: boolean }): {
  text: string
  link?: { to: 'model-guide'; label: string }
} {
  const text =
    "No AI model is connected, so this fills in fields from your words. It can't talk the draft through."
  return admin
    ? { text, link: { to: 'model-guide', label: 'How to connect a model' } }
    : { text: `${text} An admin can connect one in Settings.` }
}

/**
 * The form with the fields the rule read filled in, where the draft has nothing yet: a field that
 * holds something stays as it is. The kind is the rule's, and the domain comes with where it
 * applies, when the rule found one there (`known`).
 */
export function ruleFill<F extends SessionForm>(
  form: F,
  read: SessionForm,
  known: (domain: string) => boolean,
): { form: F; fields: SessionField[] } {
  let filled = form
  for (const field of sessionFields) {
    if (field === 'domain') continue
    if (
      field === 'kind'
        ? read.kind && read.kind !== form.kind
        : emptyIn(form, field) && !emptyIn(read, field)
    )
      filled = takeField(filled, read, field)
  }
  if (!sameField(form, filled, 'where') && read.domain && known(read.domain))
    filled = takeField(filled, read, 'domain')
  return { form: filled, fields: sessionFields.filter((f) => !sameField(form, filled, f)) }
}

/** Whether a draft has words of its own: then the rule, which fills a draft in whole, leaves it. */
export const hasWords = (form: Pick<SessionForm, 'title' | 'body'>) =>
  !!(form.title.trim() || form.body.trim())

/** One message in the dock, and what came of it. */
export type RuleTurn = {
  id: string
  said: string
  /**
   * `reading` while the rule reads it, `filled` once the fields are in, `kept` when the draft has
   * words and the rule left it, `failed` when it could not be read.
   */
  state: 'reading' | 'filled' | 'kept' | 'failed'
  /** The fields it filled in. */
  fields: SessionField[]
  /** Why it could not be read, in the service's own words; null when it got no answer. */
  problem: string | null
  /** The person took it back. */
  undone: boolean
}

/** What filling the draft in says under the message. */
export function filledLine(fields: readonly SessionField[]) {
  if (!fields.length) return 'Nothing in your message fills a field that is still empty.'
  return fields.length === 1
    ? `Filled in ${fieldList(fields)} from your message. Check it.`
    : `Filled in ${fields.length} fields from your message. Check each one.`
}

/** A message on a draft with words: the rule fills in an empty draft only. */
export const keptLine = ({ admin }: { admin: boolean }) =>
  `This fills in an empty draft only, and this one has words in it. ${
    admin
      ? 'Change a field yourself, or connect an AI model to talk the draft through.'
      : 'Change a field yourself.'
  }`

/** A message that could not be read: the service's reason, or that it gave no answer. */
export const failedLine = (problem: string | null) =>
  problem ?? "Couldn't read your message just now. Nothing changed. Try again."
