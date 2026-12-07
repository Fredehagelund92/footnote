/*
  What of a message to Ask is something to write down, for writing help's box when Ask offers
  Write context under its answer: the sentences that say how things are, in the person's own words
  ("Orders are currently not being processed due to a vendor issue."). A question is Ask's to
  answer and is never handed on, nor a request to write ("lets create context around that"), which
  Write context already is: only what such a request says should be written ("write down that the
  Oslo store closed") goes. It is read by rule, with no model, and leans to leaving words out: a
  sentence it can't tell says something, such as a few words to search by, stays out, and the box
  starts empty, as it does with nothing handed on.
*/

/** Words that open a sentence and are no part of it: "ok, so". */
const LEAD = String.raw`^(?:(?:hi|hey|ok|okay|so|and|but|also|then|now|right|well)\b[,!]?\s+)*`

/** A sentence that asks: by its first word, or a request to Ask ("show me", "explain"). */
const ASKS = new RegExp(
  `${LEAD}(?:what|whats|what's|which|who|who's|whom|whose|when|where|why|how|is|are|am|was|were|do(?!\\s+not\\b)|does|did|can|could|should|would|will|shall|has|have|had|isn't|aren't|wasn't|weren't|doesn't|didn't|tell|show|give|explain|compare|summari[sz]e|describe|define|find|check|list(?!\\s+prices?\\b))\\b`,
  'i',
)

/** Who asks for something to be written, before the verb: "lets", "can you", "I want to". */
const ASKER = String.raw`(?:(?:let's|lets|let\s+us|please|pls|can\s+(?:you|we|i)|could\s+(?:you|we|i)|would\s+you|will\s+you|i\s+(?:want|need|would\s+like)\s+to|i'd\s+like\s+to|we\s+(?:should|need\s+to|must|have\s+to)|help\s+me|go\s+ahead\s+and|time\s+to)\s+)*`

/** A request to write something down: "lets create context around that", "add a note". */
const ASKS_TO_WRITE = new RegExp(
  `${LEAD}${ASKER}(?:create|write|add|make|draft|start|record|log|document|note|capture|save|put|jot|turn)\\b(?!\\s*:)`,
  'i',
)

/** What a request to write says to write: "write down that <it>", "add a note: <it>". */
const TO_WRITE = /(?:\b(?:that|saying)\s+|:\s*)(.+)$/i

/** Verbs that say something happened or holds, beside the helping verbs `SAYS` reads too. */
const VERBS = [
  'starts started stops stopped ends ended pauses paused launches launched closes closed opens',
  'opened changes changed drops dropped rises increases increased decreases decreased doubled',
  'halved delayed shipped processed fails failed moved raised lowered applies applied counts',
  'counted means meant includes included excludes excluded covers covered happens happened',
  'affects affected caused switched replaced removed blocked returned refunded missed spiked',
  'dipped resumed restarted migrated released expired renewed cancelled canceled ran went fell',
  'rose grew broke came began froze cut hit sold lost shut',
].join(' ')

/**
 * Whether a sentence says how things are: it has a verb that says so, or it is a sentence ended
 * with a full stop. A few words to search by ("orders in poland last week") have neither.
 */
const SAYS = new RegExp(
  `\\b(?:is|are|was|were|am|be|been|being|has|have|had|will|would|should|can|could|must|might|does|did|isn't|aren't|wasn't|weren't|hasn't|haven't|hadn't|won't|wouldn't|can't|cannot|couldn't|shouldn't|don't|doesn't|didn't|${VERBS.replaceAll(' ', '|')})\\b`,
  'i',
)

/**
 * A message's sentences, each trimmed: split after . ! or ? and at line breaks, never after a
 * short form such as "e.g." or "Dec.".
 */
const sentencesOf = (message: string) =>
  message
    .split(
      /(?<=[.!?])(?<!\b(?:e\.g|i\.e|etc|vs|approx|incl|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|mr|mrs|ms|dr|st)\.)\s+|\n+/i,
    )
    .map((s) => s.trim())
    .filter(Boolean)

const says = (sentence: string) =>
  SAYS.test(sentence) || (/[.!]$/.test(sentence) && sentence.split(/\s+/).length >= 3)

/**
 * What of one sentence is something to write down, or nothing. A request to write, even one put as
 * a question ("can you write down that …?"), gives what it says to write.
 */
function toWrite(sentence: string): string {
  if (ASKS_TO_WRITE.test(sentence)) {
    const said = TO_WRITE.exec(sentence)?.[1]?.replace(/\?+$/, '').trim() ?? ''
    return said && says(said) ? said : ''
  }
  if (/\?["'”’)]*$/.test(sentence) || ASKS.test(sentence)) return ''
  return says(sentence) ? sentence : ''
}

/**
 * What of the person's message to Ask is something to write down, in their own words, or an empty
 * string when it is a question or nothing of it says how things are.
 */
export const wordsToWrite = (message: string): string =>
  sentencesOf(message).map(toWrite).filter(Boolean).join(' ')
