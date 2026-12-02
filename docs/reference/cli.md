---
title: The footnote command
line: Every footnote command in one place, with what it does, an example to copy and its exit status.
group: Reference
order: 1
reviewed: 2026-12-01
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

A step that fails says what it got, the check stops there, and the exit status is 1. It needs the demo and its people picker. It calls no model, stores no question, and prints no token or secret. Its one write is the setup's "Ask was used" mark.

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
