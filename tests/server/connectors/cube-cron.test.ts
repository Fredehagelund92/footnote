import { describe, expect, it } from 'vitest'
import { runWorker, workerLimits } from '../../../src/server/modules/connectors/worker.ts'

/*
  Cube checks a model's cron schedules with cron-parser. It asks for version 4, which has a
  published flaw, so package.json gives it version 5 and the worker gives version 5 the call Cube
  makes. Without that call every model with a cron schedule would fail to compile. Cube makes it
  twice: once for the schedule, and once for its time zone when the model names one.
*/

const worker = new URL('../../../src/connectors/cube/worker.ts', import.meta.url)

/** A one-cube model whose refresh key runs on the given schedule, in the given time zone if any. */
const compile = (every: string, timezone?: string) =>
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
      every: '${every}'${timezone ? `\n      timezone: '${timezone}'` : ''}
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

  it.each(['61 * * * *', 'not a schedule'])(
    'refuses %s',
    async (every) => {
      expect(await compile(every)).toMatchObject({ ok: false, code: 'compile_error' })
    },
    60_000,
  )

  it('compiles with a time zone that exists', async () => {
    expect(await compile('30 5 * * 1', 'Europe/Oslo')).toMatchObject({
      ok: true,
      definitions: [{ ref: 'cube:orders.count' }],
    })
  }, 60_000)

  it('refuses a time zone that does not exist', async () => {
    expect(await compile('30 5 * * 1', 'Europe/Nowhere')).toMatchObject({
      ok: false,
      code: 'compile_error',
    })
  }, 60_000)
})
