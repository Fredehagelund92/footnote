# Databricks metric views

Reads the metric views of one Unity Catalog catalog through Unity Catalog's REST API, and gives
Footnote each measure as a metric and each field as a dimension, under
`databricks:<schema>.<metric view>.<name>`. It reads with plain GET requests, so it starts no SQL
warehouse and reads no data, and it writes nothing to Databricks. A read only flags the items that
rely on a measure or field that changed or left: it never changes an item and never publishes.

> **Not yet run against a live workspace.** This connector was built from Databricks'
> documentation, the Databricks SDK's source and public samples of what the API answers, not
> against a real workspace. Every assumption it makes about Databricks' answers is in one place,
> [`unverified.ts`](unverified.ts), and [Still to confirm](#still-to-confirm) lists what the first
> run against a live workspace has to check. It is experimental until then.

## Setting it up

1. Choose how Footnote signs in:
   - **A service principal** (recommended). Create one, and in its **Secrets** tab generate an
     OAuth secret. Give the secret the `unity-catalog` scope with read access, or leave it at all
     APIs. Footnote asks only for a token that reads Unity Catalog.
   - **A personal access token**, scoped as narrowly as your workspace allows.
2. Grant the service principal or user `USE CATALOG` on the catalog, `USE SCHEMA` on each schema
   to read, and `SELECT` on each metric view. Unity Catalog shows a metric view's YAML and columns
   only to whoever may select from it; a metric view the sign-in may not select from is not listed.
   `SELECT` would also let the sign-in query the metric view's figures. Footnote never does: it
   uses Unity Catalog's API alone.
3. Note the workspace's address, as your browser shows it, and the catalog's name.

## Settings

| Field             | What it is                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workspace address | The address of the workspace, such as `https://dbc-a1b2c3d4-e5f6.cloud.databricks.com`.                                                                                  |
| Catalog           | The catalog that holds the metric views.                                                                                                                                 |
| Schemas           | The schemas to read, separated by commas. Empty reads every schema of the catalog the sign-in may use.                                                                   |
| Sign in with      | A service principal, or a personal access token.                                                                                                                         |
| Application ID    | For a service principal: its application ID.                                                                                                                             |
| OAuth secret      | For a service principal: a secret, kept in the server's secret store, sent only to the workspace's token endpoint. Forgotten when the address or application ID changes. |
| Access token      | For a personal access token: a secret, kept in the server's secret store, sent only to the workspace. Forgotten when the address changes.                                |

## What a read does

1. For a service principal, trades the application ID and OAuth secret for a token at the workspace's
   `POST /oidc/v1/token`, with HTTP Basic authentication and the scope `unity-catalog:read`. This
   is the only request that is not a GET. The token lives in memory for the read alone. A
   personal access token is sent as it is.
2. Reads the catalog (`GET /api/2.1/unity-catalog/catalogs/{catalog}`). A catalog the sign-in
   cannot see fails with `not_found`. An answer that names no catalog fails with
   `databricks-metric-views.not_a_workspace`.
3. Lists the schemas to read: the ones the settings name, or every schema of the catalog
   (`GET /api/2.1/unity-catalog/schemas`) but `information_schema`. A schema named that is not
   there warns `databricks-metric-views.schema_not_found`, and the read is then in part.
4. Lists each schema's tables (`GET /api/2.1/unity-catalog/tables`, 50 a page, without user
   names), page after page until Unity Catalog names no next page, and keeps the metric views. A
   list over 500 pages, or one that gives a page token twice, is not whole, and the read is in
   part.
5. When what the listing said is what the last read saw, the read ends there, as unchanged, and
   the core keeps what that read found. Otherwise it parses each metric view's YAML in the
   connector's worker, a process of its own with no network and no writes.
6. Sends each measure and field as a definition. A metric view is a group, `<schema>.<metric
view>`, and names no domain: each one warns `missing_domain` and is mapped to a domain in
   Integrations. A definition carries:
   - its name as written (`sales.orders_metrics.Total Revenue`), and a ref Footnote can hold: the
     name in lower case, since Databricks compares names without regard to case, with each other
     character written as `-` and its bytes in hex (`total-20revenue`);
   - its title from `display_name`, a copy of the first 500 characters of its comment
     (`databricks-metric-views.description_cut` when cut), and its other names from `synonyms`;
   - for a field, the type `time` for a date or a timestamp and `categorical` otherwise; for a
     measure, its aggregate when its calculation is one call of `SUM`, `COUNT`, `AVG`, `MIN`, `MAX`
     or `MEDIAN`, and no type otherwise;
   - for a measure, the measures its `MEASURE()` calls read, by ref, and the columns its
     calculation reads, by name.
7. Ends with a digest of the listing as its version, and as its cursor only when the read was whole. Every read that is not
   unchanged is a full listing: a metric view, measure or field that left is marked missing, and
   the items that rely on it are flagged. A metric view the sign-in can no longer select from
   leaves the listing too.

Unity Catalog gives a metric view's definition in two places, and a read merges them before
anything is hashed. The YAML holds the calculations, joins, filter and windows. The columns hold
each member's type, and the words Unity Catalog moves out of the YAML: its comment, display name,
synonyms and format. A member's words in the YAML, on its column or in the column's own metadata
are read as one, and a format is read as the YAML writes it whichever of its three shapes it
comes in.

A metric view whose YAML is not YAML, holds no measure and no field, or has no columns is left out
with `databricks-metric-views.unreadable_view`, and the read is then in part, so it marks nothing
missing. A YAML of a version other than 0.1 or 1.1 warns `databricks-metric-views.unknown_version`
and is read as far as its keys are known. A key the connector does not know is never read, hashed
or refused. A name with a dot, or one too long for a ref, is left out with
`databricks-metric-views.unkept_name`, and of two names that differ only in case the first is
kept, with `databricks-metric-views.same_name`.

## What its marks see

The change mark of a member is the SHA-256 of what it means:

- its calculation, with the view's source and the joins its expression goes through, nested ones
  with the join they sit in;
- for a measure, also its window or level of detail, the view's filter and parameters, the
  calculations of the measures its `MEASURE()` calls read, and those of the fields its window
  orders by or its level of detail names;
- its type, without size or precision (`decimal`, not `decimal(28,2)`), its title, its comment and
  its format.

So a changed calculation flags the items on it and on every measure built on it; a changed filter
flags every measure of the view, and no field; a changed join flags only what goes through it.
Other names never move a mark, nor does the catalog a source names: a metric view whose source is
`main.sales.orders` and one whose source is `dev.sales.orders`, each read from its own catalog,
have the same marks. Whitespace inside a calculation is read as one space.

Calculations never leave the connector: a definition carries names only.

## Errors

A refused secret or token fails with `unauthorized` on `clientSecret` or `token`, as does a
sign-in without the grants a list needs. An OAuth secret whose scopes leave out Unity Catalog fails
with `databricks-metric-views.scope_refused`. A catalog that is not there fails with `not_found`,
too many requests with `rate_limited`, tried again when Databricks says (`Retry-After`), and a
workspace that does not answer, or answers 5xx, with `unreachable`. Databricks' own words about a
failure never cross: only a code.

## Schedule and limits

Read every hour by default, at most every 15 minutes. A source not read for six hours is out of
date. A read takes at most five minutes and 100,000 definitions. A page of tables is read up to
20 MB, every other answer up to 2 MB, and a metric view's YAML up to 1 MB.

The core lets a connector POST only to a host it declares for signing in. Databricks' token
endpoint is on the workspace's host, so the workspace is declared for signing in, and the core
would let a POST to any path of it through. This connector posts only to `/oidc/v1/token`; a
manifest setting that limits signing in to one path would let the core enforce it.

## Still to confirm

None of these is documented by Databricks for a metric view. Each is what the connector assumes,
from the source in brackets, and each is named in [`unverified.ts`](unverified.ts). A first run
against a live workspace, on Databricks Free Edition for example, confirms them: create a metric
view with display names, synonyms, a format, a window and a filtered measure, then record what
`GET /api/2.1/unity-catalog/tables` answers for its schema.

1. The list of tables carries each metric view's `view_definition`, columns and properties, so no
   table is read one by one (a public sample, and the readers of DataHub and Microsoft's
   semantic-link-labs).
2. A column's `type_json.metadata` holds `metric_view.type`, `metric_view.expr`,
   `metric_view.window`, `comment` and `semantic_metadata` (a public sample, and Apache Spark's
   source).
3. The YAML Unity Catalog gives back has no `display_name`, `comment`, `synonyms` or `format`,
   and keeps them on the columns. DataHub notes that some workspaces keep only the comment: then
   a member has no title or other names, and its format is not seen.
4. A format on a column is written by its type, `{"currency": {...}}`, or with `number_` in front
   in the column's own metadata (a public sample).
5. The table type of a metric view in the list is `METRIC_VIEW`, or its `securable_kind` starts
   with `TABLE_METRIC_VIEW` (documented type; a public sample for the kind).
6. A token asked for with the scope `unity-catalog:read` can list catalogs, schemas and tables
   (the documented scope and its modifier; not shown for these calls).
7. `SELECT` on a metric view is the least grant that gives its YAML and columns in the list
   (documented for tables; not stated for metric views, nor whether `BROWSE` alone gives them).
8. A read uses no compute: the Tables API takes no warehouse (inferred from the API).
9. A 429 or 503 says when to try again in `Retry-After` (inferred from the SDK).
10. Unity Catalog's rate limits on these lists, which Databricks does not publish.

## Tests

The conformance kit runs against it in `tests/server/connectors/conformance.test.ts`, with a fake
workspace on this machine (`tests/server/connectors/databricks-server.ts`) and the invented
metric views in `tests/fixtures/databricks-metric-views/`.
`tests/server/connectors/databricks.test.ts` covers the mapping, where the secret and the token
go, the pages, an unchanged listing and each refusal, and
`tests/integration/databricks-sources.test.ts` takes a source through the API, the sources' job,
the worker and the definitions pipeline: what a changed or removed metric view flags, and that a
read that could not read everything marks nothing missing.
