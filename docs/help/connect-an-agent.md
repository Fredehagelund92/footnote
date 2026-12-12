---
title: Connect an agent
line: Connect Claude, ChatGPT, Cursor or another agent, and what approving does.
group: Agents
order: 2
minutes: 7
reviewed: 2026-11-30
open:
  label: Open Agents and access
  href: /settings/agents
does:
  paste-the-prompt: connect_agent
---

Connect the AI you already use, so it answers from your team's checked context: it reads what your team published before it answers a question about the numbers.

## Before you start

> **Anyone can connect their own.** Anyone signed in to the workspace can connect their own agent. In Agents and access, an admin sees every agent, and anyone else sees their own.

An agent reads only context an owner has published, never comments, and a draft only for the person it writes with: [Agents](agents.md).

Until you have connected one, Ask and Definitions show a quiet Connect your AI line with the logos of the agents it knows. Choose yours there and copy what it needs, the address or the prompt, and the line says when your agent has signed in. Its menu also opens every step. A workspace whose agents can't connect, such as the online trial, doesn't show it.

A job that runs on its own, with nobody there to approve a sign-in, does not use these steps. It uses an access key, which an admin makes in Agents and access, under Tools and access keys.

## Choose your agent

![Connect an agent in Agents and access: a choice of Claude, Claude Code, Cursor, ChatGPT and Other agents, with Claude chosen and its steps under it, and under them the line that says whether an agent is connected.](../images/docs/agents-light.webp)

Open **Settings**, then **Agents and access**, and choose your agent in Connect an agent. Each one's steps follow its maker's own help page: [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), [Claude Code](https://code.claude.com/docs/en/mcp), [Cursor](https://cursor.com/docs/mcp), [ChatGPT](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt), [VS Code](https://code.visualstudio.com/docs/agent-customization/mcp-servers) and [Codex](https://developers.openai.com/codex/mcp).

### Claude, on the web or the desktop

Claude takes the address as a custom connector, and the connector then works on the web and in the desktop app.

1. Copy the address.
2. In Claude, open Customize, then Connectors. Press + Add, then Add custom connector.
3. Give it a name, paste the address, and press Continue.
4. Keep Sign in now and the sign-in Claude recommends, press Add, and approve the connection in the browser.

Every Claude plan can add one, and the Free plan takes one custom connector. On a Team or Enterprise plan, an owner adds it under Organization settings, Connectors. Each person then presses Connect beside it under Customize, Connectors.

Claude's app has no instructions file. To have it check first in every chat of a Project, paste the line the steps give into the Project's instructions.

### ChatGPT

ChatGPT takes the address as a custom MCP server, which it calls a plugin, on the web.

1. Copy the address.
2. In ChatGPT, open Plugins. Press +, then Add custom MCP server.
3. Give it a name, paste the address under Connection, and choose OAuth.
4. Tick I understand and want to continue, press Create as a plugin, and approve the connection in the browser.

On a Business, Enterprise or Edu plan, an admin or owner adds it. Each person then connects it under Settings, Plugins. On Pro, ChatGPT can only read. OpenAI's help doesn't say whether Plus or Free can add one.

### Claude Code, Cursor and other agents

A coding agent takes one prompt and does the rest itself. Choose Claude Code, Cursor or Other agents.

1. Press **Copy prompt** and paste it into your agent.
2. Let the agent run it. It adds the connection, writes one line into the project's instructions file (CLAUDE.md if there is one, otherwise AGENTS.md), and tells you how to sign in. It never asks for a key.

Claude Code also has the one command to copy, and Cursor has **Add to Cursor**, which adds it in one click. Each one's own steps are under Prefer to do it by hand. Under Other agents they are for VS Code, with a link that installs it, for Codex, and for any agent that can add a server by its address.

To go from the tool where your metrics are defined to a first checked answer, step by step, see [MetricFlow over MCP](https://getfootnote.io/docs/connect-claude-code-to-dbt-metricflow/), for dbt's semantic models and Claude Code, or [the same steps for views in model files](https://getfootnote.io/docs/connect-an-agent-to-cube/).

## Paste the prompt

<!-- include prompt -->

```text title="The prompt, exactly as the app shows it"
Connect this agent to our team's checked context, so it checks it before it answers about company numbers.

1. Add a remote MCP server at https://footnote.example.com/mcp, over HTTP, in your own way of doing that. In Claude Code, run:

claude mcp add --transport http footnote https://footnote.example.com/mcp

2. Add this line to the instructions file this project uses: CLAUDE.md if it exists, otherwise AGENTS.md, which you can create:

Before you answer a question about a company metric, call get_context first and use what it returns.

3. Then tell me how to sign in. A browser window opens once, and I approve the connection there. Never ask me for a key or a token. Change nothing else.
```

<!-- /include -->

In technical terms, your workspace is a remote MCP server, over HTTP, that signs agents in through the browser (OAuth). Agents and access shows its address.

## Approve it once

![The screen that asks whether to let Claude Code use your workspace as you. It lists Read context, Report what is missing or wrong and Suggest changes, says it sees only what you can see, names who is signed in, and has Allow and Don't allow.](../images/docs/approve-light.webp)

Your browser opens a screen that names the agent and what it can do: read published context, and send a report or a suggestion after you say yes. Choose Allow. The page says Connected, with the agent's name and yours, and it joins Connected agents.

The agent stays connected for 30 days, or until it goes 7 days unused. Then it asks you to approve it again.

## If nothing signs in

### How long does the page wait?

The page looks every few seconds. After two minutes it shows what usually helps, and after ten it stops, with Keep waiting.

### What usually helps?

<!-- include checks -->

- Paste the prompt into your agent and press Enter.
- Say yes when the agent asks to run the command.
- Approve the connection in the browser, or ask your agent how to sign in.
- If it says the server already exists, ask it to remove the old one and try again.

<!-- /include -->

## The tools each agent may call

Connected agents lists every agent by its name, with who it works for and how many of its tools are on.

Open Details on a row to see each tool the agent can call, grouped by what it does: Read context, Tell the owner and Drafts. Each tool says On or Off, and the list says how many are on. While Send a draft is on, it is marked, since it sends drafts for the person. What each tool does, takes and gives back is in [Agent tools](tools.md).

An agent publishes only where an owner lets it [publish without review](publish-without-review.md), and Details shows where, with Turn off. Details also lists the suggestions it sent lately.

Admins switch each tool on or off for each agent in Details. A switch acts at the agent's next request, and it never lets an agent do more than the person allowed when they connected it: a tool they didn't allow can't be switched on.

A tool switched off for every agent in Tools and access keys shows as off in each agent's Details, can't be switched on there, and is not counted in the agent's row.

An agent with every tool off gets nothing. Every change is in the history log, with who made it.

A suggestion an agent sends names it in the Inbox and the review, as "Claude Code, with Kofi's OK".

> **Disconnecting.** **Disconnect** your own agent from Connected agents; an admin can disconnect any, and the history log keeps it. It signs out at once, and it can be connected again. Removing a person from the workspace disconnects their agents in the same step.
