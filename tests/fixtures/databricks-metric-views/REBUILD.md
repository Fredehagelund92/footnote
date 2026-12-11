# Databricks metric views fixture

Invented, written by hand: `tables.json` is what Unity Catalog's
`GET /api/2.1/unity-catalog/tables` would list for the schemas `sales` and `marketing` of an
invented catalog, `larchwood`, of the demo company Larchwood Outdoor. No real workspace, name,
identifier or credential is in it; every id is zero.

Its shape follows the one public sample of a real answer for a metric view: DataHub's integration
fixture `metadata-ingestion/tests/integration/unity/sales_metrics_uc_table_api.json` in
datahub-project/datahub (added in December 2026). As that sample shows:

- `view_definition` is the YAML as Unity Catalog gives it back: re-written, with `"on"` quoted,
  `dimensions` for the fields, and no `display_name`, `comment`, `synonyms` or `format`;
- each column holds those words instead: `comment`, its own `metadata`, and `type_json`, a JSON
  string whose `metadata` holds `metric_view.type`, `metric_view.expr`, `metric_view.window` and
  `semantic_metadata`, itself a JSON string;
- a format is written by its type on the column (`{"currency": {...}}`) and with `number_` in front
  in the column's own metadata (`{"number_currency": {...}}`);
- `properties` hold `metric_view.from.*`, `metric_view.where` and `metric_view.joins`.

The metric view YAML follows the examples in Databricks' documentation of metric views (the YAML
reference, joins, window measures and level of detail): `orders_metrics` is version 1.1 with
nested joins, a view filter, a field whose name holds a space, a measure built from two others
with `MEASURE()`, a filtered measure and a window measure; `returns_metrics` is version 0.1 over a
SQL query; `campaign_metrics` has a level-of-detail measure. A plain table and a plain view stand
beside them, which a read leaves alone.

The kit builds the other forms of it in `tests/server/connectors/databricks-server.ts`: the same
metric views in another catalog with their words in the YAML instead of on the columns, revenue
worked out another way, and one more metric view whose YAML cannot be parsed. `definitions.json`
is the read of `tables.json`, as the kit writes it with `vitest -u`.
