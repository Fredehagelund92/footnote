# Snowflake semantic views

Reads the semantic views of a Snowflake schema and gives Footnote each public dimension and metric
as a definition under `snowflake:`, so items can rely on what Snowflake defines the way they rely on
Cube and dbt. A read takes each view's definition only: never data, sample values, verified queries
or instructions, and it writes nothing to Snowflake. A read only flags the items that rely on a
member that changed or left: it never changes an item and never publishes.

> **Built from Snowflake's documentation and public samples, not yet verified against a live
> account.** Every Snowflake answer this connector reads was taken from Snowflake's docs, from
> public projects that read semantic views, and from the docs' own examples. Its maturity stays
> `experimental` until someone runs it against a real account. The facts still to confirm are listed
> under [Not yet confirmed](#not-yet-confirmed), and the code keeps each of them in one file,
> [`unverified.ts`](unverified.ts).

## Two ways to read

- **Live, from the account.** Footnote signs in to Snowflake's SQL API as a service user with a key
  pair, lists the semantic views of one schema with `SHOW SEMANTIC VIEWS`, and reads each with
  `SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW`. The role needs REFERENCES on the views, which lets it see
  their definitions and query no data.
- **From files.** Your pipeline runs the same export and writes one YAML file for each view to a Git
  repository, or to a folder on the server. Footnote then needs no Snowflake credential at all. A view
  a team writes as YAML for `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_YAML` reads too, though the export is
  what Snowflake actually runs.

Both routes give the same definitions for the same views.

## Setting it up

### Live

1. Make a role that can see the semantic views and nothing else, and a service user that signs in
   with a key pair:

   ```sql
   CREATE ROLE footnote_reader;
   GRANT USAGE ON DATABASE analytics TO ROLE footnote_reader;
   GRANT USAGE ON SCHEMA analytics.semantic TO ROLE footnote_reader;
   GRANT REFERENCES ON ALL SEMANTIC VIEWS IN SCHEMA analytics.semantic TO ROLE footnote_reader;
   GRANT REFERENCES ON FUTURE SEMANTIC VIEWS IN SCHEMA analytics.semantic TO ROLE footnote_reader;
   CREATE USER footnote_svc TYPE = SERVICE DEFAULT_ROLE = footnote_reader
     RSA_PUBLIC_KEY = '<the public key, without its first and last lines>';
   GRANT ROLE footnote_reader TO USER footnote_svc;
   ```

2. Make the key pair as Snowflake's key-pair guide says, unencrypted:

   ```sh
   openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out rsa_key.p8 -nocrypt
   openssl rsa -in rsa_key.p8 -pubout -out rsa_key.pub
   ```

3. In Footnote, choose **Snowflake account**, give the account address, the user, the database and
   the schema, and upload `rsa_key.p8`. Test connection shows the fingerprint of the public key it
   derived from the private key: `DESCRIBE USER footnote_svc` shows the same in `RSA_PUBLIC_KEY_FP`.
4. If the account uses network policies, allow the address Footnote's server reaches Snowflake from.

### From files

1. In your pipeline, export each view and commit it, one file for each view:

   ```sh
   snow sql --format JSON -q "SELECT SYSTEM\$READ_YAML_FROM_SEMANTIC_VIEW(
     'analytics.semantic.revenue') AS yaml" | jq -r '.[0].YAML' > semantic/revenue.yaml
   ```

2. Choose **Git repository** and name the repository, the branch and the folder, with a token that can
   read that repository and nothing else. Or, for a folder on the server, name it in
   `FOOTNOTE_SERVER_FOLDERS`.

Every `.yaml` or `.yml` file directly in the folder must be one view's definition. A file that is not
is left out with a warning, and the read is then in part.

## Settings

| Field                      | What it is                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Where the views are read   | Snowflake account, Git repository, or (set up by whoever runs the server) Server folder.                                                        |
| Account address            | The address of the account, such as `https://myorg-myaccount.snowflakecomputing.com`. Statements are sent there and nowhere else.               |
| User                       | The service user that signs in with the key.                                                                                                    |
| Database, Schema           | Where the semantic views are. Every view in the schema the role can see is read. A name is written as SQL takes it, quoted when it needs to be. |
| Role                       | Under More settings: the role the statements run as. Empty for the user's default role.                                                         |
| Warehouse                  | Under More settings: only if Snowflake asks for one (`snowflake.warehouse_needed`). Reading a definition should need none.                      |
| Account identifier         | Under More settings: the account the key signs in to, such as `MYORG-MYACCOUNT`. Empty to take the address up to its first dot.                 |
| Private key                | A secret: the user's private key, unencrypted PKCS #8. Sent nowhere: it signs a token, which goes only to the account address.                  |
| Repository, Branch, Folder | The Git repository, the branch, tag or commit, and the folder that holds the exported views.                                                    |
| Read-only token            | A secret, for a private repository. Forgotten when the repository changes.                                                                      |

## What a read does

1. **Live:** signs a token with the private key (RS256, good for under an hour), whose issuer is
   `<ACCOUNT>.<USER>.SHA256:<fingerprint>`, as Snowflake's SQL API docs say. It posts
   `SHOW SEMANTIC VIEWS IN SCHEMA <database>.<schema>` to `/api/v2/statements`, then
   `SELECT SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW('"<database>"."<schema>"."<view>"')` for each view, with
   each name exactly as `SHOW` gives it. A statement still running (202) is asked again at its own
   address, and a result in several partitions is read whole. A view Snowflake will not give is left
   out with `snowflake.unreadable_view`, and the read is in part. When every view's YAML is as the last
   read found it, the read ends there, unchanged.
   **From files:** reads every `.yaml` or `.yml` file directly in the folder of one commit, or of the
   server's folder.
2. Parses each YAML in the connector's worker, as YAML 1.2, which Snowflake writes.
3. Makes each view a group, named after it, and sends:
   - each public dimension and time dimension of a logical table as `snowflake:<view>.<table>/<member>`;
   - each public metric of a logical table the same way;
   - each derived metric of the view as `snowflake:<view>.<metric>`.

   It leaves out facts (the helpers metrics are built on), private members, dimensions labelled as
   filters, the key columns Snowflake lists as dimensions (a dimension that is only its table's key or
   relationship column, with no description or synonyms), relationships, verified queries, custom
   instructions, sample values, variables, tags and materializations. A view's imports are read from
   the views that define them: this view's read sends only what it defines itself, and says so with
   `snowflake.imports_views`.

4. Gives each definition Snowflake's description as a copy of its first 500 characters, its
   synonyms, and its type: `time` for a time dimension or a date or time type, otherwise Snowflake's
   own word in lower case (`number`, `varchar`). A metric names the metrics it is built on and the
   columns its calculation reads, through the facts it reads: names only, never the calculation.

Names read as people read them. Snowflake stores an unquoted name in capitals, so `TOTAL_REVENUE` is
`total_revenue`; a quoted name keeps its case. Snowflake has no label, so every title is empty and the
name reads from the member's own name, and it names no domain, so every view warns `missing_domain`:
map each view to a domain when you choose what to read.

### What its marks see

The change mark is the SHA-256 of a member's meaning: its calculation, with the calculations of the
facts, dimensions and metrics it builds on at every depth; its type; how it adds up (non-additive
dimensions, the relationships it uses, a level of detail); and its description. A calculation is read
in any layout and any case of its unquoted words, since Snowflake writes names in capitals on
read-back. Nothing else moves a mark: not the synonyms, a member's order, the base table's database,
or a description of something it builds on.

### Warnings

| Code                            | When                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------- |
| `missing_domain`                | Every view: Snowflake names no domain.                                                              |
| `snowflake.unresolved_metric`   | A member reads `table.member` that the view does not hold. It is left out, and the read is in part. |
| `snowflake.unreadable_view`     | Snowflake would not give a view, or gave YAML that is not a view's. Left out, in part.              |
| `snowflake.not_a_semantic_view` | A file in the folder is not a view's YAML. Left out, in part; with no view at all, the read fails.  |
| `snowflake.same_name`           | Two members or views read as one name: a metric is kept over a dimension.                           |
| `snowflake.unusable_name`       | A name with a space, a dot or a sign other than `_` and `-` cannot make a ref.                      |
| `snowflake.imports_views`       | The view imports other views (a preview feature): only its own members are read.                    |
| `snowflake.description_cut`     | A description was over 500 characters.                                                              |
| `snowflake.unknown_type`        | A type this does not know: the definition is kept with none.                                        |

A refused key fails with `unauthorized` (Test connection names the account, the user and the
fingerprint to compare), a schema the role cannot see with `not_found`, too many requests with
`rate_limited`, and a key that is encrypted, in the older RSA form or no key with
`snowflake.key_encrypted`, `snowflake.key_pkcs1` or `snowflake.not_a_key`. If the account asks for a
warehouse, the read fails with `snowflake.warehouse_needed`; any other refused statement with
`snowflake.statement_refused`. Snowflake's own words never cross: only a code.

## Not yet confirmed

These come from Snowflake's documentation and from public projects that read semantic views, and have
not been seen on a live account by this connector. Each is kept in [`unverified.ts`](unverified.ts).

1. That `SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW` runs with no warehouse through the SQL API. A public
   project reports a suspended warehouse stayed suspended while it ran; if an account asks for one,
   the Warehouse setting covers it.
2. That a role with only REFERENCES on a view may run the export. The docs say any privilege on the
   view is enough.
3. The exact SQL API answer to `SHOW SEMANTIC VIEWS`: the docs' examples disagree about its columns,
   so this reads `name`, `database_name` and `schema_name` by name, whatever their case.
4. That the export comes as one row of one text column.
5. How the export spells a quoted name of a member or a view: with its double quotes, as public code
   reads a base table's, or without. Either way the ref stays the same from read to read.
6. That the export lists a table's key and relationship columns as dimensions, as the docs' example
   shows, so that this leaves them out.
7. The shape of `imported_semantic_models` in a view that imports others (a preview feature), which
   this reads only to follow what a member builds on.
8. Snowflake's error codes for an object that does not exist (`002003`, `002043`) and for a missing
   warehouse (`000606`).
9. The account part of the token for an account whose name holds an underscore, which its address
   writes with a hyphen. The Account identifier setting overrides what the address gives.
10. The `snow sql` export command above, as a pipeline would run it.

## Schedule and limits

Read every hour by default, at most every 15 minutes. A source not read for six hours is out of date.
A read takes at most two minutes and 100,000 definitions, at most 500 views live, and from files at
most 1,000 files, 5 MB each and 20 MB in all. An answer of the SQL API is capped at 20 MB, and a
result at 50 partitions.

## Tests

The conformance kit runs against both routes in `tests/server/connectors/conformance.test.ts`: live
through a fake SQL API on this machine (`tests/server/connectors/snowflake-server.ts`), which checks
each token as Snowflake documents it, and from a Git repository and a server folder. The fixture is in
`tests/fixtures/snowflake/`, with `REBUILD.md`. `tests/server/connectors/snowflake.test.ts` covers the
token and its fingerprint, the names, what is left out, a statement answered later, a result in
gzipped partitions, each refusal, and a key Snowflake would refuse.
