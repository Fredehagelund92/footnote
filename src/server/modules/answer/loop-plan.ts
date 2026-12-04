import type { LanguageModelV4CallOptions, LanguageModelV4Prompt } from '@ai-sdk/provider'
import { streamText, tool } from 'ai'
import * as z from 'zod'
import {
  askKinds,
  kindWords,
  scriptedPlan,
  type Plan,
  type PlanChat,
} from '../../../domain/ask-catalogue.ts'
import { productName } from '../../brand.ts'
import type { ModelChoice } from '../models/index.ts'

/*
  Ask's planner (src/domain/ask-catalogue.ts): one short call of the assistant's model, before
  the loop, that proposes the kind of the latest message and the slots it names, as a forced call
  of one tool whose input is typed. It reads the message, the chat's last question and the start
  of what Ask said to it, and the workspace's domains; it reads nothing else and writes no words.
  Code then confirms the proposal from the message's own words, or the loop answers as before. A
  call that fails proposes nothing. Its words go to the model's provider for the turn, as the
  loop's do, and to no table and no log (FR-719.4).
*/

/** The planner's one tool. */
export const PLAN_TOOL = 'plan'
/** Enough for the tool's input. */
const PLAN_MAX_TOKENS = 200
/** As much of the last answer as the planner reads: its start says what it was. */
const SAID = 600

export const planInput = z.object({
  kind: z.enum(askKinds).describe('The one kind of question the latest message is.'),
  domain: z
    .string()
    .min(1)
    .max(80)
    .optional()
    .describe(
      'A domain of the workspace the message names, or narrows the last answer to, by its name as listed.',
    ),
  mine: z
    .boolean()
    .optional()
    .describe('True when it asks about the domains the person owns or looks after.'),
  about: z
    .array(z.string().min(1).max(80))
    .max(4)
    .optional()
    .describe(
      'The metrics and values of dimensions the message asks about, each by its name as the message writes it.',
    ),
})

/** The planner's instructions: the same for everyone, so they cache. */
export const planSystem = `You sort one message sent to Ask, the companion of ${productName}. ${productName} holds what a company has written about its metrics: context items with owners, check dates and states, the metrics' definitions and owners, and counts of its own records, among them what AI agents asked about. It keeps no business figures.

Call ${PLAN_TOOL} once, with the one kind that fits the latest message best, read with the chat before it, and the slots the message names:
${askKinds.map((k) => `- ${k}: ${kindWords[k]}.`).join('\n')}`

/** Words on one line: the planner's prompt keeps one thing a line. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

const DOMAINS = "The workspace's domains: "
const BEFORE = "The chat's last question: "
const SAID_LINE = "Ask's answer to it: "
const LATEST = 'The latest message: '

/** What the planner reads: the workspace's domains, the chat's last turn, the latest message. */
export function planPrompt(question: string, chat: PlanChat & { said?: string }): string {
  return [
    `${DOMAINS}${chat.domains.map(oneLine).join('; ') || 'none'}`,
    ...(chat.before ? [`${BEFORE}${oneLine(chat.before)}`] : []),
    ...(chat.said ? [`${SAID_LINE}${oneLine(chat.said).slice(0, SAID)}`] : []),
    `${LATEST}${oneLine(question)}`,
  ].join('\n')
}

/**
 * The plan of the latest message, as one call of the model proposes it; null when the call
 * fails, is stopped or proposes nothing that fits the tool.
 */
export async function planOf(
  choice: ModelChoice,
  question: string,
  chat: PlanChat & { said?: string },
  signal?: AbortSignal,
): Promise<Plan | null> {
  try {
    const result = streamText({
      model: choice.model,
      providerOptions: choice.options,
      instructions: planSystem,
      messages: [{ role: 'user', content: planPrompt(question, chat) }],
      tools: {
        [PLAN_TOOL]: tool({
          description: 'The kind of the latest message, and the slots it names.',
          inputSchema: planInput,
        }),
      },
      toolChoice: { type: 'tool', toolName: PLAN_TOOL },
      maxOutputTokens: PLAN_MAX_TOKENS,
      // The model call meter retries what is worth retrying.
      maxRetries: 0,
      ...(signal ? { abortSignal: signal } : {}),
      // An error arrives in the stream below; the default would print it, words and all.
      onError: () => undefined,
    })
    for await (const part of result.fullStream) if (part.type === 'error') throw part.error
    const call = (await result.toolCalls).find((c) => c.toolName === PLAN_TOOL)
    const parsed = planInput.safeParse(call?.input)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Whether a model call is the planner's: its one tool, forced. */
export const isPlanCall = (options: Pick<LanguageModelV4CallOptions, 'toolChoice'>) =>
  options.toolChoice?.type === 'tool' && options.toolChoice.toolName === PLAN_TOOL

/**
 * The scripted planner's plan of a planner call (src/domain/ask-catalogue.ts, `scriptedPlan`):
 * the message, the last question and the domains read back from the prompt `planPrompt` wrote.
 */
export function scriptedPlanOf(prompt: LanguageModelV4Prompt): Plan {
  const asked = prompt.findLast((m) => m.role === 'user')
  const text =
    asked?.role === 'user'
      ? asked.content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n')
      : ''
  const line = (start: string) =>
    text
      .split('\n')
      .find((l) => l.startsWith(start))
      ?.slice(start.length)
  const domains = line(DOMAINS)
  const before = line(BEFORE)
  return scriptedPlan(line(LATEST) ?? '', {
    ...(before ? { before } : {}),
    domains: !domains || domains === 'none' ? [] : domains.split('; '),
    owns: [],
  })
}
