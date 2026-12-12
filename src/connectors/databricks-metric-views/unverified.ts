/*
  Every assumption this connector makes about what Databricks answers, in one place.

  The connector was built from Databricks' documentation, the Databricks SDK's source and public
  samples (an anonymised Tables API answer for a metric view that DataHub publishes as a test
  fixture, and the code of DataHub, OpenMetadata and Apache Spark that reads one). It has not yet
  been run against a live workspace. Each value below says where it comes from: `documented` is
  Databricks' own documentation or API reference; `sample` is a real answer a third party
  published; `inferred` is read from third-party code. Whoever first runs the connector against a
  live workspace confirms each one, and the README's "Still to confirm" says how.

  The mapping and the runtime read Databricks' answers through these names only, and parse them
  tolerantly: an unknown key is ignored, a missing one is null, and nothing new is refused.
*/

export const unverified = {
  /** The token endpoint of a workspace, for a service principal (documented). */
  tokenPath: '/oidc/v1/token',
  /**
   * The scope a read asks its token for: Unity Catalog's API, read operations only. Documented as
   * a scope with a modifier; that Unity Catalog's table and schema lists need no other scope is
   * inferred from the API reference, which names `unity-catalog` as their scope.
   */
  tokenScope: 'unity-catalog:read',
  /** The API's paths (documented). */
  paths: {
    catalog: '/api/2.1/unity-catalog/catalogs/',
    schemas: '/api/2.1/unity-catalog/schemas',
    tables: '/api/2.1/unity-catalog/tables',
  },
  /**
   * The largest page each list allows (documented: at most 1,000 schemas and 50 tables). A page
   * may be empty and still name a next page; only an absent `next_page_token` ends a list
   * (documented).
   */
  pageSize: { schemas: 1_000, tables: 50 },
  /**
   * A metric view in a list of tables: `table_type` is `METRIC_VIEW` (documented as a table type),
   * or `securable_kind` starts with `TABLE_METRIC_VIEW` (sample; undocumented), for an answer that
   * leaves the type out.
   */
  isMetricView: (table: { table_type?: unknown; securable_kind?: unknown }) =>
    table.table_type === 'METRIC_VIEW' ||
    (typeof table.securable_kind === 'string' &&
      table.securable_kind.startsWith('TABLE_METRIC_VIEW')),
  /**
   * The list of tables carries each metric view's YAML (`view_definition`), its columns and its
   * properties, so no table is read one by one (sample, and inferred from DataHub's and Microsoft's
   * readers, which take them from the list).
   */
  listHoldsDefinitions: true,
  /**
   * Keys of a column's `type_json.metadata` (sample; corroborated by Apache Spark's source):
   * whether it is a measure or a field, its expression, a window measure's window, its comment,
   * and its agent metadata as a JSON string (`semantic_metadata`: display name, synonyms, format).
   */
  columnKeys: {
    type: 'metric_view.type',
    expr: 'metric_view.expr',
    window: 'metric_view.window',
    comment: 'comment',
    semantic: 'semantic_metadata',
  },
  /** The values of `metric_view.type` (sample; Apache Spark matches them without regard to case). */
  memberTypes: { measure: 'measure', dimension: 'dimension' },
  /**
   * Keys of the table's `properties` (sample): the view's filter, which Spark cuts at 1,024
   * characters, so the YAML's comes first, and its source.
   */
  propertyKeys: {
    filter: 'metric_view.where',
    sourceName: 'metric_view.from.name',
    sourceSql: 'metric_view.from.sql',
  },
  /**
   * A column's own `metadata` object, beside `type_json` (sample; undocumented): display name,
   * synonyms and format. Read only where `semantic_metadata` says nothing.
   */
  columnMetadata: true,
  /**
   * Unity Catalog removes `display_name`, `synonyms`, `comment` and `format` from the YAML it
   * gives back, and keeps them on the columns (sample, and DataHub's and OpenMetadata's notes). A
   * workspace may keep only the comment (inferred from DataHub's notes): then a member has no
   * title, other names or format, and no mark moves for it.
   */
  metadataOnColumns: true,
  /**
   * A format on a column is written by its type, `{ "currency": { ... } }`, and in the column's own
   * metadata with a `number_` in front, `{ "number_currency": { ... } }` (sample). The YAML writes
   * `{ type: currency, ... }` (documented). All three are read as the YAML's.
   */
  formatTypePrefix: 'number_',
  /**
   * `created_at` and `updated_at` are milliseconds since 1970 (documented). Not read: a read
   * digests what a metric view says instead, so a change Databricks does not date is still seen.
   */
  datesRead: false,
  /**
   * A refusal is JSON `{ error_code, message, details }` (documented); only its status is read. A
   * 429 or 503 may say when to try again in `Retry-After`, in seconds (inferred from the SDK).
   */
  refusalStatusOnly: true,
} as const
