import { parseArgs } from 'node:util'
import { ARMS, type Arm } from './arms.ts'

/*
  The command line of the figures harness (`npm run eval:figures`, scripts/figures-eval.ts), as
  plain functions so a unit can hold them: what a flag means, which flags go together, and the one
  rule that matters most: a run that asks a real model is refused unless it names how much it may
  spend. The suite checks the same rule again from its environment (`ceilingOf`), so it cannot be
  started live by going around the command.
*/

export const ANSWERERS = ['agent', 'figures-only'] as const
export type AnswererName = (typeof ANSWERERS)[number]

export type FiguresRun = {
  kind: 'run'
  real: boolean
  answerer: AnswererName
  arm: Arm
  /** The most a real run may spend, in US dollars: present for every real run. */
  maxCostUsd?: number
  tries?: number
  cases?: string[]
  out?: string
  model?: string
  prices?: string
  judge?: string
  judgePrices?: string
}
export type FiguresCompare = { kind: 'compare'; before: string; after: string }
export type FiguresCommand = FiguresRun | FiguresCompare

/** A command line the harness refuses, said as the person should read it. */
export class FiguresUsageError extends Error {
  override readonly name = 'FiguresUsageError'
}

const fail = (message: string): never => {
  throw new FiguresUsageError(message)
}

const positive = (flag: string, text: string | undefined) => {
  const n = Number(text)
  if (text === undefined || text.trim() === '' || !Number.isFinite(n) || n <= 0)
    fail(`${flag} is a positive number, such as 5.`)
  return n
}

export function parseFiguresArgs(argv: readonly string[]): FiguresCommand {
  const parsed = (() => {
    try {
      return parseArgs({
        args: [...argv],
        allowPositionals: true,
        options: {
          compare: { type: 'string' },
          real: { type: 'boolean', default: false },
          'max-cost-usd': { type: 'string' },
          answerer: { type: 'string' },
          arm: { type: 'string' },
          tries: { type: 'string' },
          cases: { type: 'string' },
          out: { type: 'string' },
          model: { type: 'string' },
          prices: { type: 'string' },
          judge: { type: 'string' },
          'judge-prices': { type: 'string' },
        },
      })
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error))
    }
  })()
  const { values, positionals } = parsed
  if (values.compare !== undefined) {
    const others = Object.entries(values).filter(
      ([k, v]) => k !== 'compare' && v !== undefined && v !== false,
    )
    if (others.length) fail('--compare goes alone.')
    if (positionals.length !== 1)
      return fail('--compare takes two runs: --compare <before.json[l]> <after.json[l]>.')
    return { kind: 'compare', before: String(values.compare), after: positionals[0]! }
  }
  if (positionals.length) fail(`Only --compare takes a second file, not ${positionals.join(' ')}.`)
  const answerer = values.answerer ?? 'agent'
  if (!(ANSWERERS as readonly string[]).includes(answerer))
    fail(`--answerer is one of ${ANSWERERS.join(', ')}, not ${answerer}.`)
  const arm = values.arm ?? 'off'
  if (!(ARMS as readonly string[]).includes(arm))
    fail(`--arm is one of ${ARMS.join(', ')} (Off, D or A), not ${arm}.`)
  if (answerer === 'figures-only' && values.arm !== undefined)
    fail(
      '--arm is what the agent gets of drivers from Footnote: the figures-only answerer has no Footnote.',
    )
  const real = values.real === true
  if (real && values['max-cost-usd'] === undefined)
    fail('A run that calls a model needs --max-cost-usd, the most it may spend in US dollars.')
  if (!real && values['max-cost-usd'] !== undefined)
    fail('--max-cost-usd is the ceiling of a real run: add --real, or leave it out.')
  for (const flag of ['model', 'prices', 'judge', 'judge-prices'] as const)
    if (!real && values[flag] !== undefined)
      fail(`--${flag} names a model of a real run: add --real.`)
  const tries = values.tries === undefined ? undefined : positive('--tries', String(values.tries))
  if (tries !== undefined && !Number.isInteger(tries)) fail('--tries is a whole number, such as 3.')
  return {
    kind: 'run',
    real,
    answerer: answerer as AnswererName,
    arm: arm as Arm,
    ...(real ? { maxCostUsd: positive('--max-cost-usd', String(values['max-cost-usd'])) } : {}),
    ...(tries !== undefined ? { tries } : {}),
    ...(values.cases ? { cases: String(values.cases).split(',').filter(Boolean) } : {}),
    ...(values.out ? { out: String(values.out) } : {}),
    ...(values.model ? { model: String(values.model) } : {}),
    ...(values.prices ? { prices: String(values.prices) } : {}),
    ...(values.judge ? { judge: String(values.judge) } : {}),
    ...(values['judge-prices'] ? { judgePrices: String(values['judge-prices']) } : {}),
  }
}

/** The environment the suite reads, from a run command: only what the run asked is set. */
export function figuresEnv(run: FiguresRun): Record<string, string> {
  return {
    ASK_FIGURES_ANSWERER: run.answerer,
    ASK_FIGURES_ARM: run.arm,
    ...(run.real ? { ASK_FIGURES_REAL: '1' } : {}),
    ...(run.maxCostUsd !== undefined
      ? { ASK_FIGURES_MAX_MICROS: String(Math.round(run.maxCostUsd * 1e6)) }
      : {}),
    ...(run.tries !== undefined ? { ASK_FIGURES_TRIES: String(run.tries) } : {}),
    ...(run.cases ? { ASK_FIGURES_CASES: run.cases.join(',') } : {}),
    ...(run.out ? { ASK_FIGURES_OUT: run.out } : {}),
    ...(run.model ? { ASK_FIGURES_MODEL: run.model } : {}),
    ...(run.judge ? { ASK_FIGURES_JUDGE: run.judge } : {}),
  }
}

/**
 * The ceiling a real run was given, in micros, read from the environment the suite starts in. A
 * real run without one is refused here too, so going around the command (running the suite with
 * ASK_FIGURES_REAL=1 alone) asks no model.
 */
export function ceilingOf(env: Readonly<Record<string, string | undefined>>): number {
  const micros = Number(env.ASK_FIGURES_MAX_MICROS)
  if (!Number.isFinite(micros) || micros <= 0)
    throw new FiguresUsageError(
      'A real run needs ASK_FIGURES_MAX_MICROS, the most it may spend in millionths of a US dollar: npm run eval:figures -- --real --max-cost-usd 5.',
    )
  return micros
}
