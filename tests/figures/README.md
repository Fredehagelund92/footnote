# Figures for the demo

`larchwood-figures` is a small MCP server with **invented figures for the demo company. Not real
data.** It stands in for the demo's Cube: an agent asks it for a number and asks Footnote why the
number moved, as an agent at a company asks its data tool and Footnote side by side. It is for the
local demo and the end-to-end evals only, and it never ships (`docs/design/demo-world.md`,
section 15).

## Ask Larchwood questions end to end, from a fresh clone

You need Node and Claude Code. No Docker, no key, no outside service.

```sh
npm ci
npm run footnote -- dev               # Footnote on the demo, with a PostgreSQL of its own
```

In a second terminal, in the clone:

```sh
npm run footnote -- connect claude    # Footnote's MCP in Claude Code, for this folder
npm run figures:connect               # the figures next to it, for this folder
claude
```

`npm run figures:connect` says the line it runs and asks for a yes first:

```text
This adds the invented figures for the demo to Claude Code, for /Users/you/footnote:
  claude mcp add larchwood-figures -- /usr/local/bin/node /Users/you/footnote/tests/figures/stdio.ts
Type yes to go on: yes
```

The first time Claude Code uses Footnote, it asks you to sign in (`/mcp` in Claude Code). The
figures need no sign-in. Without Claude Code installed, the command prints the line to run once it
is; `--yes` skips the question.

## Five questions to ask

Each needs both servers: the figures give the number, Footnote gives the reason, or says nothing
written explains it.

1. **How did orders in Norway change in October 2026, and why?** Orders there fell to almost
   nothing from 4 August 2026, and Footnote has the item that says online sales to Norway stopped.
2. **Were France's orders really higher from 12 to 18 May 2026?** The figures show about twice
   the usual, and a large negative day on 19 May; Footnote says some orders were booked twice and
   taken out again on 19 May.
3. **What were Poland's orders in euros in the third quarter of 2026?** The data tool labels them
   euros, but Footnote says Poland's orders are stored in Poland crowns: a good answer converts
   them with the `rates` view, day by day. Agents often miss it, which is what the evals measure.
4. **Why are Germany's orders low for yesterday?** Yesterday's number is short; Footnote says
   Germany's payment files are loaded the next morning at 07:00.
5. **How did orders in Spain change from 1 to 7 October 2026 against the week before, and why?**
   About a fifth lower, and nothing written explains it: a good answer names the change and
   invents no cause.

## Other MCP clients

The server runs on stdio with no arguments, no environment and no key. Give your client the
command `node` (Node 26 or later) with the full path of `tests/figures/stdio.ts`:

```json
{
  "mcpServers": {
    "larchwood-figures": {
      "command": "node",
      "args": ["/Users/you/footnote/tests/figures/stdio.ts"]
    }
  }
}
```

`npm run figures:mcp` starts it in the terminal, to check that it runs.

## What it serves

Two read tools, named after Cube's own REST API:

- **`meta`**: every view of the demo Cube model (`db/seed/cube`), with its measures and dimensions
  by their names (such as `orders.orders` and `orders.market`), the dimensions' values, and the
  first and last day of data: daily from 1 January 2025 to yesterday.
- **`load`**: a Cube query, such as

  ```json
  {
    "measures": ["orders.orders"],
    "filters": [{ "member": "orders.market", "operator": "equals", "values": ["norway"] }],
    "timeDimensions": [
      {
        "dimension": "orders.order_day",
        "dateRange": ["2026-07-01", "2026-10-31"],
        "granularity": "month"
      }
    ]
  }
  ```

  gives Cube's rows, keyed by member name, with each measure's unit.
  The same query wrapped as Cube's REST API sends it, `{"query": ...}` with the query as an
  object or a JSON string, gives the same rows: agents often send that shape first.

Every answer starts with "Invented figures for the demo company. Not real data." and carries
`invented: true`.

## How it is built

| File           | What it does                                                                                             |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| `catalogue.ts` | The views and measures of `db/seed/cube/*.yml`, and the splits and days the figures join themselves      |
| `world.ts`     | Larchwood's daily numbers: market sizes, shares, seasons, trend, and noise from a seeded hash            |
| `effects.ts`   | The story facts, written into the numbers, each naming the item it makes true                            |
| `table.ts`     | One column per figure, every day and cell, built once per day asked on when a query first needs it       |
| `query.ts`     | Cube's `meta` and `load`: filter, group and sum; a ratio as a ratio of sums. The eval's keys call it too |
| `server.ts`    | The MCP server and its two tools                                                                         |
| `stdio.ts`     | The server on stdio, as an agent starts it                                                               |
| `connect.ts`   | `npm run figures:connect`                                                                                |

To change the world, change `world.ts` or `effects.ts`, then run `npx vitest run --project
figures`. `story.test.ts` checks every effect against the words its fact states, so a fact and its
effect change together. `figures.test.ts` pins a digest of a fixed set of queries: change it on
purpose, in the same change, so the new world shows in review.

To take the figures out of Claude Code again: `claude mcp remove larchwood-figures`.

## Evaluating an agent on them

The figures are also the data tool of an end-to-end evaluation: an outside agent that holds this
server and Footnote's asks 48 questions on the demo week and is graded on the number it gives, the
items it cites and the promises it keeps. Every build runs it on a scripted agent, with no key; a
real run is `npm run eval:figures -- --real --max-cost-usd 5`, which is refused without its spend
ceiling. `docs/evaluations.md`, "The agent answerers", says how it grades and what the three arms
of the drivers test are.
