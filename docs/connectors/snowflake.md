---
title: Snowflake semantic views
line: Reading metrics and dimensions from the semantic views of a Snowflake schema, live or from exported YAML.
group: Connectors
order: 5
reviewed: 2026-12-11
---

Read the metrics and dimensions of the semantic views in a Snowflake schema. A read takes each view's definition, live through Snowflake's SQL API or from the YAML your pipeline exports: never data, sample values, verified queries or instructions, and it writes nothing to Snowflake. It never changes or publishes an item: it flags the items that rely on a member that changed or went. It is experimental.

This connector was built from Snowflake's documentation and public samples, and has not yet been verified against a live account. The facts still to confirm are listed at the end of this page.

## What it reads

Each semantic view is a group, named after it, that you map to a domain. Each public dimension and metric of a logical table is a definition named `<view>.<table>/<member>`, and each derived metric of the view `<view>.<metric>`. Facts, private members, dimensions labelled as filters, a table's key columns, relationships, verified queries, custom instructions and sample values are left out.

Snowflake stores an unquoted name in capitals, so `TOTAL_REVENUE` reads as `total_revenue`, and a quoted name keeps its case. Snowflake has no label and names no domain, so every view starts unmapped.

A metric's change mark sees its calculation, with the calculations of the facts and metrics it is built on, its type, how it adds up and its description. A change to a fact flags the items on every metric built on it. A change to a member's synonyms, or to the layout or case of a calculation, flags nothing.

## Set it up

### Read live from the account

1. Make a role that can see the semantic views and query no data, and a service user that signs in with a key pair:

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

2. Make the key pair unencrypted, as Snowflake's key-pair guide says:

   ```sh
   openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out rsa_key.p8 -nocrypt
   openssl rsa -in rsa_key.p8 -pubout -out rsa_key.pub
   ```

3. If the account uses network policies, allow the address the service reaches Snowflake from.

An admin then adds it in Settings, Integrations, as [Integrations](../help/integrations.md) says, and chooses **Snowflake account**:

| Field              | What it is                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Account address    | The account's address, such as `https://myorg-myaccount.snowflakecomputing.com`. Statements go there and nowhere else |
| User               | The service user                                                                                                      |
| Database, Schema   | Where the views are. Every view in the schema the role can see is read                                                |
| Private key        | `rsa_key.p8`, kept in the secret store. It signs a token that lasts under an hour, and is sent nowhere                |
| Role               | Under More settings: the role the statements run as. Empty for the user's default                                     |
| Warehouse          | Under More settings: only if Snowflake asks for one. Reading a definition should need none                            |
| Account identifier | Under More settings: the account the key signs in to, such as `MYORG-MYACCOUNT`. Empty to take it from the address    |

**Test connection** shows the fingerprint of the public key. `DESCRIBE USER footnote_svc` shows the same in `RSA_PUBLIC_KEY_FP`.

### Read exported YAML

When Footnote should hold no Snowflake credential, your pipeline exports each view with `SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW`, one file for each view, and commits them:

```sh
snow sql --format JSON -q "SELECT SYSTEM\$READ_YAML_FROM_SEMANTIC_VIEW(
  'analytics.semantic.revenue') AS yaml" | jq -r '.[0].YAML' > semantic/revenue.yaml
```

Choose **Git repository**, and name the repository, the branch and the folder, with a token that can read that repository and nothing else. Whoever runs the service can name a folder of such files on the server instead, in its [settings](../configuration.md#connectors).

Every `.yaml` or `.yml` file directly in the folder must be one view. A file that is not is left out with a warning.

## What a read does

1. Live, it lists the schema's semantic views with `SHOW SEMANTIC VIEWS`, and reads each with `SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW`. When every view is as the last read found it, the read ends there, and what that read found stays. From files, it reads the folder of one commit, or the server's folder.
2. It sends each public dimension and metric as a definition, with its description, synonyms and type.
3. A view it cannot read, or a member built on something the view does not hold, is left out with a warning, and the read is in part, so what was read of it before stays.

A refused key fails with `unauthorized`, and Test connection names the account, the user and the fingerprint to compare. A key that is encrypted, or in the older RSA form, fails with a code that says how to convert it.

## Not yet confirmed

The connector follows Snowflake's documentation and what public projects report about semantic views. These facts have not yet been seen on a live account:

1. That `SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW` runs with no warehouse through the SQL API. If an account asks for one, name it under More settings.
2. That a role with only REFERENCES on a view may run the export. Snowflake's docs say any privilege on the view is enough.
3. The exact SQL API answer to `SHOW SEMANTIC VIEWS`, whose columns the docs' examples disagree about. The connector finds its columns by name.
4. That the export comes back as one row of one text column.
5. How the export writes a quoted name of a view or member.
6. That the export lists a table's key columns as dimensions, which the connector leaves out.
7. The shape of a view that imports other views (a preview feature).
8. Snowflake's error codes for an object that does not exist and for a missing warehouse.
9. Which account name the key signs in with when the account name holds an underscore. **Account identifier** overrides it.
10. The `snow sql` export command above.

The [connector's README](../../src/connectors/snowflake/README.md) has the detail of each.
