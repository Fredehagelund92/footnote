import type { LanguageModelV4StreamPart, LanguageModelV4Usage } from '@ai-sdk/provider'
import { wrapLanguageModel } from 'ai'
import type { ModelChoice } from '../../../src/server/modules/models/index.ts'
import { costMicros } from '../../../src/server/modules/models/index.ts'

/*
  The spend of a run that asks a real model, kept in the process that asks it: the agent loop runs
  in the test, not in the service whose meter Ask's runs read, so each call of its model is priced
  at the model's list prices as it returns, and no call starts once the ceiling is reached. A run
  also stops before the next case at the ceiling (`spent`), so it ends complete case by case; this
  stops the one case that was already running from going far beyond it.
*/

/** A call that did not start because the run had reached its ceiling. */
export class SpendCeilingReached extends Error {
  override readonly name = 'SpendCeilingReached'
  readonly micros: number
  constructor(micros: number) {
    super(`The run reached its spending ceiling at ${(micros / 1e6).toFixed(4)} USD.`)
    this.micros = micros
  }
}

/** What a run's model calls have cost so far, in micros, by the model's own prices. */
export type Meter = { micros: number }

const priced = (choice: ModelChoice, usage: LanguageModelV4Usage) =>
  costMicros(choice.prices, {
    inputTokens: usage.inputTokens.total ?? 0,
    outputTokens: usage.outputTokens.total ?? 0,
    cacheReadTokens: usage.inputTokens.cacheRead ?? 0,
    cacheWriteTokens: usage.inputTokens.cacheWrite ?? 0,
  })

/** The model, every call priced into `meter`, none starting at or past `ceiling` micros. */
export function metered(choice: ModelChoice, meter: Meter, ceiling: number): ModelChoice {
  const guard = () => {
    if (meter.micros >= ceiling) throw new SpendCeilingReached(meter.micros)
  }
  const model = wrapLanguageModel({
    model: choice.model,
    middleware: {
      wrapGenerate: async ({ doGenerate }) => {
        guard()
        const result = await doGenerate()
        meter.micros += priced(choice, result.usage)
        return result
      },
      wrapStream: async ({ doStream }) => {
        guard()
        const result = await doStream()
        const stream = result.stream.pipeThrough(
          new TransformStream<LanguageModelV4StreamPart, LanguageModelV4StreamPart>({
            transform(part, controller) {
              if (part.type === 'finish') meter.micros += priced(choice, part.usage)
              controller.enqueue(part)
            },
          }),
        )
        return { ...result, stream }
      },
    },
  })
  return { ...choice, model }
}
