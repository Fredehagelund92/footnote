import { parse } from 'yaml'
import * as z from 'zod/mini'

/*
  The YAML reader of the Databricks metric views connector, in the worker the core runs for it
  (`ctx.worker`, T1): a child process of its own under Node's permission model, with no network,
  no writes and no programs. The runtime hands it the YAML of each metric view, as Unity Catalog
  gave it (`view_definition`); it answers with each one as plain JSON, or with none for one it
  cannot read. A parser's message may quote the YAML, so none crosses: only a view's JSON does,
  and the runtime's pure mapping checks that at its edge.
*/

const requestSchema = z.object({
  input: z.object({ views: z.array(z.object({ name: z.string(), text: z.string() })) }),
})

/** Aliases one YAML text may expand, so a small text cannot grow into a large answer. */
const ALIASES_MAX = 100

/** A view's YAML as JSON, or null when it is not one mapping YAML can read. */
function specOf(text: string): unknown {
  try {
    const spec: unknown = parse(text, { maxAliasCount: ALIASES_MAX, schema: 'core' })
    return typeof spec === 'object' && spec !== null && !Array.isArray(spec) ? spec : null
  } catch {
    return null
  }
}

process.once('message', (message: unknown) => {
  const parsed = requestSchema.safeParse(message)
  const answer = parsed.success
    ? { views: parsed.data.input.views.map(({ name, text }) => ({ name, spec: specOf(text) })) }
    : { views: [] }
  process.send?.(answer, () => process.exit(0))
})
