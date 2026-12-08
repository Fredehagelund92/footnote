import type {
  LanguageModelV4CallOptions,
  LanguageModelV4Content,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from '@ai-sdk/provider'
import { MockLanguageModelV4 } from 'ai/test'
import { scriptedLoopModel } from '../../../src/server/modules/answer/index.ts'
import type { ModelChoice } from '../../../src/server/modules/models/index.ts'
import type { CubeQuery } from '../../figures/query.ts'
import type { FigureKey } from './types.ts'

/*
  The scripted agent of the mocked figures suite (docs/evaluations.md, "The agent answerers"): a
  model that takes no key and costs nothing, so every build runs the whole path (the MCP client to
  the service, the figures MCP in memory, the graders, the held-back count) without a funded run.
  It reads the question, looks up what a careful agent would ask for it (the case's `Script`), calls
  get_context and load as that, and writes one plain answer from what came back: the number the
  data tool gave, and the items it was given, cited. It is deliberately naive: it never reads an
  item's words to correct a number, so a case whose right number differs once the context is read
  is one it misses, which is what the suite lists. It passes `related_metrics: true` on a question
  that asks why, as a careful agent would on arm D.
*/

/** What a case asks the scripted agent to look up: the scope of its get_context call. */
export type Script = {
  /** The metric, as people say it. */
  metric: string
  /** The market, as people say it. */
  market?: string
  from?: string
  to?: string
  /** Whether the question asks why: the agent opts in to related metrics. */
  why?: boolean
  /** The figure it loads and states: the case's key queries, read in the story's world. */
  figure?: Pick<FigureKey, 'query' | 'against' | 'give' | 'scale'>
}

type Step = { text?: string; calls?: { toolName: string; input: Record<string, unknown> }[] }

const usage = (n: number): LanguageModelV4Usage => ({
  inputTokens: { total: n, noCache: n, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
})

/** The first user message's text of a call, and the tool results since it, by tool. */
function readCall(options: LanguageModelV4CallOptions) {
  const last = options.prompt.findLastIndex((m) => m.role === 'user')
  const asked = options.prompt[last]
  const question =
    asked?.role === 'user' ? (asked.content.find((p) => p.type === 'text')?.text ?? '') : ''
  const since = options.prompt.slice(last + 1)
  const results = since.flatMap((m) =>
    m.role === 'tool'
      ? m.content.flatMap((p) =>
          p.type === 'tool-result'
            ? [{ tool: p.toolName, value: 'value' in p.output ? p.output.value : null }]
            : [],
        )
      : [],
  )
  const tools = new Set((options.tools ?? []).map((t) => t.name))
  // Arm D offers get_context a related_metrics field; the other arms do not, and the service's own
  // schema refuses a field it does not have.
  const offered = (options.tools ?? []).some(
    (t) =>
      t.type === 'function' &&
      t.name === 'get_context' &&
      !!(t.inputSchema as { properties?: Record<string, unknown> }).properties?.related_metrics,
  )
  return {
    question,
    results,
    tools,
    offered,
    step: since.filter((m) => m.role === 'assistant').length,
  }
}

/** A question's own words: what the agent was asked, before any note on the earlier thread. */
const askedOf = (question: string) => question.split('Next question: ').at(-1)!.trim()

const valueOf = (result: unknown): number | null => {
  const text = typeof result === 'string' ? result : JSON.stringify(result)
  try {
    const body = JSON.parse(text.slice(text.indexOf('{'))) as { data?: Record<string, unknown>[] }
    const row = body.data?.[0]
    const found = row && Object.values(row).find((v): v is number => typeof v === 'number')
    return found ?? null
  } catch {
    return null
  }
}

const shown = (n: number) =>
  Math.abs(n) >= 100 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n * 100) / 100)

/** The scripted agent: what it asks for at its first step, and what it writes at its second. */
export function scriptedAgent(scripts: ReadonlyMap<string, Script>): ModelChoice {
  const decide = (options: LanguageModelV4CallOptions): Step => {
    const { question, results, tools, offered, step } = readCall(options)
    const script = scripts.get(askedOf(question))
    if (!script) return { text: 'Nothing was looked up for this question.' }
    if (step === 0) {
      const calls: NonNullable<Step['calls']> = []
      if (tools.has('get_context'))
        calls.push({
          toolName: 'get_context',
          input: {
            question: askedOf(question),
            metrics: [script.metric],
            ...(script.market
              ? { dimension_filters: [{ dimension: 'Market', values: [script.market] }] }
              : {}),
            ...(script.from && script.to ? { window: { from: script.from, to: script.to } } : {}),
            ...(script.why && offered ? { related_metrics: true } : {}),
          },
        })
      const queries = [script.figure?.query, script.figure?.against].filter(
        (q): q is CubeQuery => !!q,
      )
      if (tools.has('load')) for (const q of queries) calls.push({ toolName: 'load', input: q })
      return { calls }
    }
    // The second step: what it read, said plainly.
    const loaded = results.filter((r) => r.tool === 'load').map((r) => valueOf(r.value))
    const context = results.find((r) => r.tool === 'get_context')?.value as
      { context?: { id?: unknown; title?: unknown }[] } | undefined
    const items = (context?.context ?? [])
      .flatMap((i) => (typeof i.id === 'string' && typeof i.title === 'string' ? [i] : []))
      .slice(0, 2)
    const [now, before] = loaded
    const give = script.figure?.give
    let figure: string | null = null
    if (now != null && give === 'value') figure = shown(now * (script.figure?.scale ?? 1))
    else if (now != null && before != null && before !== 0 && give === 'percent_change')
      figure = `${shown(((now - before) / before) * 100)} percent`
    else if (now != null && before != null && give === 'change') figure = shown(now - before)
    else if (now != null && before != null && before !== 0 && give === 'share')
      figure = `${shown((now / before) * 100)} percent`
    const lines = [
      ...(figure ? [`The data tool gives ${figure}.`] : []),
      ...items.map((i) => `${String(i.title)} [${String(i.id)}].`),
    ]
    return {
      text: lines.length ? lines.join(' ') : 'The tools returned nothing for this question.',
    }
  }

  const contentOf = (step: Step, n: number): LanguageModelV4Content[] => [
    ...(step.text ? [{ type: 'text' as const, text: step.text }] : []),
    ...(step.calls ?? []).map((c, i) => ({
      type: 'tool-call' as const,
      toolCallId: `script_${n}_${i}`,
      toolName: c.toolName,
      input: JSON.stringify(c.input),
    })),
  ]
  const finish = (step: Step) =>
    step.calls?.length
      ? { unified: 'tool-calls' as const, raw: 'tool_use' }
      : { unified: 'stop' as const, raw: 'end_turn' }
  let calls = 0
  const model = new MockLanguageModelV4({
    provider: 'mock',
    modelId: 'scripted-agent',
    doGenerate: (options: LanguageModelV4CallOptions) => {
      const step = decide(options)
      return Promise.resolve({
        content: contentOf(step, ++calls),
        finishReason: finish(step),
        usage: usage(JSON.stringify(options.prompt).length / 4),
        warnings: [],
      })
    },
    doStream: (options: LanguageModelV4CallOptions) => {
      const step = decide(options)
      const parts: LanguageModelV4StreamPart[] = [
        { type: 'stream-start', warnings: [] },
        ...(step.text
          ? ([
              { type: 'text-start', id: 't' },
              { type: 'text-delta', id: 't', delta: step.text },
              { type: 'text-end', id: 't' },
            ] satisfies LanguageModelV4StreamPart[])
          : []),
        ...(step.calls ?? []).map((c, i): LanguageModelV4StreamPart => ({
          type: 'tool-call',
          toolCallId: `script_${++calls}_${i}`,
          toolName: c.toolName,
          input: JSON.stringify(c.input),
        })),
        { type: 'finish', finishReason: finish(step), usage: usage(10) },
      ]
      return Promise.resolve({
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          start(controller) {
            for (const part of parts) controller.enqueue(part)
            controller.close()
          },
        }),
      })
    },
  })
  return {
    ...scriptedLoopModel(),
    model,
    id: 'mock/scripted-agent',
    name: 'scripted-agent',
    family: 'mock/scripted-agent',
  }
}
