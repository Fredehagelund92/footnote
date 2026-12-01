---
title: The footnote command
line: Every footnote command in one place, with what it does, an example to copy and its exit status.
group: Reference
order: 1
reviewed: 2026-12-01
---

`footnote` is the command-line tool. It checks that an install is ready, checks item files, imports and exports through the service, and runs the proof. It is built for people and for coding agents: every command can print JSON.

## Run it

Run it from a clone of the repository, with Node 26 and the packages installed by `npm ci`:

```sh
npm run footnote -- --help
```

The `--` hands everything after it to `footnote`, not to npm. It reads `.env.local` in the clone when there is one, so it finds the same service and database as `npm run dev:server`.

## Every command

| Command                                               | What it does                                                        | What it needs                |
| ----------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------- |
| [`check`](#footnote-check)                            | Says whether an install is ready, by asking it a real question      | A running demo               |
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
| [`db` and `doctor`](#footnote-db-and-footnote-doctor) | Not released yet                                                    | Nothing else installed       |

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

Says whether an install is ready, only once it has answered a real question. Through the address people open, it signs in as Ravi Kapoor and asks _How did orders in Norway change in October 2026?_ The answer must be Checked, with the customs rule first.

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

| Option      | Default                                       | What it is                                                                                  |
| ----------- | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `[url]`     | `--url`                                       | Where the API answers: the web app, or the service                                          |
| `--origin`  | The url's own, else as for the other commands | The address people open, which the service takes changes from                               |
| `--mcp`     | `<url>/mcp`                                   | The agents' address, as the check reaches it                                                |
| `--agents`  | `--mcp`                                       | The agents' address as agents are given it, when the check reaches it by another            |
| `--if-demo` | Off                                           | On an install that is not the demo, check the rest and ask no question, in place of failing |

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

Invites someone and prints the link to send them. It writes to the database directly, so it needs the database owner's address in `DATABASE_URL_MIGRATE`. This is how the first admin of an install with company sign-in gets in.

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

> **Not released yet.** These two commands are in review in [pull request 616](https://github.com/Fredehagelund92/footnote/pull/616), and are not in the code yet. This section changes when they land.

- `footnote db start`, `stop`, `status` and `reset` run a PostgreSQL 18 database for one clone, with nothing else installed.
- `footnote doctor` says whether this computer can run it, one line for each thing it checks.

The pull request's own docs say how they work.
