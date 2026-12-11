---
title: Databricks
line: Reading metrics and dimensions from the metric views of a Unity Catalog catalog, through its API.
group: Connectors
order: 4
reviewed: 2026-12-11
---

Read the measures and fields of the metric views in one Unity Catalog catalog, through Unity Catalog's API. Each measure becomes a metric and each field a dimension, with its calculation, so a changed calculation flags the context that relies on it. A read uses plain requests that start no SQL warehouse, reads no data and writes nothing to Databricks. It never changes or publishes an item. It is experimental.

## Not yet run against a live workspace

This connector was built from Databricks' documentation and public samples of what its API answers, not yet verified against a live account. It reads what it does not know tolerantly, and a read it cannot finish changes nothing. [Still to confirm](#still-to-confirm) lists what the first run against a live workspace has to check.

## Set it up

1. Choose how Footnote signs in. A **service principal** is best: in its **Secrets** tab, generate an OAuth secret with the `unity-catalog` scope and read access, or all APIs. A **personal access token** works too.
2. Grant it `USE CATALOG` on the catalog, `USE SCHEMA` on each schema to read, and `SELECT` on each metric view. Unity Catalog shows a metric view's definition only to whoever may select from it.
3. Note the workspace's address, as your browser shows it, and the catalog's name.

`SELECT` would also let the sign-in query a metric view's figures. Footnote never does: it reads definitions only, through Unity Catalog's API. The connect page says so before you give anything.

An admin then adds it in Settings, Integrations, as [Integrations](../help/integrations.md) says:

| Field             | What it is                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| Workspace address | Such as `https://dbc-a1b2c3d4-e5f6.cloud.databricks.com`                                                     |
| Catalog           | The catalog that holds the metric views                                                                      |
| Schemas           | The schemas to read, separated by commas. Empty reads every schema the sign-in may use                       |
| Sign in with      | A service principal, or a personal access token                                                              |
| Application ID    | The service principal's application ID                                                                       |
| OAuth secret      | Kept in the secret store, and sent only to the workspace to ask for a token that can only read Unity Catalog |
| Access token      | Kept in the secret store, and sent only to the workspace                                                     |

## What a read does

1. It signs in. A service principal's secret is traded for a token that can only read Unity Catalog, for this read alone.
2. It finds the catalog and the schemas to read, and lists the metric views of each schema, page by page.
3. When the metric views are as the last read saw them, the read ends there, and what that read found stays.
4. Each measure and field becomes a definition, with its display name as its title, its comment cut at a whole word inside 500 characters, and its synonyms as other names.

A metric view is a group of definitions, and Databricks has no place to name its domain, so each metric view is mapped to a domain in the Map step. Names keep their spaces and case on screen, as `Total Revenue`.

Every read that reads the metric views is a full listing: a metric view, measure or field that left is marked gone, and the items that rely on it are flagged. A metric view the sign-in can no longer select from leaves the listing too. A metric view the connector cannot read is left out, and the read is then in part, so it marks nothing gone.

## What counts as a change

What a definition means is its calculation, its type, its title, its comment and its format. A measure's meaning also takes in the measures it is built from, its window, and the view's filter.

| What changed                    | What is flagged                                           |
| ------------------------------- | --------------------------------------------------------- |
| A measure's calculation         | The items on it, and on every measure built from it       |
| The metric view's filter        | The items on each of its measures, and none on its fields |
| A join                          | The items on what reads through that join                 |
| A title, comment or format      | The items on that one definition                          |
| Synonyms, or the catalog's name | Nothing                                                   |

The catalog is a setting, not part of a definition's id, so a source moved from a test catalog to the production one keeps its definitions and marks.

## What Test connection may say

**Test connection** reads the metric views once, keeps nothing, and says what it found:

| On screen                                  | What it means, and what to do                                          |
| ------------------------------------------ | ---------------------------------------------------------------------- |
| No domain named                            | Every metric view needs one: map it in the next step                   |
| A schema was not found                     | Check the name, and that the sign-in has `USE SCHEMA` on it            |
| A metric view could not be read            | It is left out, and the read is in part, so what was known of it stays |
| A metric view of a version we do not know  | It is read as far as its keys are known                                |
| The OAuth secret cannot read Unity Catalog | Make a secret whose scopes include `unity-catalog`, or all APIs        |
| This is not a Databricks workspace         | Copy the workspace's address from your browser                         |

A read that fails, in the test or on its schedule, says why in Integrations: the secret was refused, the catalog wasn't found, it was asked too often, or it couldn't be reached. Databricks' own words about a failure are never shown: only a code, and the app's words for it.

## Still to confirm

Databricks does not document what its API answers for a metric view. The connector follows its documentation and the one public sample of a real answer. The first run against a live workspace has to confirm that:

1. The list of a schema's tables carries each metric view's definition and columns.
2. Each column holds its measure or field's calculation, type and agent metadata.
3. Display names, synonyms and formats come back on the columns. Some workspaces may keep only the comment: then a definition has no title or other names.
4. A token with the `unity-catalog:read` scope can list catalogs, schemas and tables.
5. `SELECT` is the least grant that shows a metric view's definition, and the read starts no compute.
6. A refusal for too many requests says when to try again.

## Schedule and limits

It is read every hour by default, every 15 minutes at the shortest, and it is out of date after 6 hours. A read takes at most five minutes and 100,000 definitions. One definitions integration is on at a time, as [Connectors](../connectors.md) says.
