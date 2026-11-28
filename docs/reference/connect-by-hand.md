---
title: Connect an agent by hand
line: The MCP address, each agent's own steps, access keys for bots, and the limits on what an agent may send.
group: Reference
order: 3
reviewed: 2026-11-28
---

Add the MCP server to an agent yourself, or give a bot or a script its own way in. For a person's agent, the [prompt](../help/connect-an-agent.md) does all of this for you. What each tool takes and gives back is in [Agent tools](../help/tools.md).

## The address

The MCP server is at `/mcp` on the service's address, the setting `MCP_RESOURCE_URL`. With `docker compose up` it is `http://localhost:3000/mcp`.

Settings, Agents and access, shows the address of your workspace.

## A person's agent

Each agent has its own steps, the same as in Agents and access when you choose that agent, where they carry your workspace's address. Here they use the address that `docker compose up` serves. Each follows its maker's own help page, linked in its tab. The agent signs in as you, with no key to copy, as [Sign in as yourself](#sign-in-as-yourself) says.

<!-- tabs -->

### Claude Code

1. Run this in a terminal:

   ```sh
   claude mcp add --transport http footnote http://localhost:3000/mcp
   ```

2. Add this line to CLAUDE.md if the project has one, otherwise AGENTS.md, so it checks first:

   ```text
   Before you answer a question about a company metric, call get_context first and use what it returns.
   ```

3. In Claude Code, type `/mcp`, choose the server you added, and approve the connection in the browser that opens.

From [Claude Code's MCP page](https://code.claude.com/docs/en/mcp).

### Claude, the app

1. Copy the address, `http://localhost:3000/mcp`.
2. In Claude, on the web or in the desktop app, open Customize, then Connectors. Press + Add, then Add custom connector.
3. Give it a name, paste the address, and press Continue.
4. Keep Sign in now and the sign-in Claude recommends, press Add, and approve the connection in the browser.

Every Claude plan can add one, and the Free plan takes one custom connector. On a Team or Enterprise plan, an owner adds it under Organization settings, Connectors. Each person then presses Connect beside it under Customize, Connectors. Claude reaches the server from the internet, so a `localhost` address works only for Claude Code and the other agents on your own computer.

From [Claude's custom connectors page](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

### Cursor

Agents and access has an Add to Cursor link that does the first step for you.

1. Add this to `.cursor/mcp.json`:

   ```json
   { "mcpServers": { "footnote": { "url": "http://localhost:3000/mcp" } } }
   ```

2. Add this line to AGENTS.md, so it checks first:

   ```text
   Before you answer a question about a company metric, call get_context first and use what it returns.
   ```

3. In Cursor, open Customize, then MCPs, and follow its sign-in prompt to approve the connection in the browser.

From [Cursor's MCP page](https://cursor.com/docs/mcp).

### VS Code

Agents and access has an Install in VS Code link that does the first step for you.

1. Add this to `.mcp.json` in the folder you work in:

   ```json
   { "mcpServers": { "footnote": { "type": "http", "url": "http://localhost:3000/mcp" } } }
   ```

2. Add this line to AGENTS.md, so it checks first:

   ```text
   Before you answer a question about a company metric, call get_context first and use what it returns.
   ```

3. In the chat's server actions, press Authenticate, and approve the connection in the browser.

From [VS Code's MCP servers page](https://code.visualstudio.com/docs/agent-customization/mcp-servers).

### Codex

1. Run this in a terminal:

   ```sh
   codex mcp add footnote --url http://localhost:3000/mcp
   ```

2. Add this line to AGENTS.md, so it checks first:

   ```text
   Before you answer a question about a company metric, call get_context first and use what it returns.
   ```

3. Run `codex mcp login footnote`, and approve the connection in the browser it opens.

From [Codex's MCP page](https://developers.openai.com/codex/mcp).

### ChatGPT

1. Copy the address, `http://localhost:3000/mcp`.
2. In ChatGPT on the web, open Plugins. Press +, then Add custom MCP server.
3. Give it a name, paste the address under Connection, and choose OAuth.
4. Tick I understand and want to continue, press Create as a plugin, and approve the connection in the browser.

On a Business, Enterprise or Edu plan, an admin or owner adds it. Each person then connects it under Settings, Plugins. On Pro, ChatGPT can only read. OpenAI's help doesn't say whether Plus or Free can add one.

From [ChatGPT's custom MCP servers page](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt).

### Other agents

1. Copy the address, `http://localhost:3000/mcp`.
2. Add it where your agent lists its connectors or MCP servers, over HTTP.
3. Approve the connection in the browser when it asks. If the agent reads an instructions file, add the line from the other tabs to it.

<!-- /tabs -->

## Sign in as yourself

1. Most agents open the sign-in by themselves. In Claude Code, run `/mcp` and choose Authenticate.
2. Your browser opens. Sign in, read which app asks and what it may do, then choose Allow or Don't allow.
3. The browser goes back to the agent, and its tools work as you.

On a computer running the demo, sign-in means choosing a person from the demo's people.

The sign-in screen lists the scopes the agent asks for, all three unless it asks for fewer:

| Scope      | What it allows                                        |
| ---------- | ----------------------------------------------------- |
| `read`     | Read context: the published context items you can see |
| `feedback` | Report what is missing or wrong, after you say yes    |
| `propose`  | Suggest changes, in your name, after you say yes      |

An agent always reads what is published now, never drafts or comments. The request log keeps which family of app called and never who it acted for.

The agent renews its own access, so a connection lasts 30 days after sign-in, or until it goes 7 days unused. Then the agent asks you to sign in again. Whoever runs the service can change both: see [Agent sign-in settings](../agent-sign-in-settings.md).

> **Agents that cannot sign in.** An agent needs a client ID metadata document or dynamic client registration. One with neither uses an access key, as the next section says.

## A bot or a scheduled job

A job that runs on its own, with nobody there to approve a sign-in, uses an access key. Admins make them:

1. In Settings, Agents and access, open Tools and access keys.
2. Press Create an access key, give it a name, such as what the job does, then press Create and Copy. The key is shown once: keep it where the job keeps its secrets.
3. Give the job the MCP address, with the key as its bearer token:

   ```text
   Authorization: Bearer hak_...
   ```

A key reads published context and sends reports. It names no person, so it never sends a suggestion or writes a draft: a key can never have write_draft, read_draft or send_draft.

It shows in Connected agents by its name, with who made it and when it was last used. Rename it, or switch its tools off for a while, in its Details. A key has no end date, and it keeps working after the person who made it leaves, so delete it when the job ends. Deleting it ends it at once.

## On your own computer, with a dev token

Running the service from source with `npm run dev:server`, you can skip sign-in with a dev token:

```sh
claude mcp add --transport http footnote http://localhost:3000/mcp \
  --header "Authorization: Bearer $(npm run --silent token:dev)"
```

- A token lasts eight hours. Make a new one when it ends.
- `--client <label>` makes one for another client label, which works once an admin has added and enabled that label.
- The first run makes a signing key, `.footnote-dev-key.pem`, which git ignores.
- Production refuses dev tokens.

## What a request needs

| Rule            | What happens                                                                  |
| --------------- | ----------------------------------------------------------------------------- |
| Method          | POST to `/mcp`. `GET` and `DELETE` answer 405                                 |
| Bearer token    | Every request needs one                                                       |
| Host and origin | They must name this computer or the MCP address's own host. Others answer 403 |
| Batches         | An array of calls answers 400, so each call meets its own limits              |
| Sessions        | None. The server keeps nothing between calls                                  |

The server speaks the two latest revisions of the MCP protocol.

## Limits

Over a limit, the answer is 429 with `Retry-After` in seconds, and its text says how many seconds to wait.

| Limit                                   | Default a minute |
| --------------------------------------- | ---------------- |
| Calls by one person                     | 30               |
| Calls by one client label               | 120              |
| `get_context` calls by one client label | 120              |
| `report` calls by one client label      | 20               |
| Other messages by one person            | 120              |

Only tool calls count as calls. Starting a session and listing the tools are other messages, so an agent that opens many sessions at once still gets the tools.

Admins change these with the settings `limits.mcp_requests_per_minute` and `limits.mcp_rate_per_minute`, and a change applies at the next request: see [Administer the service](../administration.md#change-a-setting). Each instance counts on its own.
