---
title: The Cube connector
line: Reading definitions from Cube model files, in a Git repository or a folder on the server.
group: Connectors
order: 2
reviewed: 2026-11-05
---

Read metrics and dimensions from Cube model files, in a Git repository or a folder on the server. A read needs no running Cube server, no database and no warehouse access, and it never stores SQL or a calculation.

To go from a Cube model to an agent's first checked answer on one computer, follow [Cube over MCP](../connect-an-agent-to-cube.md).

## What your model needs

1. A folder of **YAML** model files. JavaScript, Python and Jinja templates are skipped, and a symbolic link is never followed.
2. It compiles with Cube **1.8.27**, the version the connector is pinned to.
3. At least one **public view** or public cube. Only public members are listed.

Recommended in the model:

| Key             | Where              | What it does                                                                  |
| --------------- | ------------------ | ----------------------------------------------------------------------------- |
| `title`         | Each public member | Its name on screen                                                            |
| `description`   | Each public member | What it means                                                                 |
| `meta.domain`   | Each view          | Its domain, exactly as a domain id. A member's own `meta.domain` overrides it |
| `meta.synonyms` | A member           | A list of other names people use, such as `[geo, market]`, each for one term  |

## Connect a model in Git

An admin adds it in Settings, Integrations:

| Field                   | What it is                                                                       |
| ----------------------- | -------------------------------------------------------------------------------- |
| Repository              | The https address of the repository, without credentials                         |
| Branch, tag or commit   | What is read. A tag or a commit holds still, and a branch moves with each change |
| Model folder            | The folder of model files in the repository. Empty for the top                   |
| Read-only token         | Kept in the secret store. Empty for a public repository                          |
| User name for the token | Sent with the token, `x-access-token` when empty. Most hosts accept any          |
| Model folder address    | The folder in the host's web view, for links to each model file                  |
| Domain names            | Each `meta.domain` value and the domain it means, when the two differ            |

**Test connection** reaches the repository, counts the model files, then reads the model once and keeps nothing. Under Connection, on Cube's page, it tests Cube as it is saved, with the views it reads looked for in the model and each file a read skips named.

Each read fetches one commit and removes it afterwards. See [how Git is reached](security.md#git).

A domain name applies before a domain is checked. With the line `paid_media → area_paid_media`, a view whose `meta.domain` is `paid_media` has the domain `area_paid_media`. A name without a line stays as the model says it.

## Read a model on the server

Whoever runs the service sets these, and Integrations shows them read only:

With `CUBE_MODEL_DIR` unset, Cube's page in Integrations says the server is not reading a folder, and that the person who hosts the app sets it. There is no form to fill. An admin still chooses the views it reads and the domain of each once a folder is set.

| Setting                     | What it does                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `CUBE_MODEL_DIR`            | The folder to read. Unset, the service reads two invented definitions                                                          |
| `FOOTNOTE_DOMAIN_OVERRIDES` | A JSON file outside the model folder: view to domain, for views the model names no domain for                                  |
| `CUBE_RENAMES_FILE`         | A JSON file of renamed members, old id to new id                                                                               |
| `CUBE_VIEWS_FILE`           | A JSON file of the views to read, until an admin chooses them in the app. See [the views it reads](#choose-the-views-it-reads) |

To read a folder now, without changing it:

```sh
CUBE_MODEL_DIR=/path/to/cube/model npm run connectors:sync
```

The command reads `.env.local`, prints what it found and flagged, and exits with 1 on a failed read.

In the app, **Test connection** on Cube's page reads the folder as it is set, and keeps nothing: a server folder has no other test there.

### Domain overrides

```json
{ "sales_analytics": "finance", "campaign_analytics": "paid_media" }
```

Keys are exact public view or cube names. A valid `meta.domain` in the model wins over this file. A value that is not a domain id is reported, and a domain is never created.

### Renames

```json
{ "cube:growth_analytics.revenue": "cube:expansion_analytics.revenue" }
```

A rename is used only when the old member is gone and the new one is there. Any other entry is reported. Items that rely on the old member are flagged, with the new id named.

## Choose the views it reads

Every public view and public cube is read until you keep a list of the views to read. A model with many views can be narrowed to the few your team uses.

- **In the app.** On Cube's page in Integrations, press **Choose views** under What it reads, then pick **Only the views you choose**. Search the views the model has, each with its metrics and dimensions, and tick the ones to read. This works for a model folder on the server too.
- **On the server.** Set `CUBE_VIEWS_FILE` to a JSON file that lists them. It is the list until an admin chooses the views in the app, and is not read after that:

```json
["orders", "revenue"]
```

| The list            | What is read                                                     |
| ------------------- | ---------------------------------------------------------------- |
| None, or Every view | Every public view and cube, and a view the model adds later      |
| Some views          | Those views only. A view the model adds later waits to be listed |
| Empty, `[]`         | Nothing, and the read says so                                    |

Name a view as the model names it. A public cube is read only when it is listed by its own name. Cube still compiles the whole model, since a view needs the cubes it includes, but only the members of the listed views become definitions: a cube that two listed views include is read through each of them, so taking one of the views out keeps the other's members.

The list applies everywhere the definitions do: the names waiting in the Inbox, Definitions and Ask. A listed view the model does not have is named in the read (`group_not_found`), and the other views are read.

Taking a view out of the list marks its definitions missing at the next read. Each item that relies on one is marked **Needs a recheck** for its owners, and nothing is unpublished or deleted.

Before you save, the app names the views left out and those items, and Save waits until you say you have seen them. Listing the view again clears the marks, and it keeps the domain it was mapped to.

A view the list leaves out is a choice, not a warning: the source's page counts the views not selected. A view the model adds later is not read until it is chosen. The admins get one card in the Inbox, **New views not chosen**, which opens Choose.

The server's file is read at each read. A file that is not a JSON list of names, each once, fails the read rather than reading every view.

## A metric per currency

Model a currency, a sales channel or a region as a dimension, not as a measure for each one: [Variants: a dimension, not a metric each](../help/metric-variants.md) says why. Keep one measure, and let the question filter by the dimension:

```yaml
cubes:
  - name: orders
    measures:
      - name: revenue
        type: sum
        sql: amount
    dimensions:
      - name: currency_code
        type: string
        sql: currency_code
```

When a reader picks the currency an amount is shown in, a `switch` dimension and a `case` measure (Cube 1.7 and later) keep that one measure too:

```yaml
dimensions:
  - name: currency
    type: switch
    values: [EUR, USD]
measures:
  - name: amount
    multi_stage: true
    type: number
    case:
      switch: '{CUBE.currency}'
      when:
        - value: USD
          sql: '{CUBE.amount_usd}'
      else:
        sql: '{CUBE.amount_eur}'
```

A model that a Jinja loop fills with a measure for each currency is skipped, as every Jinja file is. When most of a model's measures look like variants of a few, **Test connection** says so before any name is published.

When you keep a measure for each currency, a measure can say which family it is a variant of, under `meta.footnote`. Each view that takes the measures has the family: [Declare a family in your tool](../help/metric-variants.md#declare-a-family-in-your-tool) says how.

```yaml
measures:
  - name: revenue_eur
    type: sum
    sql: amount_eur
    meta:
      footnote:
        family: revenue
        by:
          currency: EUR
```

A measure whose `sql` is column arithmetic names the columns it reads and the measures it takes, which Footnote reads only to find families. A USD measure that reads the EUR one's column and a rate, such as `{CUBE}.amount_eur * {CUBE}.exchange_rate_usd`, is converted from it, and the EUR words then speak for the family.

The names inside `NULLIF`, `COALESCE`, `ROUND` and `CAST` count, so a ratio guarded against dividing by zero reads both of its measures.

Any other function, a keyword or a text literal in the `sql` says nothing, nor does a measure that takes a dimension or a member the view leaves out. Only the names are kept, never the `sql`.

## Links to model files

Set the model folder's address to link each view to its file. On the Cube source's page, set **Model folder address**, for example:

```text
https://github.com/acme/analytics/blob/main/model
```

The service never calls the Git host: it only builds the address. Moving a member to another file flags nothing. Without an address, a definition's page has no **Open in source**.

## Limits

| Limit                     | Value                                                |
| ------------------------- | ---------------------------------------------------- |
| One file                  | 2 MB                                                 |
| All the files             | 20 MB                                                |
| Files in the model folder | 1,000                                                |
| Compile time              | 120 seconds, set with `CUBE_COMPILE_TIMEOUT_SECONDS` |
| Compile memory            | 1,024 MB, set with `CUBE_COMPILE_MEMORY_MB`          |

A model of 10,000 members takes about 45 seconds. An empty or unreadable model folder fails the read rather than removing definitions.

## Warnings

| Code               | What it means                               |
| ------------------ | ------------------------------------------- |
| `missing_domain`   | A public view or cube names no domain       |
| `invalid_domain`   | A domain is not a domain id                 |
| `invalid_rename`   | A rename does not apply                     |
| `unsupported_file` | A file is not YAML                          |
| `unreadable_file`  | A link, a file over the limit or not text   |
| `folder_missing`   | The model folder is not there               |
| `too_many_records` | The folder holds too many files             |
| `group_not_found`  | A listed view is not in the model           |
| `no_groups_chosen` | The list of views is empty: nothing is read |
