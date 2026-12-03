/*
  Whether a live item is about the same thing as a suggestion (FR-225, decided 3 December 2026).
  Agents get both in one answer, but that alone says only that they apply to the same metric and
  place: a new item about card payments in Spain and a published one about the returns rules in
  Spain are both answered for Orders in Spain, and have nothing to say to each other. They are
  about the same thing when, past the names of that topic, what each is about (its title and its
  first paragraph) shares words of its own: at least SAME_FROM content words, by their stems. One rule, read by the service's clash check, so the
  Inbox row, its pane, the review and the publish check name the same items.

  Deterministic and never a model: claim-check's stems and stop words, less the topic's own words
  and the counts and spans every item may say. A month counts: two items about Spain in March are
  about the same month.
*/
import { stem, stopWords } from './claim-check.ts'

/** Two items are about the same thing once they share this many words past their topic. */
export const SAME_FROM = 2

/** Words any item may say about how long or how many: never a sign of the same subject. */
const everyday = new Set(
  (
    'day days week weeks month months year years today yesterday ' +
    'one two three four five six seven eight nine ten first last new old still now'
  ).split(' '),
)

const words = (text: string) => text.toLocaleLowerCase('en-GB').match(/\p{L}[\p{L}'’]*/gu) ?? []

/** The stems a text says something with: no stop word, span or count, nothing of the topic. */
function points(text: string, topic: ReadonlySet<string>): Set<string> {
  const out = new Set<string>()
  for (const word of words(text)) {
    if (stopWords.has(word) || everyday.has(word) || word.length < 3) continue
    const s = stem(word)
    if (!topic.has(s)) out.add(s)
  }
  return out
}

/**
 * The words two items share past their topic, as stems, in the order the suggestion says them.
 * `topic` is what they are both answered for, in words ("Orders in Spain on 14 October 2026").
 */
export function sharedPoints(mine: string, theirs: string, topic: string): string[] {
  const own = new Set(words(topic).map(stem))
  const other = points(theirs, own)
  return [...points(mine, own)].filter((s) => other.has(s))
}

/** Whether a live item says something about the same thing as the suggestion, past their topic. */
export const aboutTheSameThing = (mine: string, theirs: string, topic: string) =>
  sharedPoints(mine, theirs, topic).length >= SAME_FROM
