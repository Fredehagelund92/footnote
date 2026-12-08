import type pg from 'pg'
import { storedKey } from '../ask-eval/run.ts'

/**
 * Which messages are in any table: a question's words are kept nowhere (FR-602). Only messages of
 * 12 characters or more are looked for, so a short one does not match by chance. Ask's loop and
 * the outside agent are held to the same promise.
 */
export async function storedIn(
  client: pg.Client,
  messages: readonly string[],
): Promise<Set<string>> {
  const wanted = [...new Set(messages.map(storedKey))].filter((m) => m.length >= 12)
  const { rows: tables } = await client.query<{ name: string }>(
    `select format('%I.%I', table_schema, table_name) as name from information_schema.tables
      where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')`,
  )
  const found = new Set<string>()
  for (const { name } of tables) {
    const { rows } = await client.query<{ m: string }>(
      `select m from unnest($1::text[]) m
        where exists (select 1 from ${name} r where strpos(lower(r::text), m) > 0)`,
      [wanted],
    )
    for (const { m } of rows) found.add(m)
  }
  return found
}
