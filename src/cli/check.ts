/**
 * `footnote check`: Footnote is ready only once a real question is answered, as the README's Try
 * it asks it. Through the address given, it signs in as Ravi Kapoor, asks "How did orders in Norway
 * change in October 2026?" and needs Checked with the customs rule first; then the agents' doorway
 * (/mcp) must ask an agent to sign in, naming the address agents are given. Ask answers with the
 * install's models: the scripted reader, or with real models the provider's, so a key the provider
 * refuses fails the check. It stores no question (FR-602); its one write is the setup's "Ask was
 * used" mark. Nothing printed carries a token, a cookie or a secret.
 */
import { ORPCError } from '@orpc/client'
import { signInMethodSchema } from '../contract/auth.ts'
import { answerLine, type AnswerState } from '../domain/answer-state.ts'
import { createClient } from './client.ts'

/** The README's question, and who asks it: the demo's admin. */
export const readmeQuestion = 'How did orders in Norway change in October 2026?'
export const demoPerson = { email: 'per_ravi@example.test', name: 'Ravi Kapoor' } as const

/** The demo's item the README's question must cite first (db/seed/story.ts, norwayStop). */
const customsRule = 'Online sales to Norway stopped on 4 August 2026'

/** How long one step may wait for an answer: a source start's first question took 37 s. */
const STEP_TIMEOUT_MS = 90_000

export type CheckTarget = {
  /** Where /api/v1 answers from here: the web app, or the service. */
  url: string
  /** The address people open, which the service takes changes from. */
  origin: string
  /** The agents' doorway, as reached from here. */
  mcp: string
  /** The doorway as agents are given it: its sign-in answer must name this address. */
  agents: string
  /** Off the demo, check the rest and ask no question, in place of failing. */
  ifDemo: boolean
  fetch: typeof globalThis.fetch
  timeoutMs?: number
}

export type CheckStep = {
  step: 'service' | 'sign-in' | 'question' | 'agents'
  ok: boolean
  ms: number
  said: string
}

export type CheckResult = {
  /** A real question answered Checked, and the doorway answered. */
  ready: boolean
  /** Off the demo with ifDemo: everything but the question answered, and none was asked. */
  up: boolean
  open: string
  steps: CheckStep[]
}

class StepFailed extends Error {}

export async function check(target: CheckTarget): Promise<CheckResult> {
  const timeout = target.timeoutMs ?? STEP_TIMEOUT_MS
  // The service never redirects. A login in front of it does, and its page is not an answer.
  const send: typeof globalThis.fetch = async (input, init) => {
    const response = await target.fetch(input, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeout),
    })
    if (response.status < 300 || response.status >= 400) return response
    await response.body?.cancel()
    const from = new URL(response.url || (input instanceof Request ? input.url : String(input)))
    const location = response.headers.get('location')
    const to = location && URL.canParse(location, from) ? new URL(location, from) : null
    throw new StepFailed(
      `${from.origin} sends the check on to ${to?.origin ?? 'another page'}` +
        (to?.hostname === 'vercel.com'
          ? ': Vercel Authentication. Set VERCEL_AUTOMATION_BYPASS_SECRET to its bypass secret'
          : ', not to the service'),
    )
  }
  const connection = createClient({ url: target.url, origin: target.origin, fetch: send })
  const steps: CheckStep[] = []
  const result = (ready: boolean, up: boolean): CheckResult => ({
    ready,
    up,
    open: target.origin,
    steps,
  })
  async function step(name: CheckStep['step'], run: () => Promise<string>) {
    const started = performance.now()
    try {
      const said = await run()
      steps.push({ step: name, ok: true, ms: performance.now() - started, said })
      return true
    } catch (error) {
      steps.push({
        step: name,
        ok: false,
        ms: performance.now() - started,
        said: failure(error, name, target, timeout),
      })
      return false
    }
  }

  let demo = false
  if (
    !(await step('service', async () => {
      const answer = signInMethodSchema.safeParse(await connection.client.auth.methods())
      if (!answer.success)
        throw new StepFailed(`${target.url} answers, but not as the service does at /api/v1`)
      const methods = answer.data
      demo = methods.demo && methods.method !== 'oidc'
      if (demo) return `${target.url} answers: the demo, with its people picker`
      const why =
        methods.method === 'oidc'
          ? "people sign in with the company's provider"
          : 'this install is not the demo'
      if (target.ifDemo) return `${target.url} answers: ${why}, so no question is asked`
      throw new StepFailed(
        `${target.url} answers, but ${why}: the README's question has no answer here`,
      )
    }))
  )
    return result(false, false)
  if (demo) {
    if (
      !(await step('sign-in', async () => {
        const person = await connection.signIn(demoPerson.email)
        return `signed in as ${person.name}`
      }))
    )
      return result(false, false)
    if (!(await step('question', () => ask(connection.client)))) return result(false, false)
  }
  if (!(await step('agents', () => doorway(target, send)))) return result(false, false)
  return result(demo, !demo)
}

async function ask(client: ReturnType<typeof createClient>['client']): Promise<string> {
  const asked = `asked "${readmeQuestion}"`
  let turn
  for await (const event of await client.ask.lookup({ question: readmeQuestion }))
    if (event.type === 'turn') turn = event.turn
  if (!turn) throw new StepFailed(`${asked}: the answer ended with no turn`)
  // A stopped turn's first sentence says why, as the page shows it: its model, its key, a limit.
  if (turn.kind === 'stopped' || turn.stopped)
    throw new StepFailed(`${asked}: ${turn.text.split(/(?<=\.)\s/)[0]}`)
  if (turn.kind !== 'answer') throw new StepFailed(`${asked}: Ask answered with a ${turn.kind}`)
  if (turn.state !== 'grounded')
    throw new StepFailed(`${asked}: the answer is ${label(turn.state)}, not Checked`)
  // The customs rule first: the first item the answer cites is it. The words around it are the
  // model's own, so a real model need not say "customs rule"; the scripted one does.
  const first = firstCited(turn.text)
  const cited = Number(/\[(\d+)\]/.exec(first)?.[1])
  const item = turn.items?.find((source) => source.n === cited)
  if (item?.title !== customsRule && !/customs rule/i.test(first))
    throw new StepFailed(
      `${asked}: Checked, but the customs rule is not first. First: "${first.slice(0, 120)}"`,
    )
  return `${asked}: Checked, the customs rule first`
}

const label = (state: AnswerState | null) => (state ? answerLine(state).label : 'without a state')

/** The first paragraph of an answer that cites a source: the item the answer puts first. */
function firstCited(text: string): string {
  return (
    text
      .split(/\n\s*\n/)
      .map((paragraph) => paragraph.trim())
      .find((paragraph) => /\[\d+\]/.test(paragraph)) ?? ''
  )
}

/** The doorway asks an agent to sign in (401), and names where: the address agents are given. */
async function doorway(target: CheckTarget, send: typeof globalThis.fetch): Promise<string> {
  const response = await send(target.mcp, { method: 'POST' })
  await response.body?.cancel()
  if (response.status !== 401)
    throw new StepFailed(`${target.mcp} answered ${response.status}, not 401 (sign in)`)
  const named = /resource_metadata="([^"]+)"/.exec(
    response.headers.get('www-authenticate') ?? '',
  )?.[1]
  if (!named || !URL.canParse(named))
    throw new StepFailed(`${target.mcp} asks for sign-in, but does not say where`)
  if (!sameAddress(new URL(named), new URL(target.agents)))
    throw new StepFailed(
      `${target.mcp} sends agents to ${new URL(named).origin}, not ${new URL(target.agents).origin}`,
    )
  return `${target.agents} asks an agent to sign in`
}

const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])
/** The same scheme and port, on the same host or both on this computer. */
function sameAddress(a: URL, b: URL): boolean {
  return (
    a.protocol === b.protocol &&
    a.port === b.port &&
    (a.hostname === b.hostname || (loopback.has(a.hostname) && loopback.has(b.hostname)))
  )
}

/** A step's failure in words: what answered, or what did not. Never a header or a token. */
function failure(error: unknown, step: CheckStep['step'], target: CheckTarget, timeout: number) {
  if (error instanceof StepFailed) return error.message
  const where = step === 'agents' ? target.mcp : target.url
  if (error instanceof DOMException && error.name === 'TimeoutError')
    return `${where} did not answer within ${timeout / 1000} s`
  if (error instanceof ORPCError) {
    const refused = `the service refused: ${error.message} (${String(error.code)})`
    if (step === 'sign-in' && error.code === 'FORBIDDEN')
      return `${refused}. It takes changes from its web app's address: is ${target.origin} that address (--origin)?`
    if (step === 'sign-in') return `${refused}. Is ${demoPerson.name} in its people picker?`
    return refused
  }
  if (error instanceof TypeError && /fetch failed/.test(error.message))
    return `nothing answers at ${where}`
  return `${where}: ${error instanceof Error ? error.message : String(error)}`
}

/** The result as lines: one per step, with its time, then whether the product is ready. */
export function describeCheck(result: CheckResult, name: string): string[] {
  const names = { service: 'Service', 'sign-in': 'Sign-in', question: 'Question', agents: 'Agents' }
  const lines = result.steps.map(
    (s) =>
      `${(s.ok ? 'ok' : 'fail').padEnd(6)}${names[s.step].padEnd(10)}${s.said} (${(s.ms / 1000).toFixed(1)} s)`,
  )
  const failed = result.steps.find((s) => !s.ok)
  if (result.ready) lines.push(`${name} is ready: open ${result.open}`)
  else if (result.up)
    lines.push(`${name} answers at ${result.open}. No question was asked, so it is not checked.`)
  else lines.push(`${name} is not ready: the ${names[failed!.step]} step failed.`)
  return lines
}
