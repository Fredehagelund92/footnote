---
title: Connect Claude Code to your dbt MetricFlow metrics, with checked context
sidebar:
  label: MetricFlow over MCP
line: Connect Claude Code to your dbt MetricFlow metrics over MCP and get checked context, from dbt parse to a first answer.
group: Get started
order: 5
reviewed: 2026-12-11
---

Connect Claude Code to Footnote over MCP, and it works with your dbt MetricFlow metrics. Then, before it answers a question about one of your dbt metrics, it reads what your team wrote down and checked about that metric: why it moved, what it leaves out, and who checked it.

Footnote reads the names of your metrics and dimensions from the semantic manifest dbt writes for its semantic layer. It never runs dbt, reads no rows and keeps no figures.

## What Claude Code gets

Ask Claude Code why revenue fell in Norway in October, and it calls `get_context` with the metric, the market and the dates. Footnote's reply starts with one of six [answer lines](help/answer-lines.md), such as Checked or Not found, then gives the context items that apply and one sentence to relay.

- **Checked** names who checked the item and when.
- **Not found** says nothing is written yet. When agents keep asking, the question comes back to the metric's owner as a card in their Inbox.

Footnote gives the reasons, not the figures. For the figures, keep a tool that queries your semantic layer, such as [dbt's own MCP server](https://docs.getdbt.com/docs/dbt-ai/about-mcp), whose Semantic Layer tools work with a dbt platform account. Claude Code can use both in one session.

## Before you start

- Docker Engine 25 or later with Compose v2: Docker Desktop, Colima or Docker on Linux.
- [Claude Code](https://code.claude.com/docs/en/mcp).
- A dbt project with semantic models and metrics, on dbt Core or dbt v2 (Fusion). [What it has been tried on](connectors/dbt-metricflow.md#what-it-has-been-tried-on) lists the versions.

> **Only for one computer.** These steps run Footnote with the sign-in of a computer of your own, where anyone who reaches it can sign in as anyone. Keep its ports on this computer. To run it for a team, see [Run in production](run-in-production.md).

## 1. Write the semantic manifest

In your dbt project:

```sh
dbt deps
dbt parse
```

`dbt parse` writes `target/semantic_manifest.json`. It needs your adapter installed, but reaches no warehouse. dbt v2 (Fusion) installs the packages itself, so it needs no `dbt deps`.

A domain is a part of the business with an owner, such as sales. To name the domain of a semantic model's metrics and dimensions, set `meta.domain` on it. Where `meta` goes depends on your YAML spec, and dbt drops it anywhere else, without saying so: see [Where meta goes](connectors/dbt-metricflow.md#where-meta-goes).

```yaml
# Latest spec: on the semantic model, not on the model.
models:
  - name: orders
    semantic_model:
      enabled: true
      config:
        meta:
          domain: sales
```

## 2. Start Footnote on it

Name the folder that holds the manifest, most often the project's `target`:

```sh
git clone https://github.com/Fredehagelund92/footnote.git
cd footnote
DBT_MANIFEST_DIR=/path/to/your/dbt/project/target docker compose up
```

The first start builds Footnote, which can take ten minutes. It is done when it says `Footnote is ready: open http://localhost:8080`. It reads the folder as its own dbt source, read only, and starts with no demo data.

On a Mac the folder must be one Docker shares: Docker Desktop shares only the folders under Settings, Resources, File sharing, and Colima shares your home folder unless told otherwise. If you tried the demo first, the start stops and says so: `docker compose down --volumes` deletes the demo's data, and then start again.

When the manifest is built in CI and not on this computer, start with `SEED_DEMO=off docker compose up` instead. Then connect it in Settings, Integrations, from an address, object storage or a Git repository, as [dbt MetricFlow](connectors/dbt-metricflow.md) says.

## 3. Publish the names

1. Open http://localhost:8080. The first time, the sign-in page asks your name, your email and what the workspace is called, and makes you its admin.
2. Open the Inbox. Set up your workspace lists four steps, and its first card holds a name for every metric and dimension the read found.
3. Check the names and press Publish all. Context can then apply to them, and agents can use them.

The card suggests a domain for the names: the one your `meta.domain` names, or one named for the semantic model most of them are in. Change it if you like. Published, the names go under it, and the domain is made with them, owned by you.

[Publish the names](help/set-up-your-workspace.md#publish-the-names) says what each part of the card does.

## 4. Write down one thing you know

Pick a metric and a change you can explain, such as a market that stopped selling for a month.

1. Open Context, then Write context.
2. Write a title with its date, and two or three sentences on what agents should know.
3. Under Applies to and When, name the metric, the value, such as Norway, and the dates.
4. Give a source anyone can open, and a Don't conclude line if people mix it up with something else.

In a domain you own it is published at once. [Write context](help/write-context.md) has every field.

## 5. Connect Claude Code

1. Add Footnote as an MCP server, over HTTP:

   ```sh
   claude mcp add --transport http footnote http://localhost:3000/mcp
   ```

2. Add this line to your project's CLAUDE.md, so Claude Code checks first:

   ```text
   Before you answer a question about a company metric, call get_context first and use what it returns.
   ```

3. In Claude Code, type `/mcp`, choose footnote, then Authenticate. Your browser opens Footnote: choose yourself and Allow.

The connection lasts 30 days, or until it goes 7 days unused. In Settings, Agents and access, Copy prompt gives one prompt that does all three steps for you, as [Connect an agent](help/connect-an-agent.md) shows.

## 6. Ask

Ask Claude Code about the metric, the value and the dates you wrote about. Footnote's reply starts with Checked and puts your context item first, and Claude Code can say who checked it.

Then ask about a metric nobody wrote about. The reply is Not found. On a workspace this new, that one question already comes back to its owner, you, as a card in the Inbox under [Nothing written yet](help/when-nothing-is-written-yet.md).

## Keep it up to date

Footnote reads the manifest again every hour. After a `dbt parse`, press Read again on the dbt source's page, in Settings, Integrations, to read it now. A new metric gets a name to publish in the Inbox. When a definition changes or goes, the context items that rely on it are marked for their owners to check, and agents hear that they may be out of date.

## Next

- [Cube over MCP](connect-an-agent-to-cube.md): the same steps for a Cube model.
- [Connect an agent](help/connect-an-agent.md): Claude, ChatGPT, Cursor and other agents.
- [dbt MetricFlow](connectors/dbt-metricflow.md): every place the manifest can live, and what a read does.
- [Agent tools](help/tools.md): what `get_context` takes and gives back.
