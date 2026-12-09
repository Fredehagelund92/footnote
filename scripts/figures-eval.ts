import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { modelName, modelPrices, unlistedModel } from '../src/server/config/env.ts'
import { createModelPort, ModelConfigError } from '../src/server/modules/models/index.ts'
import {
  figuresEnv,
  FiguresUsageError,
  parseFiguresArgs,
  type FiguresRun,
} from '../tests/web/ask-eval/figures-run.ts'

/*
  The figures harness from the command line (docs/evaluations.md, "The agent answerers"): an outside
  agent that holds the figures MCP of invented Larchwood numbers and Footnote's MCP, asked 48
  questions on the demo week, graded on the number it gives, the items it cites and the promises it
  keeps. With no flags it runs the scripted agent, as every build does, with no model and no key.
  With --real it asks a real model, and refuses to start without --max-cost-usd: a run that calls a
  model names the most it may spend.

    npm run eval:figures
    npm run eval:figures -- --real --max-cost-usd 5 [--arm off|d|a] [--answerer agent|figures-only]
      [--tries 3] [--cases N01,N02] [--out report.json]
      [--model <provider>:<model> [--prices <input>,<output>]]
      [--judge <provider>:<model> [--judge-prices <input>,<output>]]
    npm run eval:figures -- --compare <before.json[l]> <after.json[l]>

  --arm is what the agent gets of drivers (section 7 of the drivers test): Off, get_context
  without drivers; D, the product's own, a count line and the drivers on related_metrics: true; A,
  the drivers in every reply that has them. The harness makes Off and A of D's reply, and the
  demo's thirteen drivers are published in the service they run against. --answerer figures-only is the same
  agent with the figures alone, no Footnote, for the paired difference. The model that answers and
  the judge that reads each answer for a cause no item states are Claude Haiku 5.5 through the
  Vercel gateway unless named; each provider's key is read from the environment and never printed.
  A real run journals each graded try next to its report (<out>.jsonl); --compare grades two of
  them by code alone, case by case, with 95% margins. The held-back cases are only ever counts.
  Nothing here has been run live: the funded run is the owner's call.
*/

const fail = (message: string): never => {
  console.error(message)
  process.exit(2)
}

let command
try {
  command = parseFiguresArgs(process.argv.slice(2))
} catch (error) {
  if (error instanceof FiguresUsageError) fail(error.message)
  throw error
}

if (command.kind === 'compare') {
  const out = join(mkdtempSync(join(tmpdir(), 'figures-eval-')), 'out.json')
  const run = spawnSync(
    'npx',
    ['vitest', 'run', '--project', 'web', 'tests/web/ask-eval-cli.test.ts'],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        ASK_EVAL_OUT: out,
        ASK_EVAL_COMPARE_SET: 'figures',
        ASK_EVAL_COMPARE: [command.before, command.after].map((f) => resolve(f)).join('\n'),
      },
    },
  )
  if (run.status !== 0) fail(`${run.stdout}${run.stderr}`)
  console.log((JSON.parse(readFileSync(out, 'utf8')) as { text: string }).text)
  process.exit(0)
}

const options: FiguresRun = command
const defaultModel = { provider: 'vercel-gateway', model: 'anthropic/claude-haiku-5.5' }

/** The model a flag names, with its prices: the default when it names none. */
function modelOf(flag: string, name: string | undefined, prices: string | undefined) {
  if (name === undefined) return defaultModel
  const ref = modelName.safeParse(name)
  if (!ref.success) fail(`--${flag} is <provider>:<model>, such as openai:gpt-oss:20b.`)
  const priced = prices === undefined ? undefined : modelPrices.safeParse(prices)
  const pricesFlag = flag === 'model' ? '--prices' : '--judge-prices'
  if (priced && !priced.success)
    fail(`${pricesFlag} is <input>,<output> in US dollars per million tokens, such as 0.5,2.`)
  if (!priced && unlistedModel(ref.data!))
    fail(
      `Provider ${ref.data!.provider} does not list ${ref.data!.model}: give its prices with ${pricesFlag} <input>,<output> in US dollars per million tokens, 0,0 for a model that costs nothing.`,
    )
  return { ...ref.data!, ...(priced?.data ? { prices: priced.data } : {}) }
}

const env: Record<string, string> = figuresEnv(options)
if (options.real) {
  const answer = modelOf('model', options.model, options.prices)
  const judge = modelOf('judge', options.judge, options.judgePrices)
  // Each model's provider and key, refused here by the flag that names it.
  const port = createModelPort({ mode: 'live', env: process.env })
  try {
    port.check('--model', answer)
    port.check('--judge', judge)
  } catch (error) {
    if (!(error instanceof ModelConfigError)) throw error
    fail(error.message)
  }
  env.ASK_FIGURES_MODEL = JSON.stringify(answer)
  env.ASK_FIGURES_JUDGE = JSON.stringify(judge)
}
const out = options.out ?? join(mkdtempSync(join(tmpdir(), 'figures-eval-')), 'report.json')
env.ASK_FIGURES_OUT = out

const run = spawnSync(
  'npx',
  [
    'vitest',
    'run',
    '--project',
    'integration',
    'tests/web/integration/ask-eval-figures.test.ts',
    '--hookTimeout=600000',
  ],
  { stdio: 'inherit', env: { ...process.env, ...env } },
)

try {
  const written = JSON.parse(readFileSync(out, 'utf8')) as { text?: string }
  if (written.text) console.log(`\n${written.text}`)
  console.log(`\nThe whole run, open cases only: ${out}`)
} catch {
  console.error('The run wrote no report.')
}
process.exit(run.status ?? 1)
