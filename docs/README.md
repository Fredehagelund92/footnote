# Documentation

Everything written about Footnote, in one place. If you are new, start with the product page.

## Product and design (Footnote v1)

The web app leads: these pages say what it does. They were first written from the approved Footnote v1 mockup, which is now a reference in git history, under the tag `mockup-archive`. Read them in this order.

The mockup is a clickable version of every screen and state as it was designed, with demo data and no backend. The app has since moved past it in places on purpose, such as Overview holding the topics and Conflicts being a filter of the Context list, and the mockup is not changed to follow.

| Page                                            | What it says                                                                                                                                                     |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Product](product.md)                           | The job, the people, the promise, every screen and its address, the six answer states, the kinds, the roles, privacy, the glossary, and the acceptance reference |
| [Design contract v2](design/design-contract.md) | The look and the rules: tokens, the three radius rules, bars, widths, the shell, patterns, guard rails, and what Draft 1 rules it withdraws                      |
| [Motion](design/motion.md)                      | Three tiers, the duration and easing tokens, reduced motion, loading                                                                                             |
| [Copy](design/copy.md)                          | Neutral wording, plain English, the vocabularies and the banned words                                                                                            |
| [Accessibility](design/accessibility.md)        | The checklist and the gates                                                                                                                                      |
| [Components](design/components.md)              | The inventory, with the mockup file each part comes from                                                                                                         |
| [Requirements](requirements.md)                 | What Footnote must do. Each requirement has a status (kept, changed, withdrawn, new) against the mockup                                                          |
| [Domain core](domain/core.md)                   | What `src/domain` holds and may not depend on                                                                                                                    |

Older design pages that still apply:

| Page                               | What it says                                                     |
| ---------------------------------- | ---------------------------------------------------------------- |
| [Demo world](design/demo-world.md) | Larchwood Outdoor, the invented company that all demo text tells |
| [Logo](design/logo.md)             | The logo, its files and its use                                  |

## Use Footnote

| Page                                                            | What it says                                                        |
| --------------------------------------------------------------- | ------------------------------------------------------------------- |
| [Try the demo](try-the-demo.md)                                 | The quick start: the demo on your computer, a question, an agent    |
| [Run it locally](run-locally.md)                                | With Docker, or from a clone for people who change Footnote         |
| [Set up your workspace](help/set-up-your-workspace.md)          | The four steps from an empty workspace to a first checked answer    |
| [Write context](help/write-context.md)                          | What a context item is and what to put in it                        |
| [Connect an agent](help/connect-an-agent.md)                    | One prompt for Claude, Cursor or another agent                      |
| [MetricFlow over MCP](connect-claude-code-to-dbt-metricflow.md) | From a dbt project to Claude Code's first checked answer            |
| [Cube over MCP](connect-an-agent-to-cube.md)                    | From a Cube model to an agent's first checked answer                |
| [Review a suggestion](help/review-a-suggestion.md)              | The quick view, the review, and publishing or returning             |
| [Ask](help/ask-a-question.md)                                   | Ask about a number, and read how the answer was made                |
| [All help pages](help/README.md)                                | The documentation, which is also the app's Docs and the public docs |

## Run Footnote

The public site publishes these, and their words follow the [reader check](../site/README.md#ready-for-readers).

| Page                                                   | What it says                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------- |
| [Where to run Footnote](where-to-run.md)               | Docker Compose, or a cloud host or container platform                 |
| [Use your own data](use-your-own-data.md)              | Your own semantic layer on one computer, and private profiles         |
| [Run in production](run-in-production.md)              | The images in production mode, the proxy in front and the web image   |
| [Company sign-in](company-sign-in.md)                  | OpenID Connect, and who may sign in                                   |
| [Agent sign-in settings](agent-sign-in-settings.md)    | The login server for agents, how long a sign-in lasts, and its keys   |
| [Choose a model provider](model-providers.md)          | The ways to reach a model, the models tested, and who receives what   |
| [Backups and upgrades](back-up-restore-and-upgrade.md) | What to back up, the restore drill, restore, upgrade and roll back    |
| [Watch the service](watch-the-service.md)              | Health, logs, request limits, scheduled jobs and metrics              |
| [Service settings](configuration.md)                   | Every setting the service reads when it starts                        |
| [Administer the service](administration.md)            | Settings, the history log, import, export and the `footnote` command  |
| [Security](security.md)                                | What is scanned, what leaves the service, and how to report a problem |

## Connect Footnote

Published on the public site too.

| Page                                                     | What it says                                              |
| -------------------------------------------------------- | --------------------------------------------------------- |
| [The footnote command](reference/cli.md)                 | Every command, with an example and its exit status        |
| [Connect an agent by hand](reference/connect-by-hand.md) | The MCP address, signing in, keys for bots and the limits |
| [Agent tools](help/tools.md)                             | The seven tools, what each takes and gives back           |
| [HTTP API overview](reference/http-api.md)               | How to call the API, and what it covers                   |
| [OpenAPI description](api/openapi.json)                  | Every operation, generated from the contract              |
| [Connectors](connectors.md)                              | What a connector is, and what a read may change           |
| [The Cube connector](connectors/cube.md)                 | Reading definitions from a Cube model                     |
| [Cube Cloud](connectors/cube-cloud.md)                   | Reading definitions from a Cube Cloud deployment          |
| [Databricks](connectors/databricks.md)                   | Reading definitions from Databricks metric views          |
| [dbt MetricFlow](connectors/dbt-metricflow.md)           | Reading definitions from dbt's semantic manifest          |
| [Snowflake semantic views](connectors/snowflake.md)      | Reading definitions from Snowflake's semantic views       |
| [Static list](connectors/static-list.md)                 | Definitions an admin writes in the form                   |
| [Document connectors](connectors/documents.md)           | Documents that become suggestions for owners              |
| [Connector security](connectors/security.md)             | What a connector may reach, and how that is enforced      |
| [Build a connector](connectors/authoring.md)             | The guide for people and coding agents                    |

## Build Footnote

For contributors, in the repository only.

| Page                                                                | What it says                                                          |
| ------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [Internals](contributing/internals.md)                              | Where the requirement ids, reasons and source paths of each page are  |
| [The tools and the API in detail](contributing/api.md)              | Every tool and operation, with its requirements                       |
| [Sign-in: how it works](contributing/sign-in.md)                    | The flows, the threat notes and the limits                            |
| [The connector contract](contributing/connector-contract.md)        | What a connector declares and what the core does with it              |
| [Connector security and egress](contributing/connector-security.md) | The rules, with the code that enforces them                           |
| [The Cube connector: internals](contributing/cube-connector.md)     | Compilation, marks and tests                                          |
| [Connectors as packages](connectors/packaging.md)                   | How a connector could ship on its own, later                          |
| [The database](../db/README.md)                                     | Roles, grants, migrations and the data each feature keeps             |
| [Templates](templates/)                                             | Item and test-question files, and prompts that turn notes into items  |
| [Evaluations and the golden set](evaluations.md)                    | How answers are tested                                                |
| [Develop Footnote](development.md) and [its tests](testing.md)      | The repository, the commands and the tests                            |
| [The public site](../site/README.md)                                | The landing page, and which docs are published, one version at a time |
| [Release Footnote](releasing.md)                                    | One version number, the release pull request and the tag              |
| [The product name](product-name.md)                                 | Where the name appears, and what follows it                           |
| [Contributing](../CONTRIBUTING.md)                                  | How to send a change, and the rules for people and agents             |
| [Working with coding agents](agents.md)                             | Where an agent reads first, and what it may and may not do            |

## The order of authority

1. The web app, as its job specs in `tests/e2e` check it.
2. [Product](product.md) and the [design contract v2](design/design-contract.md), which say what it does and are changed with it.
3. The [requirements](requirements.md), which are changed to match both.

The Footnote v1 mockup, in git history, under the tag `mockup-archive`, is a reference for the design ([Product](product.md#14-the-acceptance-reference)). Where the app and the mockup differ, the app and these documents are right.
