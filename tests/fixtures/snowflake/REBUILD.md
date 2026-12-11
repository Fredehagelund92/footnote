# Snowflake semantic views fixture

Hand-written, not exported from an account: the connector was built from Snowflake's documentation
and public samples, and no live account was used. No company data, real names or credentials are in
it. Snowflake's TPC-H tables (`SNOWFLAKE_SAMPLE_DATA.TPCH_SF1`) are Snowflake's own shared sample
data; every other name is invented.

## `views/tpch_rev_analysis.yaml`

The `tpch_rev_analysis` example of Snowflake's CREATE SEMANTIC VIEW reference, written in the shape
`SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW` gives, as its reference page shows that very view
(`docs.snowflake.com/en/sql-reference/functions/system_read_yaml_from_semantic_view`):

- names in capitals, the key columns listed as dimensions, `data_type` on each member;
- `access_modifier` written on every member and empty `synonyms` on a derived metric, as public
  projects report the export does on read-back;
- the docs' export sample leaves out the `CUSTOMER_COUNT` metric its own CREATE statement defines;
  it is put back here.

Added, invented, to cover what the connector reads and leaves out: the `TOTAL_REVENUE` metric (on the
`DISCOUNTED_PRICE` fact), the derived `REVENUE_PER_CUSTOMER` (as the YAML specification page's example
defines it), a private fact and a private metric, a dimension labelled as a filter, sample values on
an `is_enum` dimension (the TPC-H market segments), synonyms, custom instructions and a verified
query.

To rebuild it on an account, run the CREATE SEMANTIC VIEW example of the reference page, add the
members above, and run `SELECT SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW('<db>.<schema>.tpch_rev_analysis')`.
Replace the account's database and schema names with invented ones before committing.

## `views/shop_returns.yaml`

Invented, written by hand as a team would author a view for `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_YAML`:
names in lower case, one quoted name that keeps its case, a time dimension, a metric built on a fact,
a description over 500 characters, a metric and a dimension that share a name, a name with `$`, a
type the connector does not know and a key Snowflake does not have yet.

## `partial/revenue_analysis.yaml`

The complete example of Snowflake's YAML specification page for semantic views
(`docs.snowflake.com/en/user-guide/views-semantic/semantic-view-yaml-spec`), as published there, with
its quotes as this repository's formatter writes them. Its derived metric reads
`orders.total_revenue` and `customers.customer_count`, which the example does not define, so a read
that holds it is in part.

## `definitions.json`

What the connector reads of `views/`, written by the conformance kit (`npx vitest run --project server
connectors -u`): the same for the live route, a Git repository and a server folder.
