---
title: Connect an AI agent to your Cube semantic layer, with checked context
sidebar:
  label: Cube over MCP
line: Connect an AI agent to your Cube semantic layer over MCP and get checked context, from model files to a first answer.
group: Get started
order: 6
reviewed: 2026-12-11
---

Connect Claude Code, Cursor or another AI agent to your Cube semantic layer through Footnote's MCP server. Then, before it answers a question about one of your Cube metrics, it reads what your team wrote down and checked about that metric: why it moved, what it leaves out, and who checked it.

Footnote reads the names of your measures and dimensions from your Cube model. It needs no running Cube server, reads no rows and keeps no figures.

## What your agent gets

Ask your agent why orders fell in Norway in October, and it calls `get_context` with the metric, the market and the dates. Footnote's reply starts with one of six [answer lines](help/answer-lines.md), such as Checked or Not found, then gives the context items that apply and one sentence to relay.

- **Checked** names who checked the item and when.
- **Not found** says nothing is written yet. When agents keep asking, the question comes back to the metric's owner as a card in their Inbox.

Footnote gives the reasons, not the figures. For the figures, keep a tool that queries Cube, such as [Cube's own MCP server](https://docs.cube.dev/docs/integrations/mcp-server), which comes with Cube Cloud. An agent can use both in one session.

## Before you start

- Docker Engine 25 or later with Compose v2: Docker Desktop, Colima or Docker on Linux.
- An agent that adds an MCP server by its address, such as [Claude Code](https://code.claude.com/docs/en/mcp).
- A Cube model in YAML files, with at least one public view, that compiles with Cube 1.8.27. Or a Cube Cloud deployment.

> **Only for one computer.** These steps run Footnote with the sign-in of a computer of your own, where anyone who reaches it can sign in as anyone. Keep its ports on this computer. To run it for a team, see [Run in production](run-in-production.md).

## 1. Get the model ready

Footnote reads only YAML model files: JavaScript, Python and Jinja files are skipped. It lists the members of public views and public cubes. Give each public member a `title` and a `description`, which agents read as its meaning.

A domain is a part of the business with an owner, such as sales. To name the domain of a view's members, set `meta.domain` on the view. Other names people use for a member, such as market for country, go in its `meta.synonyms`.

```yaml
# A view over the cube order_facts, in the domain sales.
views:
  - name: orders
    meta:
      domain: sales
    cubes:
      - join_path: order_facts
        includes: '*'
```

[What your model needs](connectors/cube.md#what-your-model-needs) lists each key and where it goes.

## 2. Start Footnote on it

Name the folder that holds the model files:

```sh
git clone https://github.com/Fredehagelund92/footnote.git
cd footnote
CUBE_MODEL_DIR=/path/to/your/cube/model docker compose up
```

The first start builds Footnote, which can take ten minutes. It is done when it says `Footnote is ready: open http://localhost:8080`. It reads the folder read only and starts with no demo data.

On a Mac the folder must be one Docker shares: Docker Desktop shares only the folders under Settings, Resources, File sharing, and Colima shares your home folder unless told otherwise. If you tried the demo first, the start stops and says so: `docker compose down --volumes` deletes the demo's data, and then start again.

When the model is in a Git repository or in Cube Cloud, start with `SEED_DEMO=off docker compose up` instead. Then connect it in Settings, Integrations: [the Cube connector](connectors/cube.md#connect-a-model-in-git) reads a repository, and [Cube Cloud](connectors/cube-cloud.md) reads a deployment through its APIs.

## 3. Publish the names

1. Open http://localhost:8080. The first time, the sign-in page asks your name, your email and what the workspace is called, and makes you its admin.
2. Open the Inbox. Set up your workspace lists four steps, and its first card holds a name for every measure and dimension the read found.
3. Check the names and press Publish all. Context can then apply to them, and agents can use them.

The card suggests a domain for the names: the one your `meta.domain` names, or one named for the view most of them are in. Change it if you like. Published, the names go under it, and the domain is made with them, owned by you.

[Publish the names](help/set-up-your-workspace.md#publish-the-names) says what each part of the card does. A model with many views can be narrowed to the ones your team uses: [Choose the views it reads](connectors/cube.md#choose-the-views-it-reads).

## 4. Write down one thing you know

Pick a metric and a change you can explain, such as a market that stopped selling for a month.

1. Open Context, then Write context.
2. Write a title with its date, and two or three sentences on what agents should know.
3. Under Applies to and When, name the metric, the value, such as Norway, and the dates.
4. Give a source anyone can open, and a Don't conclude line if people mix it up with something else.

In a domain you own it is published at once. [Write context](help/write-context.md) has every field.

## 5. Connect your agent

Each agent has its own steps. Claude Code's are here; [Connect by hand](reference/connect-by-hand.md#a-persons-agent) has Cursor, VS Code, Codex, ChatGPT and others, and each of them ends the same way.

1. Add Footnote as an MCP server, over HTTP:

   ```sh
   claude mcp add --transport http footnote http://localhost:3000/mcp
   ```

2. Add this line to your project's CLAUDE.md, or AGENTS.md for other agents, so the agent checks first:

   ```text
   Before you answer a question about a company metric, call get_context first and use what it returns.
   ```

3. In Claude Code, type `/mcp`, choose footnote, then Authenticate. Your browser opens Footnote: choose yourself and Allow.

The connection lasts 30 days, or until it goes 7 days unused. In Settings, Agents and access, Copy prompt gives one prompt that does all three steps for you, as [Connect an agent](help/connect-an-agent.md) shows.

## 6. Ask

Ask your agent about the metric, the value and the dates you wrote about. Footnote's reply starts with Checked and puts your context item first, and the agent can say who checked it.

Then ask about a metric nobody wrote about. The reply is Not found. On a workspace this new, that one question already comes back to its owner, you, as a card in the Inbox under [Nothing written yet](help/when-nothing-is-written-yet.md).

## Keep it up to date

Footnote reads the model again every hour, and Read again on the Cube source's page, in Settings, Integrations, reads it now. A new member gets a name to publish in the Inbox. When a definition changes or goes, the context items that rely on it are marked for their owners to check, and agents hear that they may be out of date.

## Next

- [MetricFlow over MCP](connect-claude-code-to-dbt-metricflow.md): the same steps for a dbt project.
- [Connect an agent](help/connect-an-agent.md): Claude, ChatGPT, Cursor and other agents.
- [The Cube connector](connectors/cube.md): model files in Git or on the server, renames, and limits.
- [Agent tools](help/tools.md): what `get_context` takes and gives back.
