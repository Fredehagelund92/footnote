import { parseAllDocuments } from 'yaml'
import * as z from 'zod/mini'

/*
  The YAML parser, in the worker the core runs for the Snowflake connector (`ctx.worker`, T1): a
  child process of its own under Node's permission model, with no network, no writes and no
  programs. The runtime hands it the texts it read, each a semantic view's YAML from Snowflake or
  a file; it answers with each text's documents as plain data, or that the text is not YAML.
  The parser's messages may quote the text, so none of them crosses: only a fixed answer does.

  Snowflake writes YAML 1.2, where `no` and `2026-01-01` are text: the core schema reads them so.
*/

const requestSchema = z.object({
  input: z.object({ texts: z.array(z.string()) }),
})

/** The most aliases a text may expand, so a small file cannot become a large one. */
const ALIASES_MAX = 100

/** Each document of a text, or null when the text is not YAML a semantic view can be. */
function documentsOf(text: string): unknown[] | null {
  try {
    const documents = parseAllDocuments(text, {
      version: '1.2',
      schema: 'core',
      uniqueKeys: true,
      prettyErrors: false,
    })
    if (!Array.isArray(documents)) return null
    if (documents.some((document) => document.errors.length > 0)) return null
    return documents.map((document) => document.toJS({ maxAliasCount: ALIASES_MAX }) as unknown)
  } catch {
    return null
  }
}

process.once('message', (message: unknown) => {
  let answer: unknown
  try {
    const { input } = requestSchema.parse(message)
    answer = { ok: true, texts: input.texts.map(documentsOf) }
  } catch {
    answer = { ok: false }
  }
  process.send?.(answer, () => process.exit(0))
})
