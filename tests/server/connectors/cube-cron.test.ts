import { describe, expect, it } from 'vitest'
import { runWorker, workerLimits } from '../../../src/server/modules/connectors/worker.ts'

/*
  Cube checks a model's cron schedules with cron-parser. It asks for version 4, which has a
  published flaw, so package.json gives it version 5 and the worker gives version 5 the call Cube
  makes. Without that call every model with a cron schedule would fail to compile.
*/

const worker = new URL('../../../src/connectors/cube/worker.ts', import.meta.url)

/** A one-cube model whose refresh key runs on the given schedule. */
const compile = (every: string, timezone = 'Europe/Oslo') =>
  runWorker(
    worker,
    {
      files: [
        {
          fileName: 'orders.yml',
          content: `cubes:
  - name: orders
    sql_table: orders
    refresh_key:
      every: '${every}'
      timezone: '${timezone}'
    measures:
      - name: count
        type: count
`,
        },
      ],
    },
    { signal: new AbortController().signal, limits: workerLimits() },
  )

describe("a Cube model's cron schedules", () => {
  it.each(['*/15 * * * *', '30 5 * * 1', '0 0 1 JAN *', '15 30 5 * * *', '@daily'])(
    'compiles with %s',
    async (every) => {
      expect(await compile(every)).toMatchObject({
        ok: true,
        definitions: [{ ref: 'cube:orders.count' }],
      })
    },
    60_000,
  )

  it.each([
    ['61 * * * *', 'Europe/Oslo'],
    ['not a schedule', 'Europe/Oslo'],
    ['0 * * * *', 'Europe/Nowhere'],
  ])(
    'refuses %s in %s',
    async (every, timezone) => {
      expect(await compile(every, timezone)).toMatchObject({ ok: false, code: 'compile_error' })
    },
    60_000,
  )
})
