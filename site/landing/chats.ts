/*
  What the first screen plays (landing/components/Chats.astro): the same question asked of Claude
  twice, once with only the demo's invented figures and once with Footnote too, and under them the
  footnote: the note Footnote's reply named, as people see it in the app. Every word is from two real runs of Claude Code on 6 December 2026, kept in
  landing/runs: the person's question, the tools each run called, the first line and first note of
  Footnote's reply, and the two answers. An answer is shown cut, never reworded: each run of words
  below is the recorded answer's, and a cut between two runs shows as "...". test/landing.test.ts
  holds them to the recordings and the reply to the agent contract. Each chat is paced like its own
  run, counted from when Claude starts on the question, so the chat with Footnote finishes first.
*/

import { answers } from './demo.ts'
import withFootnote from './runs/norway-with-footnote.json'
import withoutFootnote from './runs/norway-without-footnote.json'

/** A piece of an answer: plain words, or the one sentence that matters, marked. */
export type Piece = string | { mark: string }
/** A paragraph: runs of words from the answer, with a cut between two runs. */
export type Paragraph = { soft?: boolean; runs: Piece[][] }

export const question = withFootnote.question

/** When the question is sent and when Claude starts on it, in ms from the start of the take. */
export const sent = 2800
export const thinking = sent + 400
/** The whole take, ending with a pause on the finished chats. */
export const length = 24_000

const reply = withFootnote.get_context
const [line, ...said] = reply.say.split('. ')

/** The tools a run called on the figures, by name in the order first called, and how often. */
function figures(run: { calls: { server: string; tool: string }[] }) {
  const calls = run.calls.filter((call) => call.server === 'larchwood-figures')
  return { tools: [...new Set(calls.map((call) => call.tool))], calls: calls.length }
}

export const without = {
  label: 'Without Footnote',
  figures: figures(withoutFootnote),
  /** The run's time, from the question sent to the answer done. */
  ms: withoutFootnote.duration_ms,
  answer: [
    {
      runs: [
        [
          "Orders in Norway didn't change in October 2026. The big drop came earlier, on 4 August, and ",
          { mark: "I can't tell you why from this data." },
        ],
      ],
    },
    {
      soft: true,
      runs: [
        [
          'Possible causes are a checkout or payment failure, a tracking or reporting change, or a market shutdown or switch.',
        ],
        ["I haven't verified any of these."],
      ],
    },
  ] satisfies Paragraph[],
}

export const withIt = {
  label: 'With Footnote',
  figures: figures(withFootnote),
  ms: withFootnote.duration_ms,
  footnote: {
    tool: withFootnote.calls.find((call) => call.server === 'footnote')!.tool,
    /** The answer line, shown as its badge, then the rest of the reply's first sentence. */
    line: line!,
    first: `${said[0]}.`,
    title: reply.first_item.title,
    role: reply.first_item.checked_role,
  },
  answer: [
    {
      runs: [
        ['Orders in Norway were almost flat in October 2026. They were €23,117'],
        [{ mark: 'A new customs rule stopped all online sales to Norway from 4 August 2026.' }],
        ["The context says fewer orders in Norway after 4 August don't mean fewer customers."],
      ],
    },
  ] satisfies Paragraph[],
}

/** The words of a run, as one string. */
export const words = (run: Piece[]) =>
  run.map((piece) => (typeof piece === 'string' ? piece : piece.mark)).join('')

/** How the figures' tools read on their row: "meta, load" and "6 calls". */
export const calls = (n: number) => `${n} ${n === 1 ? 'call' : 'calls'}`

const norway = answers.find((answer) => answer.key === 'norway')!.notes[0]!

/**
 * The footnote under the chats: the note Footnote's reply named first, as it is in the app, with
 * who wrote it and who checked it. The agent gets who checked as a role; the names are for people.
 */
export const footnote = {
  title: norway.title,
  quote: norway.quote!,
  who: norway.who,
}
