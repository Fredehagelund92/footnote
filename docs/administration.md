---
title: Administer the service
line: Change settings, read the history log, import items, export an edition and use the footnote command.
group: Configure
order: 5
reviewed: 2026-11-05
---

Change settings, read the history log, and move items in and out. Most of this is for admins, through the API under `/api/v1` or the `footnote` command. For how to call the API, see the [HTTP API overview](reference/http-api.md).

## Change a setting

`GET /settings` lists the current version of each limit, threshold, retention period, review time and model.

`PUT /settings/{key}` takes the version you read, the new value and a reason. A stale version answers 409, and a value the setting does not accept answers 422.

```json
{
  "version": 3,
  "value": { "person": 600, "ip": 300 },
  "reason": "A busy office behind one address"
}
```

A change applies at once, and the history log keeps it with who made it.

| Setting                          | What it limits                                |
| -------------------------------- | --------------------------------------------- |
| `limits.api_rate_per_minute`     | Requests to the API, by person and by address |
| `limits.mcp_requests_per_minute` | Agent calls, by person and by client label    |
| `limits.mcp_rate_per_minute`     | Agent calls to each tool                      |
| `limits.agent_drafts`            | Drafts one person's agents can save           |
| `limits.link_reads`              | Links people can read, failed reads too       |
| `limits.writing_help`            | How much one person can use writing help      |
| `limits.undo_seconds`            | How long a decision can be undone             |
| `privacy.min_count`              | The smallest count shown                      |
| `retention.delivery_days`        | How long what agents asked about is kept      |

## See what the host set

**Settings**, **Hosting** shows an Admin what the person who hosts the app set where it runs, read only: every setting of [Service settings](configuration.md), in its groups, with its value, whether it was set in a file or variable or is the default, and when a change applies (after a restart, or when the web app is built again).

A key, a token or a database address shows only Set or Not set. `FOOTNOTE_MODEL`, its judge and `CUBE_VIEWS_FILE` only start a value: the row says so, and an Admin's change of that value wins.

Nothing on Hosting changes in the app. To change a value, the host changes it where the app runs and restarts it. The API reads the same list with `GET /hosting`, for admins only.

## Links people paste

Draft from text opens the public page a pasted link points to. Three settings govern it, and Settings, Advanced changes the first two:

| Setting                  | What it does                                                    |
| ------------------------ | --------------------------------------------------------------- |
| `links.read_pages`       | On as installed. Off, people paste the page's text instead      |
| `links.never_read_hosts` | Hosts never read: a name with its subdomains, or an address     |
| `limits.link_reads`      | Reads a person may make in an hour and a day, and the workspace |

The limits are counted in the database, so every service process keeps the same ones. The count keeps who and when, never an address, for two days. What the reader refuses, and why it never uses a proxy, is in [Links people paste](run-in-production.md#links-people-paste).

## Shared chats

A person can share an Ask chat as a link: a copy of each turn's question, what Ask read, its answer line, its words and its sources, under their name. Only people signed in open it, and each source shows only to those who may read it. A link lasts 90 days, and its sender stops it from History.

`ask.share_chats` is on as installed, and Settings, Advanced, Shared chats turns it off. Off, no link is made and none opens, the ones already made too. A link pasted into another tool shows only "A chat from Footnote".

## Writing help

Writing help is a panel beside the editor, on a computer or tablet: a person says what happened or what to change, and an AI model changes the fields of their own draft, which they check. It cannot send or publish, it never sets the domain, the owner, who may read an item or its risk, and every field it writes passes the checks an agent's `write_draft` passes.

| Setting               | What it does                                                                       |
| --------------------- | ---------------------------------------------------------------------------------- |
| `writing_help.on`     | Off as installed, and on in the demo. Settings, Advanced, Writing help changes it  |
| `limits.writing_help` | Turns one person may take in 24 hours (40), and characters in one message (12,000) |

Turn it on only once your company approves the model provider for draft text. On, three things go to the model set for Ask (`models.assistant`), for that turn:

- the words of the person's own draft
- what they write to writing help
- the text of one page they link

Off, nothing of a draft leaves the service. It is there only with a real model (`MODELS=live`); with none, the switch changes nothing people see.

The turns are counted in the database with who and when, never a word, for 24 hours. Its model calls count under `limits.llm_feature_monthly_micros.writing_help` and the person's daily limit. Nothing of a chat is stored: the browser keeps it for the visit. The history of a draft names the person as the one who changed it and writing help as the writer.

## Switch a tool off for every agent

`POST /tools/{tool}` takes `{ enabled, reason }`. To do it for one agent, use [its Details](help/connect-an-agent.md#the-tools-each-agent-may-call).

## Set a policy for a client label

These have no screen in the web app. `GET /clients` lists the client labels, and `PUT /clients/{label}` adds or changes one:

| Field              | What it does                                         |
| ------------------ | ---------------------------------------------------- |
| `displayName`      | Its name                                             |
| `toolsAllowed`     | Its tools. Null means every tool that is switched on |
| `ratePerMinute`    | Its rate. Null means the default client rate         |
| `maxResponseBytes` | The largest reply, 1,000 to 100,000                  |
| `enabled`          | Whether it may call at all                           |
| `reason`           | Why, for the history log                             |

A label is never removed. Switch it off instead.

## Create a domain

`POST /areas` creates one with an `id` that never changes, its name, hue, review time in working days (1 to 30), owners and a reason. It is served from the start.

Owners and admins change a domain's `summary` and `description` with `PUT /areas/{id}/description`. Both operations need an `Idempotency-Key`.

To change who looks after a domain, use `/assignments/grant` and `/assignments/revoke`, which have no screen in the web app.

## Read the history log

Admins can read it. Reading or exporting it is not itself logged.

| Operation           | What it does                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GET /audit`        | Searches newest first, 50 at a time, by `action`, `actorId`, `areaId`, `subjectType`, `subjectId`, `from` and `to` |
| `GET /audit/export` | Writes JSON Lines, or CSV with `format=csv`, oldest first, up to 10,000 entries a call                             |
| `GET /audit/verify` | Checks the log's hash chain                                                                                        |

`action` takes a full name, such as `setting.changed`, or a prefix, such as `proposal`.

## Import items

`POST /imports` takes a YAML or JSON item file, up to 5,000 items. Nothing is ever published by an import: an import makes suggestions for owners to review.

- A dry run is the default, and changes nothing. Each entry gets the checks of the form.
- An entry with an `id` suggests a change to that item, and an entry equal to what is live proposes nothing.
- To apply, send `Idempotency-Key`. It makes suggestions only when no entry has an error and there are at most 500 to make.
- `submit: false` keeps them as drafts.

The [templates](templates) have an item file and a test question file to start from.

## Export an edition

`GET /editions/{label}/export` gives the edition as one document, for owners and admins: every served item with its digest, the vocabulary, the domains, and the digest it was sealed with.

An item the reader may not see is listed by id and digest only, so the edition's digest still checks. `footnote verify` recomputes every digest offline. An export reads back as an import.

## Read the item format

`GET /schema/item` publishes the JSON Schema of the item format. It needs no sign-in.

## The footnote command

`footnote` talks to the service and signs in as a person from the dev people file, so it works with the dev or demo sign-in and not with company sign-in.

`footnote db` and `footnote doctor` below need no service: they work on this computer only.

```sh
npm run footnote -- validate lessons.yaml                                     # no service needed
npm run footnote -- import lessons.yaml --as per_maria@example.test           # dry run
npm run footnote -- import lessons.yaml --apply --as per_maria@example.test   # suggestions, for review
npm run footnote -- draft item.yaml --as per_maria@example.test               # one draft
npm run footnote -- import-tests questions.yaml --as per_maria@example.test   # test questions, dry run
npm run footnote -- export --out edition.json --as per_maria@example.test     # the live edition
npm run footnote -- verify edition.json                                       # recompute the digests
npm run footnote -- audit --format csv --as per_ravi@example.test
```

| Option     | Setting           | Default                                                         |
| ---------- | ----------------- | --------------------------------------------------------------- |
| `--as`     | `FOOTNOTE_EMAIL`  | None                                                            |
| `--url`    | `FOOTNOTE_URL`    | `http://127.0.0.1:3000`                                         |
| `--origin` | `FOOTNOTE_ORIGIN` | The first of `FOOTNOTE_WEB_ORIGINS`, else the service's default |

`--json` prints the result as JSON, for scripts and coding agents. The exit status is 0 when done, 1 when the file has problems, the service refused or a check failed, and 2 for wrong usage.

### Check that it is ready

`footnote check` says an install is ready only once it has answered a real question. Through the address people open, it signs in as Ravi Kapoor, asks the README's question, _How did orders in Norway change in October 2026?_, and needs Checked with the customs rule first.

Then the address agents connect to must ask an agent to sign in, and name that same address. It prints each step with its time:

```text
ok    Service   http://localhost:8080 answers: the demo, with its people picker (0.1 s)
ok    Sign-in   signed in as Ravi Kapoor (0.0 s)
ok    Question  asked "How did orders in Norway change in October 2026?": Checked, the customs rule first (0.5 s)
ok    Agents    http://localhost:3000/mcp asks an agent to sign in (0.0 s)
Footnote is ready: open http://localhost:8080
```

A step that fails says what it got, the check stops there, and the exit status is 1. It needs the demo and its people picker. It calls no model, stores no question, and prints no token or secret. Its one write is the setup's "Ask was used" mark.

```sh
npm run footnote -- check                                                   # npm run dev:server
npm run footnote -- check http://localhost:8080 --mcp http://localhost:3000/mcp   # docker compose up
VERCEL_AUTOMATION_BYPASS_SECRET=<the bypass secret> npm run footnote -- check https://<address>   # a demo on Vercel
```

`docker compose up` runs it for you, in its `ready` service, and prints the same lines.

| Option      | Default                                       | What it is                                                                                  |
| ----------- | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `[url]`     | `--url`                                       | Where `/api/v1` answers: the web app, or the service                                        |
| `--origin`  | The url's own, else as for the other commands | The address people open, which the service takes changes from                               |
| `--mcp`     | `<url>/mcp`                                   | The agents' address, as the check reaches it                                                |
| `--agents`  | `--mcp`                                       | The agents' address as agents are given it, when the check reaches it by another            |
| `--if-demo` | Off                                           | On an install that is not the demo, check the rest and ask no question, in place of failing |

`VERCEL_AUTOMATION_BYPASS_SECRET`, when set, is sent with every request so the check gets past Vercel Authentication ([Vercel](vercel.md#vercel-authentication-stops-agents)). It is never printed.

### Run PostgreSQL for this checkout

`footnote db` runs a PostgreSQL 18 of the checkout's own, on macOS and Linux (Windows is not tested yet), with no Docker, Homebrew or shared database.

```sh
npm run footnote -- db start     # start it; the first time, download it and make the cluster
npm run footnote -- db status    # whether it runs, its port and its address
npm run footnote -- db stop      # stop it; the data is kept
npm run footnote -- db reset     # delete every database in it, after a yes; if it ran, start it again empty
```

```text
Started this checkout's PostgreSQL 18.6 on 127.0.0.1:55142 (process 68399) in 0.4 s.
Address: postgres://postgres@127.0.0.1:55142/postgres, its password in /Users/you/footnote/.footnote/dev/postgres.password
footnote db stop stops it.
```

- **The programs** are the npm packages `@embedded-postgres/<platform>`, at one pinned version: PostgreSQL 18.6, the version the image's database uses.
  - The first start downloads the package for this computer (128 MB on macOS, 24 MB on Linux) once, checks it against the registry's pinned digest, and unpacks it only when they match.
  - They are kept in the user's cache, outside the checkout: `~/Library/Caches/footnote` on macOS, `~/.cache/footnote` on Linux, or the folder `FOOTNOTE_CACHE_DIR` names.
- **The cluster** is the checkout's own, in `.footnote/dev/postgres`, which git ignores.
  - Each checkout and worktree has its own, and its own port, chosen on the first start and kept: `--port <port>` keeps another.
  - It listens on `127.0.0.1` only, with no Unix socket. Every sign-in needs a password.
  - The superuser is `postgres`. Its password is made at random with the cluster and kept in `.footnote/dev/postgres.password`, which only you can read, so no one else on this computer can connect.
  - The address `footnote db` prints leaves the password out. It is for development and the demo, never for real data.
- **It touches only what it started.**
  - A start records the server's process id, its start time and a marker on its command line. A stop signals only a process that still matches all three.
  - A start is recorded before the server runs. If one is cut short, the server is an orphan of this checkout, and `footnote db stop` stops it.
  - After a crash the next start or stop clears what was left.
  - A port another program holds is named and left alone, and so is a PostgreSQL that `footnote db` did not start.
- **Windows** is not tested yet. `footnote db` warns of it and goes on, with conservative process handling:
  - It follows the server by its process id, checked against the recorded start time and command, and never sends a signal.
  - It stops the server with `pg_ctl stop`, only after that check, and says so when it cannot prove a clean stop.
  - CI runs it on Windows in a leg that may fail without failing the build. Until that leg is green, `docker compose up` or WSL are the proven ways.

  What we saw on Windows: on GitHub's Windows runner the first start hung because `pg_ctl` kept its output open, so footnote now starts it with its output detached. After that, starting, the doctor, cleaning up after a crash and a clean stop all worked.

  Windows has no file modes like `0600`, so the password file is protected only by the folder's own Windows permissions. The Windows CI run is informational and does not block a merge.

`db status` exits with 1 when it is not running. `db reset` asks for a yes at a terminal. Without a terminal it needs `--yes`.

### Check this computer

`footnote doctor` checks, reading only, that this computer and checkout can run that PostgreSQL. It prints one line per check, and exits with 1 when one fails:

```text
ok    Node         26.0.0 (.nvmrc asks for 26)
ok    PostgreSQL   18.6, the pinned build, install marker matches the pinned build (/Users/you/Library/Caches/footnote/postgres/18.6.0-beta.19-darwin-arm64); footnote doctor --verify re-hashes every file
ok    Port         55142 on 127.0.0.1 is free
ok    Data folder  /Users/you/footnote/.footnote/dev/postgres can be written
ok    Database     not running: footnote db start starts it
ok    Disk         34.2 GB free
Every check passed.
```

Before the first `db start` the PostgreSQL line fails, because nothing is downloaded yet. When the database runs, the Database line connects to it.

- The default run is fast: it checks that the install marker matches the pinned build, and that the programs run.
- `footnote doctor --verify` also re-hashes every installed file against the digests the download recorded. It says "digest verified" only when all match; a missing, changed or added file fails the line with the file named.
- On Windows it adds a `warn` line, "Windows: not tested yet", which does not fail the run.
- The doctor downloads, starts and keeps nothing, and prints no secret.

### Run the proof

`footnote prove` is the one command that runs the service's own code on its database (`DATABASE_URL`) and model keys, rather than calling the service. It asks the same questions three ways and says in plain words which way got more right, as [Run the proof](prove.md) explains:

```sh
npm run footnote -- prove --questions my-questions.yaml                  # the scripted model, free
npm run footnote -- prove --questions my-questions.yaml --real --cap 5   # a real agent, after a yes
```
