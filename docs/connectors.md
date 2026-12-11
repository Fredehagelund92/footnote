---
title: Connectors
line: How the service reads the tools you already use, what each connector brings in, and what a read may change.
group: Connectors
order: 1
reviewed: 2026-11-05
---

A connector reads a tool you already use, so metric names and documents arrive by themselves. It only reads: nothing is ever written back to the tool.

![Where Footnote sits. Cube or dbt define the metrics and dimensions, and Footnote reads their names. Documents in Google Drive or Git become suggestions for their owners. Footnote holds context items, each with an owner and a check date, and the names, but no data rows. Agents ask over MCP and read what applies; people write, check and ask in the web app.](images/docs/where-it-sits-light.svg)

## Two kinds

| Kind        | What it reads                             | What it may change                                                              |
| ----------- | ----------------------------------------- | ------------------------------------------------------------------------------- |
| Definitions | The metrics and dimensions a tool defines | It flags the context that relies on a definition that changed or went           |
| Documents   | Folders, spaces or pages you choose       | It makes at most one suggestion per document, for one domain's owners to review |

Neither kind publishes anything. Only an owner does that.

## The connectors

| Connector                                                  | Reads                                                 | How often                                                         |
| ---------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- |
| [Cube](connectors/cube.md)                                 | Definitions, from Cube model files                    | Every hour, 15 minutes at the shortest, out of date after 6 hours |
| [Cube Cloud](connectors/cube-cloud.md)                     | Definitions, from a Cube Cloud deployment's metadata  | Every hour, 15 minutes at the shortest, out of date after 6 hours |
| [Databricks](connectors/databricks.md)                     | Definitions, from metric views in Unity Catalog       | Every hour, 15 minutes at the shortest, out of date after 6 hours |
| [dbt MetricFlow](connectors/dbt-metricflow.md)             | Definitions, from dbt's built file                    | Every hour, 15 minutes at the shortest, out of date after 6 hours |
| [Snowflake](connectors/snowflake.md)                       | Definitions, from a Snowflake schema's semantic views | Every hour, 15 minutes at the shortest, out of date after 6 hours |
| [Static list](connectors/static-list.md)                   | Definitions, from a list you paste                    | Every hour, out of date after 6 hours                             |
| [Markdown in Git](connectors/documents.md#markdown-in-git) | Documents, from a Git repository                      | Every day, 15 minutes at the shortest, out of date after 2 days   |
| [Google Drive](connectors/documents.md#google-drive)       | Documents, from Google Docs in folders                | Every day, 15 minutes at the shortest, out of date after 2 days   |

An admin can set each source's own schedule, within those limits.

## Connect one

Only admins connect a tool, in Settings, Integrations. The five steps are in [Integrations](help/integrations.md):

1. **Pick** the tool. The page says what it will hold and never hold.
2. **Connect** it, and press **Test connection**, which must pass before you go on. It reads once and keeps nothing.
3. **Choose** the views or folders to read.
4. **Map** each to a domain. Every folder needs one, and a view may go without.
5. **Schedule** it, and say why you are adding it.

**Change settings** goes through the same steps, filled in. A secret left empty keeps the one stored.

Whoever runs the service can also name a Cube model folder or another connector's folder in its [settings](configuration.md#connectors). Such a source is read only in the app: its settings are set on the server.

## What a read does to definitions

| What happened                              | What follows                                                                            |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| A definition an item relies on changed     | The item needs a recheck, and still reaches agents, marked as possibly out of date      |
| A definition an item relies on went        | The same, naming the new definition if the tool renamed it                              |
| A definition an item only mentions changed | The item stays as it is, and its owners are told                                        |
| A domain changed in the tool               | Nothing is flagged. The owners are told, and the domain stays until an owner changes it |
| The read failed                            | Nothing changes, and the source's page says why                                         |

Publishing a version written against the current definitions clears the flag.

A read that could not read everything keeps what it missed: only a complete read marks a definition as gone.

What counts as a change depends on what the tool gives. Cube model files, dbt and Databricks metric views give each calculation, so a changed calculation flags. Cube Cloud gives metadata only: a member's type, how it adds up, its title, description and format. A changed calculation there flags nothing until one of those, or its meta, changes too.

## One definitions integration at a time

One definitions integration is on at a time, whatever its tool. While one is on, another cannot be connected or turned on, and Integrations says which one is on and how to switch: turn it off, then turn the other on. Content sources are not counted.

An integration that is off, paused or disconnected, leaves Definitions, and agents stop getting its definitions. Context that relies on one stays published, flagged as relying on an integration that is off. Turned on again, it is listed again and the flags clear.

A model that moves from Cube model files to Cube Cloud keeps its definitions, since both read them as the same ids. Turn the files source off or disconnect it, then connect Cube Cloud. Its first read takes them over and clears the flags, and the owners are told once that the marks start again.

A files source set up on the server (`CUBE_MODEL_DIR`) is turned off in Integrations, as one an admin added.

A member the files source had already marked missing takes the new mark as a change when it comes back, so the items on it are flagged.

A member Cube Cloud does not show, for example one the security context hides, stays with the files source and is never marked missing. The items on it stay flagged.

## What a read does to documents

For each new or changed document, a read makes one suggestion in the Inbox of the domain's owners. They are told once per read, never once per suggestion.

- **Changed.** A changed document replaces its open suggestion. One already published becomes a suggestion to change that item.
- **Declined.** A suggestion an owner declined is not offered again until the document changes.
- **Gone.** A document that left withdraws its open suggestion. An item it became is listed for its owners and stays as it is.
- **Skipped.** A document with an email address, a phone number or what looks like a password or key is skipped. So is one that names no metric, value or other term, and one with no words.
- **Waiting.** Past the source's daily cap, a document waits and goes first next time.

A read that would remove more than half of a source's documents at once, and more than five, keeps them all, so a broken folder never empties the Inbox.

Each document's text lives in memory for one read. Only its link, title, change mark and a quote of at most 500 characters are kept. Who may read a document in the tool is not copied.

## Watch a source

Settings, Integrations, lists every source with how it is:

| Status          | What it means                                                   |
| --------------- | --------------------------------------------------------------- |
| Healthy         | Its last read worked, or it has not been read yet               |
| Paused          | An admin paused it. The job leaves it out                       |
| Off             | A definitions source an admin turned off. The job leaves it out |
| Needs a new key | Its last read failed because its key was refused or is missing  |
| Failed          | Its last read failed for another reason                         |

Beside its status, a source that is waiting to be read says **Queued**: it was just added or changed, you asked for a read, or its time has come, and the job has not taken it yet. The job runs every five minutes. **Reading** means the job is reading it now. A failed read stays shown while its retry is queued.

Pausing a source stops its reads. What is published stays. Resume it and it is queued for a read. A definitions source is turned off and on instead, since one that is off leaves Definitions too (see [One definitions integration at a time](#one-definitions-integration-at-a-time)).

A source whose key was refused is not paused: it is tried again at its usual time, so a key fixed in the tool works again by itself. Until then Integrations says it needs a new key and when it was last tried, its page says when it is tried again, and both offer **Replace key**.

**Read again** reads one source at the job's next turn, and a change to its settings does the same. To read the server's own sources from the command line, the ones its settings name or the demo when they name none, run the command below. It never reads a source an admin added.

```sh
npm run connectors:sync
```

To read every source, an admin sends `POST /api/v1/operations/jobs/connectors.sync/run`.

The job looks for due sources as the service starts and every five minutes after, so a model folder the server was started on is read at once. After a failure that clears by itself, such as a timeout, a source tries again after one minute, then two, four and so on. It waits at most half of its out-of-date time, and never less than the tool asked.

## Disconnect one

**Disconnect** ends a source an admin added: it reads no more and its secrets are removed. A document source's open suggestions are withdrawn, and what owners published stays. A definitions source's definitions stay as they were, so connecting the tool again reads it whole.

## Build your own

A new connector needs no change to the app: see [Build a connector](connectors/authoring.md). [Connector security](connectors/security.md) has the rules the service enforces on every connector.
