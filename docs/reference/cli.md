---
title: The footnote command
line: Every footnote command in one place, with what it does, an example to copy and its exit status.
group: Reference
order: 1
reviewed: 2026-12-04
---

`footnote` is the command-line tool. It checks that Footnote is ready, checks item files, imports and exports through the service, and runs the proof. It is built for people and for coding agents: every command can print JSON.

## Run it

Run it from a clone of the repository, with Node 26, after `npm ci`:

```sh
npm run footnote -- --help
```

The `--` hands everything after it to `footnote`, not to npm. It reads `.env.local` in the clone when there is one, so it finds the same service and database as `npm run dev:server`.

## Every command

| Command                                               | What it does                                                        | What it needs                |
| ----------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------- |
| [`check`](#footnote-check)                            | Says whether Footnote is ready, by asking it a real question        | A running demo               |
| [`validate`](#footnote-validate)                      | Checks an item file before you import it                            | Nothing                      |
| [`schema`](#footnote-schema)                          | Prints the JSON Schema of the item format                           | Nothing                      |
| [`import`](#footnote-import)                          | Checks a file of items against what is live, then makes suggestions | The service, and a person    |
| [`draft`](#footnote-draft)                            | Saves one item as a draft suggestion                                | The service, and a person    |
| [`import-tests`](#footnote-import-tests)              | Checks a file of test questions, then saves them                    | The service, and a person    |
| [`export`](#footnote-export)                          | Writes an edition as one JSON file                                  | The service, and a person    |
| [`verify`](#footnote-verify)                          | Checks an exported edition's digests, offline                       | Nothing                      |
| [`audit`](#footnote-audit)                            | Exports the history log                                             | The service, and an admin    |
| [`invite`](#footnote-invite)                          | Invites someone and prints the link to send them                    | The database owner's address |
| [`prove`](#footnote-prove)                            | Asks the same questions three ways and says which got more right    | The database, and model keys |
| [`dev`](#footnote-dev)                                | Runs the demo from this clone, checked with a real question         | Nothing else on the computer |
| [`status`, `logs`, `down`, `reset`](#footnote-dev)    | Say what `dev` runs, print its output, stop it, start the demo over | Nothing else on the computer |
| [`connect claude`](#footnote-connect-claude)          | Adds the address agents connect to of `dev` to Claude Code          | `dev` run once, Claude Code  |
| [`db` and `doctor`](#footnote-db-and-footnote-doctor) | Runs this clone's own PostgreSQL 18, and checks the computer for it | Nothing else on the computer |

A digest is a short fingerprint of some content: when the content changes, so does its digest.

## Exit status

Every command ends with one of three numbers, so a script can tell what happened:

| Status | Meaning                                                                                 |
| ------ | --------------------------------------------------------------------------------------- |
| `0`    | Done                                                                                    |
| `1`    | Problems found: a file has errors, the service refused, or a step of a check failed     |
| `2`    | Wrong usage, such as an unknown command or a missing file name. The help is printed too |

`prove` also ends with `2` when a run stops part way, such as after Ctrl+C.

## Sign in and choose a service

The commands that use the service sign in as a person from the people picker's list, so they work on the demo and on a service started from source. They do not work with company sign-in.

| Option     | Setting           | Default                                                         |
| ---------- | ----------------- | --------------------------------------------------------------- |
| `--as`     | `FOOTNOTE_EMAIL`  | None: say who you are                                           |
| `--url`    | `FOOTNOTE_URL`    | `http://127.0.0.1:3000`, the service started from source        |
| `--origin` | `FOOTNOTE_ORIGIN` | The first of `FOOTNOTE_WEB_ORIGINS`, else the service's default |

In the demo, `per_maria@example.test` writes and suggests, `per_jon@example.test` owns Sales, and `per_ravi@example.test` is the admin. The origin is the web address the service takes changes from, as it would from a browser.

Every command also takes these:

| Option         | What it does                                      |
| -------------- | ------------------------------------------------- |
| `--json`       | Prints the result as JSON, for scripts and agents |
| `--out <file>` | Writes the result to a file instead of the screen |
| `--help`       | Prints every command and option                   |

## `footnote check`

Says Footnote is ready only once it has answered a real question. Through the address people open, it signs in as Ravi Kapoor and asks _How did orders in Norway change in October 2026?_ The answer must be Checked, with the customs rule first.

Then the address agents connect to must ask an agent to sign in, and name that same address. It prints each step with its time:

```text
ok    Service   http://localhost:8080 answers: the demo, with its people picker (0.1 s)
ok    Sign-in   signed in as Ravi Kapoor (0.0 s)
ok    Question  asked "How did orders in Norway change in October 2026?": Checked, the customs rule first (0.5 s)
ok    Agents    http://localhost:3000/mcp asks an agent to sign in (0.0 s)
Footnote is ready: open http://localhost:8080
```

```sh
npm run footnote -- check http://localhost:8080 --mcp http://localhost:3000/mcp   # docker compose up
npm run footnote -- check                                                         # from source
```

`docker compose up` runs it for you, in its `ready` service, and prints the same lines.

A step that fails says what it got, the check stops there, and the exit status is 1. It needs the demo and its people picker.

Ask answers with the install's models: the scripted ones call nothing outside, and with real models a key the provider refuses fails the Question step, with Ask's own reason. It stores no question and prints no token or secret. Its one write is the setup's "Ask was used" mark.

| Option      | Default                                       | What it is                                                                                   |
| ----------- | --------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `[url]`     | `--url`                                       | Where the API answers: the web app, or the service                                           |
| `--origin`  | The url's own, else as for the other commands | The address people open, which the service takes changes from                                |
| `--mcp`     | `<url>/mcp`                                   | The agents' address, as the check reaches it                                                 |
| `--agents`  | `--mcp`                                       | The agents' address as agents are given it, when the check reaches it by another             |
| `--if-demo` | Off                                           | On a workspace that is not the demo, check the rest and ask no question, in place of failing |

## `footnote validate`

Checks an item file, YAML or JSON, with no service: its format, the syntax of its mentions, its rows, and text that looks like a secret or personal data. What needs the live edition, such as each item's domain and the words it mentions, is checked by `import`.

```sh
npm run footnote -- validate lessons.yaml
```

An item file is a list of items, or an object with an `items` list. An item with an `id` suggests a change to that published item; without one, it is a new item. The [templates](../templates/) have an item file to start from.

## `footnote schema`

Prints the JSON Schema of the item format, mentions included, for an editor or an agent that writes item files.

```sh
npm run footnote -- schema --out item.schema.json
```

## `footnote import`

Checks every item in a file against the live edition, and changes nothing. With `--apply` it makes the suggestions, all or none, and sends them for review. With `--apply --drafts` they stay drafts.

```sh
npm run footnote -- import lessons.yaml --as per_maria@example.test           # a dry run
npm run footnote -- import lessons.yaml --apply --as per_maria@example.test   # suggestions, for review
```

Nothing is ever published by an import: an owner reviews each suggestion. [Import items](../administration.md#import-items) has the limits.

## `footnote draft`

Saves one item as a draft suggestion. With `--submit` it goes for review at once.

```sh
npm run footnote -- draft item.yaml --as per_maria@example.test
```

## `footnote import-tests`

Checks a file of test questions, YAML or JSON, and changes nothing. With `--apply` it saves them, all or none: new questions are added, and changed ones replace the old. Owners and their deputies keep the test questions of their domains, and admins keep them all.

```sh
npm run footnote -- import-tests questions.yaml --as per_ravi@example.test           # a dry run
npm run footnote -- import-tests questions.yaml --apply --as per_ravi@example.test   # saves them
```

A test question file is a list of questions, or an object with a `questions` list. The [templates](../templates/) have one, about two of the demo's domains.

## `footnote export`

Writes the live edition, or the one you name by its label, as one JSON file: every item with its digest, the vocabulary and the domains. For owners, their deputies and admins.

```sh
npm run footnote -- export --out edition.json --as per_jon@example.test
```

An export reads back as an import.

## `footnote verify`

Recomputes every digest of an exported edition, with no service. It ends with 1 when any digest differs, so the file was changed after it was exported.

```sh
npm run footnote -- verify edition.json
```

## `footnote audit`

Exports the history log, for admins: every change, who made it and when. It ends with 1 when the log's chain of hashes breaks, which means an entry was changed or removed.

```sh
npm run footnote -- audit --format csv --out history.csv --as per_ravi@example.test
```

| Option              | What it does                                                     |
| ------------------- | ---------------------------------------------------------------- |
| `--format`          | `jsonl`, one JSON object a line (the default), or `csv`          |
| `--from` and `--to` | Only the days between, each as year, month and day: `YYYY-MM-DD` |
| `--action`          | Only one kind of change, such as `setting.changed`               |
| `--request`         | Only what one request did, by the id its log lines carry         |

## `footnote invite`

Invites someone and prints the link to send them. It writes to the database directly, so it needs the database owner's address in `DATABASE_URL_MIGRATE`. This is how the first admin gets in when people sign in with your company's provider.

```sh
DATABASE_URL_MIGRATE='<the owner's address>' npm run footnote -- invite ada@example.com --admin
```

`--admin` makes them an admin. `--domain <id>`, once for each domain, makes them its owner. It ends with 1 when they are in the workspace already, or the domain does not exist.

## `footnote prove`

Asks the same questions three ways, with no context, with one plain file and with Footnote, and says which way got more right. It runs the service's own code on its database (`DATABASE_URL`) and model keys, so run it where Footnote runs. [Run the proof](../prove.md) explains the result.

```sh
npm run footnote -- prove                                                # the scripted model, free
npm run footnote -- prove --questions mine.yaml --real --cap 5           # a real agent, after a yes
npm run footnote -- prove page --answers answers.yaml --out proof.html   # one page of every answer
```

| Option                         | What it does                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| `--questions <file or folder>` | Your questions. Without it, the invented company's                                   |
| `--tries <n>`                  | How many times each question is asked, from 1 to 10. Three unless set                |
| `--real --cap <dollars>`       | A real model, spending at most that much. It says the cost and waits for a yes first |
| `--keep <file>`                | Writes every answer and the judge's grade to a file                                  |
| `--detail`                     | Adds the numbers behind the words                                                    |

Three more commands work on the answers `--keep` wrote:

- `prove page --answers <file> --out <file>` writes one page with every question, answer and grade. It needs no database or model.
- `prove hand-check --answers <file> --out <file>` writes a sheet for a person to grade answers by hand, and `--marks <file>` reads it back.
- `prove second-judge --answers <file> --judge <provider>:<model>` grades the answers again with a judge from another vendor.

Each takes `--run <id>` to pick a run other than the last one kept.

## `footnote dev`

`footnote dev` runs the demo from this clone's code in one terminal, on this clone's own PostgreSQL 18. You need Node 26 and `npm ci`, and nothing else: no Docker, Homebrew, `.env.local` or second terminal.

```sh
npm run footnote -- dev
```

Each part starts only once the one before it answers, and it says ready only once a real question comes back Checked:

```text
footnote dev, from this checkout (main, 4cc7404f)

ok    Preflight      Node 26.0.0, packages match the lockfile, definitions readable, ports 5173 and 3000 free, scripted models
ok    PostgreSQL     18.6, this checkout's own, started on 127.0.0.1:54394 (0.5 s)
ok    Database       footnote, as its own roles: 39 migrations, nothing new (2.7 s)
ok    Demo           kept from last time; footnote reset gives a fresh one
ok    Service        http://127.0.0.1:3000 /health/ready (2.9 s)
ok    Web app        http://localhost:5173 forwards /api/v1 to the service (5.4 s)
ok    App answers    http://127.0.0.1:5173 answers: the demo, with its people picker (0.5 s)
ok    Sign-in        signed in as Ravi Kapoor (0.5 s)
ok    Real question  asked "How did orders in Norway change in October 2026?": Checked, the customs rule first (1.0 s)
ok    Agents         http://localhost:3000/mcp asks an agent to sign in (0.0 s)

Footnote is ready in 12 s. Opened http://localhost:5173 as Ravi Kapoor.
Agents connect to http://localhost:3000/mcp: footnote connect claude adds it to Claude Code.
Scripted models: nothing leaves this computer. Ctrl+C stops what this started.

service  GET /api/v1/inbox 200 (14 ms)
web      page reload
```

Once ready, it opens the web app in your browser. The demo signs a browser in as Ravi Kapoor, its admin, on its first visit. A browser already signed in as someone else stays as that person. It opens nothing without a terminal, as when a script or an agent runs it, and nothing with `--no-open`: it says the address instead.

Then it prints what the service and the web app say, one line each, with the part's name in front. Ctrl+C stops the web app, the service and PostgreSQL, in that order. The service first finishes the jobs it is running, for up to 10 seconds.

### What each part is

| Part       | What runs                                                                                                                                    |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Preflight  | Reads only: Node, `node_modules` against `package-lock.json`, the binary that reads the demo's definitions, the two ports                    |
| PostgreSQL | [`footnote db start`](#footnote-db-and-footnote-doctor), downloading it the first time                                                       |
| Database   | Footnote's own database step, in the same process: Footnote's roles, each with a password of this clone's own, the migrations and the grants |
| Demo       | The first time, the demo is built into a template database, then copied. Later runs keep your data                                           |
| Service    | `node --watch` on the service's entry file: it starts again by itself when you change its code                                               |
| Web app    | Vite in http mode, which shows a change at once and forwards `/api/v1` to the service                                                        |
| Check      | [`footnote check`](#footnote-check) through the web app, then the address agents connect to                                                  |

- **The first run** downloads PostgreSQL (128 MB on a Mac) and builds the demo, which takes one to a few minutes, by how busy the computer is. Every run after takes seconds.
- **The demo's template** is named by the newest migration and a digest of the migrations and the seed, such as `footnote_demo_0039_442f9098e17a`. A new migration or a change to the demo's seed builds a new one, the next time a fresh demo is needed. The demo's "today" is the day its template was built.
- **The ports** are 3000 for the service and 5173 for the web app when they are free, else ports of this clone's own. They are kept in `.footnote/dev/dev.json`, so the address agents use stays the same. `--service-port <port>` and `--web-port <port>` keep others. A port another program holds is named, never taken.
- **The settings** are its own. Nothing in your shell or `.env.local` points the service at another database, model provider or sign-in. Models are scripted, so nothing leaves this computer, unless you ask for real ones with `--live`.
- **Its logs** are in `.footnote/dev`: `service.log` and `web.log`, made new at each run.

### Real models: `--live`

```sh
npm run footnote -- dev --live
```

With `--live`, Ask uses real models in place of the scripted ones, so questions and answers go to the model provider: Anthropic, unless `FOOTNOTE_MODEL` names another (see [Choose a model provider](../model-providers.md)). The ready line says where they go, and the real question checks that the provider takes the key.

- **The key** comes from your shell or `.env.local`: `ANTHROPIC_API_KEY` by default, or the variable of the provider `FOOTNOTE_MODEL` names. Those, the provider's address and `FOOTNOTE_MODEL` are passed to the service; nothing else from your shell is.
- **A missing key** is asked for at the terminal. What you type or paste is not shown, not even as stars, and is never printed or logged.
- **Keeping it** is a second question. Answer `yes` and it is kept in `model-keys.env` in your own settings folder, which only you can read, for every clone. Delete the file to forget it. Anything else uses it for this run only. A key in your shell or `.env.local` wins over a kept one.
  - The folder is `~/Library/Application Support/footnote` on a Mac, `~/.config/footnote` on Linux, or `FOOTNOTE_CONFIG_DIR`.
- **Without a terminal** it does not ask: it stops before starting anything, and names the variable to set.

### It touches only what it started

- The service and the web app each run in a process group of their own, so Ctrl+C reaches `footnote dev` alone, which then stops them.
- A run records each process it starts by its id, its start time and its command line in `.footnote/dev/dev.owner.json`. A stop signals only a process that still matches.
- PostgreSQL is stopped only when this run started it. When it ran before, it is left running, and `footnote dev` says so.
- If `footnote dev` itself is killed, the parts it left keep running. `footnote status` names them, and `footnote down` or the next `footnote dev` stops them.

### `status`, `logs`, `down` and `reset`

```sh
npm run footnote -- status           # whether footnote dev runs here, and whether each part answers
npm run footnote -- logs             # what the service and the web app said in the last run
npm run footnote -- logs service --follow   # one part (service, web or postgres), until Ctrl+C
npm run footnote -- down             # stop footnote dev here, from any terminal, and its PostgreSQL
npm run footnote -- reset            # replace the demo database with a fresh copy, after a yes
```

- `status --json` prints the same as JSON, for scripts and agents.
- `down` stops the running `footnote dev`, which stops its own parts, or the parts a crashed run left. It also stops this clone's PostgreSQL. `down --delete` then deletes the cluster, after a yes, so the next `footnote dev` builds the demo again.
- `reset` drops the database `footnote` and copies the demo's template again, in a few seconds. Every change you made in the demo is lost, so it asks first. `footnote dev` must be stopped.

### Exit status

| Command         | `1`                                                                       | `2`                         |
| --------------- | ------------------------------------------------------------------------- | --------------------------- |
| `dev`           | A part fails its gate, or stops by itself. The step and its log are shown | A port number that is wrong |
| `status`        | `footnote dev` is not running, or a part does not answer                  |                             |
| `down --delete` | You answer no                                                             | No terminal, and no `--yes` |
| `reset`         | You answer no, or `footnote dev` is running                               | No terminal, and no `--yes` |

`dev` ends with `0` after Ctrl+C or `footnote down`.

`dev --live` ends with `1` before anything starts when the key is missing and there is no terminal, or you give none.

## `footnote connect claude`

Adds the address agents connect to of this clone's `footnote dev` to Claude Code, after a yes:

```sh
npm run footnote -- connect claude
```

```text
This adds the agents' doorway of this checkout to Claude Code, for /Users/you/work:
  claude mcp add --transport http footnote http://localhost:3000/mcp
Type yes to go on: yes
Claude Code connects to http://localhost:3000/mcp from /Users/you/work. The first time it uses footnote, it asks you to sign in (/mcp in Claude Code).
```

- **The address** is the service port this clone keeps, so run `footnote dev` once first. It stays the same between runs.
- **Where** is the folder you ran the command from: Claude Code keeps a server it adds for that folder. To have it everywhere, run the line it shows with `--scope user` yourself.
- **No key** is added. Claude Code signs in through the address the first time it uses it, as any agent does ([Connect an agent](../help/connect-an-agent.md)).
- **Without Claude Code** it prints the line to run once it is installed. If Claude Code has a server named `footnote` already, `claude mcp remove footnote` removes it first.
- `--yes` skips the question, for a script. Without a terminal and without `--yes` it changes nothing (exit status `2`).
  - It ends with `1` when you answer no, Claude Code is not installed, or `claude mcp add` fails.

## `footnote db` and `footnote doctor`

`footnote db` runs a PostgreSQL 18 of this clone's own, with no Docker, Homebrew or shared database. `footnote doctor` checks that this computer can run it. Neither needs the service.

```sh
npm run footnote -- db start     # start it; the first time, download it and make the cluster
npm run footnote -- db status    # whether it runs, its port and its address
npm run footnote -- db stop      # stop it; the data is kept
npm run footnote -- db reset     # delete every database in it, after a yes; start it again empty if it ran
```

```text
Started this clone's PostgreSQL 18.6 on 127.0.0.1:55142 (process 68399) in 0.4 s.
Address: postgres://postgres@127.0.0.1:55142/postgres, its password in /Users/you/footnote/.footnote/dev/postgres.password
footnote db stop stops it.
```

### Where it comes from

- The programs are the npm package `@embedded-postgres/<platform>`, at one pinned version: PostgreSQL 18.6, the version the image's database uses.
- The first start downloads the package for this computer once, and checks it against the registry's digest. It unpacks it only when they match.
- They are kept in your cache, outside the clone: `~/Library/Caches/footnote` on macOS, `~/.cache/footnote` on Linux, or the folder `FOOTNOTE_CACHE_DIR` names.

### The cluster

- The cluster is this clone's own, in `.footnote/dev/postgres`, which git ignores. Each clone and worktree has its own.
- It listens on `127.0.0.1` only. Its port is chosen on the first start and kept. `--port <port>` keeps another.
- Every sign-in needs a password. The superuser is `postgres`, and its password is made at random with the cluster.
- The password is in `.footnote/dev/postgres.password`, which only you can read. The address `footnote db` prints leaves it out.
- It is for development and the demo, never for real data.

### It touches only what it started

- A start records the server's process id, its start time and a marker on its command line, before the server runs. A stop signals only a process that still matches.
- A server left by a start that was cut short is an orphan of this clone. `footnote db stop` stops it, and the next start or stop clears what a crash left.
- A PostgreSQL you started by hand, or a port another program holds, is named and left alone.
- `db reset` names what it deletes and asks for a yes. Without a terminal it needs `--yes`.

### What the doctor checks

`footnote doctor` only reads. It prints one `ok`, `warn` or `fail` line for each thing it checks, and fixes in words:

```text
ok    Node         26.0.0 (.nvmrc asks for 26)
ok    PostgreSQL   18.6, the pinned build, install marker matches the pinned build
ok    Port         55142 on 127.0.0.1 is free
ok    Data folder  can be written
ok    Database     not running: footnote db start starts it
ok    Disk         34.2 GB free
Every check passed.
```

- The default run checks the install marker and that the programs run. Before the first `db start` the PostgreSQL line fails, because nothing is downloaded yet.
- In a clone it also checks what `footnote dev` needs: that `node_modules` matches `package-lock.json` (the Packages line), and that the binary that reads the demo's definitions is there (the Definitions line), with the command that fixes each.
- `footnote doctor --verify` also re-hashes every installed file. It says "digest verified" only when all match, and names a file that is missing, changed or added.
- It prints no secret, and downloads, starts and keeps nothing.

### Exit status

| Command               | `1`                                                               | `2`                         |
| --------------------- | ----------------------------------------------------------------- | --------------------------- |
| `db status`           | It is not running                                                 |                             |
| `db start`, `db stop` | A server or port belongs to someone else, or a stop is not proven |                             |
| `db reset`            | You answer no                                                     | No terminal, and no `--yes` |
| `doctor`              | A check fails. A `warn` line never fails it                       |                             |

### Windows

Windows is not tested yet. `footnote db` prints a one-line warning and goes on, and the doctor adds a `warn` line, "Windows: not tested yet". It follows the server by its process id, checked against the recorded start time and command, and stops it with `pg_ctl stop`.

If it fails there, use `docker compose up` or WSL, and report it.

What we saw on Windows: the first start hung until `pg_ctl` was started with its output detached. After that, start, the doctor, cleanup after a crash and a clean stop worked on GitHub's Windows runner.

Windows has no `0600` file mode, so the password file is protected only by the folder's Windows permissions.
