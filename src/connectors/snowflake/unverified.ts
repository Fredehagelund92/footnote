/*
  What this connector assumes about Snowflake and has not yet seen a live account do. It was built
  from Snowflake's documentation and from public code that reads semantic views, not against a
  live account, so every fact below is in one place: each is named in the README's "Not yet
  confirmed" list, with where it came from. When a live account settles one, change it here and
  in that list, and nowhere else.
*/

/**
 * The statement that lists the semantic views of one schema. Documented: SHOW SEMANTIC VIEWS takes
 * `IN SCHEMA <database>.<schema>` and any privilege on a view lists it. Unconfirmed: that the SQL
 * API answers it, as it answers other SHOW commands, with no warehouse.
 */
export const listViewsStatement = (database: string, schema: string) =>
  `SHOW SEMANTIC VIEWS IN SCHEMA ${database}.${schema}`

/**
 * The statement that reads one view's definition as YAML. Documented: the function takes the
 * view's name as a text, with double quotes around a part that needs them, and any privilege on
 * the view reads it. Unconfirmed against a live account: that it runs with no warehouse (a public
 * project reports a suspended warehouse stayed suspended), and that it returns one row of one
 * column.
 *
 * The name goes into a string literal, where Snowflake reads a backslash as an escape, so a
 * backslash is doubled before a quote is; a name with a control character is never sent
 * (`sendableName`).
 */
export const readViewStatement = (qualifiedName: string) =>
  `SELECT SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW('${qualifiedName.replaceAll('\\', '\\\\').replaceAll("'", "''")}')`

/** Whether a name SHOW gave may go into a statement: no control character, at most 255 long. */
export const sendableName = (name: string) =>
  name.length > 0 &&
  name.length <= 255 &&
  ![...name].some((character) => character.charCodeAt(0) < 0x20 || character.charCodeAt(0) === 0x7f)

/**
 * The columns of SHOW SEMANTIC VIEWS this reads, by name. The docs list `name`, `database_name`
 * and `schema_name`, and their examples disagree about the others, so the columns are found by
 * name, whatever their case, never by place.
 */
export const showColumns = { name: 'name', database: 'database_name', schema: 'schema_name' }

/**
 * Snowflake's error codes, in the body of a 422 answer, that this words for an administrator.
 * Unconfirmed: the codes come from Snowflake's error messages as people quote them, not from a
 * page that lists them.
 */
export const errorCodes = {
  /** "Object does not exist or not authorized", and "Schema does not exist or not authorized". */
  notFound: new Set(['002003', '002043']),
  /** "No active warehouse selected in the current session." */
  noWarehouse: new Set(['000606']),
}

/**
 * The account part of a key-pair token's issuer, from the account address: the host's first
 * label, up to its first dot, in capitals, as Snowflake's Python connector takes it from an
 * account identifier. Unconfirmed: that an account whose name holds an underscore, which its
 * address writes with a hyphen, signs in with the address's spelling. The Account identifier
 * setting overrides it.
 */
export const accountOfAddress = (host: string) => host.split('.')[0]!.toUpperCase()

/**
 * How the YAML export spells a name: an unquoted identifier in capitals, as Snowflake stores it
 * (documented, and seen by public projects), and a quoted one between double quotes, as public
 * code reads a base table's name. Unconfirmed: the quotes, for a member's or a view's own name.
 * Either way a name reads the same on every read, so a ref never moves.
 */
export const quotedName = /^"((?:[^"]|"")+)"$/

/**
 * Keys of the export this reads as a view's own members. Documented: `tables`, each with
 * `dimensions`, `time_dimensions`, `facts` and `metrics`, and the view's own `metrics`. A table
 * marked `is_imported` is a view's shadow of a table it imports, and holds only what the view
 * itself defines on it (documented for composable views, in preview). Unconfirmed: the shape of
 * `imported_semantic_models`, read here only to find what a member's calculation builds on.
 */
export const importedModelsKey = 'imported_semantic_models'
