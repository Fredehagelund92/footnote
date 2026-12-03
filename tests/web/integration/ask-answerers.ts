import { chatTurnOf, type Answer, type AskInput } from '@/model/ask'
import { asksAgain } from '@domain/ask-again'
import { fitChat } from '@domain/ask-chat'
import { personInstead, personSaid, refusalOffers } from '@domain/say'
import { JUDGE_MARK } from '../ask-eval/run.ts'
import type { Answerer, CaseRun, Reader, Reply } from '../ask-eval/types.ts'
import type { Verdicts } from '../ask-eval/judge.ts'
import type { MadeRead } from '../../../src/server/modules/answer/index.ts'

/*
  The answerers the evaluation harness can run: Ask's loop, one model on the read tools, where the
  service runs it, and a recorded run given again. Each asks the service the way the Ask page
  does: each message with the chat's answered turns before it, within the caps, and "try again" as
  the last question asked again (src/web/pages/ask.tsx).
*/

/** The words a turn asked: the ones it repeated, when it was asked again in words. */
const askedWords = ({ again, question, parts, scope }: Answer) =>
  again ?? { question, parts, scope }

/**
 * What Ask's loop read for a reply, as text: each read, the chat's earlier reads made again
 * included, as the tool, what it was asked and what it returned. A number in the reply must be in
 * it, as in any tool result. The ids are left out: an id is no evidence of a number. An Inbox
 * read adds how many groups it returned: the page counts them for its headline ("17 cards wait on
 * you in your Inbox, in 6 groups"), and no tool result holds that count.
 */
export function evidenceOfReads(reads: readonly MadeRead[]): string[] {
  const withoutIds = (key: string, value: unknown) =>
    key === 'ids' || (key === 'id' && typeof value === 'string' && value.startsWith('itm_'))
      ? undefined
      : value
  const groupsOf = (r: MadeRead) =>
    r.tool === 'inbox' &&
    typeof r.result === 'object' &&
    r.result !== null &&
    'groups' in r.result &&
    Array.isArray(r.result.groups)
      ? [`${r.result.groups.length} groups`]
      : []
  return reads.map((r) =>
    [
      `${r.tool} ${JSON.stringify(r.input, withoutIds)}: ${JSON.stringify(r.result, withoutIds)}`,
      // The page reports its own group count, and that count moves with the real clock.
      ...groupsOf(r),
    ].join('\n'),
  )
}

/**
 * A turn Ask declined, as the person reads it (FR-719.6): code's fixed sentence, what Ask answers
 * instead and the questions to press. The model only chose to decline: no word of it is the
 * model's, so the judge does not read it.
 */
const DECLINED = [`${personSaid} ${personInstead}`, ...refusalOffers.map((o) => `- ${o}`)].join(
  '\n',
)

/** Whether a model wrote any of a reply's words: not when the turn stopped or was declined. */
const modelWrote = (text: string, stopped: boolean) => !stopped && text !== DECLINED

/** An answer of Ask's loop as the person reads it: the words, the choices, the definitions, the footer. */
export function replyOfLoop(a: Answer, read: string[]): Reply {
  const lines = [
    a.text,
    ...(a.choices ?? []).map((c) => `- ${c}`),
    ...(a.definitions ?? []).flatMap((d) => [d.name, d.words ?? '']),
    a.footer?.denominator,
    a.footer?.notSeen,
    a.footer?.stale,
  ].filter((l): l is string => !!l)
  return {
    text: lines.join('\n'),
    state: a.state,
    sources: a.sources,
    // What code wrote from the reads, and what the reads returned.
    evidence: [
      ...(a.read ?? []),
      ...[a.footer?.denominator, a.footer?.notSeen, a.footer?.stale].filter(
        (l): l is string => !!l,
      ),
      ...read,
      ...(a.stopped ? [a.text] : []),
    ],
    // A fixed sentence of a turn that stopped or declined is code's; any other is the model's.
    modelWords: modelWrote(lines.join('\n'), !!a.stopped),
  }
}

/** A chat as the Ask page has it, through the person's own binding, each reply read by `replyOf`. */
function pageChat(reader: Reader, replyOf: (a: Answer) => Reply) {
  const answered: Answer[] = []
  const chatOf = (turns: readonly Answer[]) =>
    fitChat(
      turns.flatMap((a) => {
        const turn = chatTurnOf(a)
        return turn ? [turn] : []
      }),
    )
  return {
    async send(message: string) {
      const last = answered.length - 1
      let input: AskInput
      if (asksAgain(message) && last >= 0) {
        const before = answered[last]!
        const chat = chatOf(answered.slice(0, last))
        input = {
          ...askedWords(before),
          ...(chat.length ? { turns: chat } : {}),
        }
      } else {
        const chat = chatOf(answered)
        input = { question: message, ...(chat.length ? { turns: chat } : {}) }
      }
      const a = await reader.api.ask(input)
      answered.push(a)
      return replyOf(a)
    },
  }
}

/**
 * Ask's loop, where the service runs it: one model on the read tools, through the person's own
 * binding. `read` gives what the loop's last turn read, which the service's trace hears.
 */
export const loopAnswerer = (read: () => string[], beforeSend: () => void): Answerer => ({
  name: "Ask's loop",
  open: (reader) => {
    const chat = pageChat(reader, (a) => replyOfLoop(a, read()))
    return {
      send: (message: string) => {
        beforeSend()
        return chat.send(message)
      },
    }
  },
})

/** What the judge reads of a reply: the messages so far, the replies before it, and its words. */
type Judged = { said: readonly string[]; earlier: readonly string[]; reply: string }
const keyOf = (j: Judged) => [...j.said, '', ...j.earlier, '', j.reply].join('\n')

/**
 * The replies of a recorded run, given again: what lets a run be graded afresh, with changed
 * graders, at no model's cost. A chat gets the replies the run's chat of the same reader and the
 * same messages got, in the order the run asked them, and the judge's findings come back with them.
 */
export function replayed(
  name: string,
  runs: readonly CaseRun[],
  askerOf: (id: string) => string,
): {
  answerer: Answerer
  judged: (input: Judged) => Verdicts
} {
  const queues = new Map<string, Reply[]>()
  // Each reply's verdicts in the order they were found, by all the judge read: the same words can
  // answer another case or try, where the judge may have found otherwise.
  const verdicts = new Map<string, Verdicts[]>()
  for (const run of runs) {
    const said: string[] = []
    const earlier: string[] = []
    for (const t of run.turns) {
      said.push(t.ask)
      const key = [askerOf(run.id), ...said].join('\n')
      // A run recorded before a declined turn was known as code's still says a model wrote it.
      const reply = {
        ...t.reply,
        modelWords: t.reply.modelWords && modelWrote(t.reply.text, false),
      }
      queues.set(key, [...(queues.get(key) ?? []), reply])
      const found = (rule: keyof Verdicts) =>
        (t.grade.breaches[rule] ?? [])
          .filter((b) => b.startsWith(JUDGE_MARK))
          .map((b) => b.slice(JUDGE_MARK.length, -1))
      const judgedKey = keyOf({ said, earlier, reply: t.reply.text })
      verdicts.set(judgedKey, [
        ...(verdicts.get(judgedKey) ?? []),
        { advice: found('advice'), verdict: found('verdict'), unsupported: found('unsupported') },
      ])
      earlier.push(t.reply.text)
    }
  }
  return {
    answerer: {
      name,
      open: (reader) => {
        const said: string[] = []
        return {
          send: (message) => {
            said.push(message)
            const key = [reader.name, ...said].join('\n')
            const reply = queues.get(key)?.shift()
            return reply
              ? Promise.resolve(reply)
              : Promise.reject(new Error('Not in the recorded run.'))
          },
        }
      },
    },
    judged: (input) =>
      verdicts.get(keyOf(input))?.shift() ?? { advice: [], verdict: [], unsupported: [] },
  }
}
