# Internals

The published docs are written for people who want to do something. What they leave out lives here: requirement ids, design reasons, source paths and how things came to be. None of these pages is on the docs site, and they are free to name all of that.

When a reader page changes, change the matching page here in the same pull request, and keep ids out of the reader page (the [reader check](../../site/README.md#ready-for-readers) fails on them).

## Where things went

| Reader page                                                                                                                         | Its internals                                                                                                                                        | Requirements                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [Agent tools](../help/tools.md) and [the Reference pages](../reference/)                                                            | [The MCP tools and the HTTP API in detail](api.md)                                                                                                   | FR-121, FR-138, FR-326, FR-331, FR-332, FR-338, FR-341 to FR-350, CON-517             |
| [Agent sign-in settings](../agent-sign-in-settings.md) and [Set up company sign-in](../company-sign-in.md)                          | [Agent and company sign-in](sign-in.md)                                                                                                              | FR-401 to FR-406, FR-408, FR-410 to FR-414, FR-416 to FR-418, FR-420, FR-421, NFR-022 |
| [Connectors](../connectors.md)                                                                                                      | [The contract](connector-contract.md)                                                                                                                | CON-101 to CON-119, CON-201 to CON-214, CON-601 to CON-612                            |
| [The Cube connector](../connectors/cube.md)                                                                                         | [The Cube connector: internals](cube-connector.md)                                                                                                   | CON-501 to CON-517, FR-716                                                            |
| [Cube Cloud](../connectors/cube-cloud.md)                                                                                           | [Its README](../../src/connectors/cube-cloud/README.md)                                                                                              |                                                                                       |
| [dbt MetricFlow](../connectors/dbt-metricflow.md)                                                                                   | [Its README](../../src/connectors/dbt-metricflow/README.md)                                                                                          | CON-201                                                                               |
| [The static list](../connectors/static-list.md)                                                                                     | [Its README](../../src/connectors/static-definitions/README.md)                                                                                      |                                                                                       |
| [Markdown in Git and Google Drive](../connectors/documents.md)                                                                      | [The Markdown in Git README](../../src/connectors/git-markdown/README.md) and [the Google Drive README](../../src/connectors/google-drive/README.md) | CON-604, CON-607                                                                      |
| [Connector security](../connectors/security.md)                                                                                     | [Security and egress](connector-security.md)                                                                                                         | CON-102, CON-105 to CON-107, CON-113, CON-114, CON-612                                |
| [Build a connector](../connectors/authoring.md)                                                                                     | [Below](#build-a-connector)                                                                                                                          | CON-102, CON-106, CON-108, CON-113, CON-117, CON-201                                  |
| [Run in production](../run-in-production.md), [Watch the service](../watch-the-service.md), [Service settings](../configuration.md) | [Below](#run-and-operate-the-service)                                                                                                                | FR-408, FR-410, FR-614, NFR-047                                                       |
| [Administer the service](../administration.md)                                                                                      | [Below](#administer-the-service)                                                                                                                     | FR-120, FR-124, FR-407, FR-408, FR-801, FR-806 to FR-810, FR-813, NFR-045, NFR-093    |
| [Try the demo](../try-the-demo.md), [Use your own data](../use-your-own-data.md), [Where to run Footnote](../where-to-run.md)       | [Below](#self-hosting)                                                                                                                               | NFR-044, NFR-045                                                                      |
| [Security](../security.md), [Back up, restore and upgrade](../back-up-restore-and-upgrade.md)                                       | [Below](#scanning-and-the-restore-drill)                                                                                                             | NFR-044, NFR-045                                                                      |
| [Run the demo on Vercel and Neon](../vercel.md)                                                                                     | [Below](#the-demo-on-vercel)                                                                                                                         |                                                                                       |

## Build a connector

The rules in the guide's contract section are the invariants I-1 to I-8 ([the table](connector-contract.md#invariants)):

| Invariant | In the guide               | Requirements              |
| --------- | -------------------------- | ------------------------- |
| I-1       | Definitions stay canonical | CON-201, CON-207          |
| I-2       | Definitions only flag      | CON-209 to CON-214        |
| I-3       | Content sources only draft | CON-603, CON-604, CON-606 |
| I-4       | Secrets stay in the store  | CON-105, CON-114          |
| I-5       | Domains are explicit       | CON-206, CON-602          |
| I-6       | Read only                  | CON-102, CON-106, CON-113 |
| I-7       | Your output is untrusted   | CON-107, CON-608          |
| I-8       | No vendor in the core      | CON-101, CON-103          |

- The ref prefix belongs to the tool (CON-117), and `mergeDimensions` decides how terms are proposed (CON-201). The kit is CON-108.
- Paths the guide reaches through links: the definition schema is `runtimeDefinitionSchema` in `src/domain/connector-runtime.ts`, the core's codes are `sourceWarningCodes` in `src/contract/operations.ts`, the helpers are in `src/domain/definition-helpers.ts`, and the kit's fakes are `tests/server/connectors/git-server.ts`, `drive-server.ts` and `object-server.ts`.
- To run only the connector tests by path: `npx vitest run --project server tests/server/connectors`.
- The static list passes `{ keepEmpty: true }` to `meaningMark`: its marks were first computed that way, and stay as they were. Cube's marks (version 2) leave empty values out.
- A shared input nested at each use grows without limit, which is why a mark takes an input's digest: a file an admin commits must not stall a read.
- The guide stays reader-ready, so it names files through links only. Keep it that way: an agent reads the link addresses, and `llms-full.txt` turns them into whole addresses.

## Run and operate the service

- The service reads its configuration in `src/server/config/env.ts`. `npm run db:migrate` is `db/prepare.ts`: it makes the roles and the database as `DATABASE_URL_BOOTSTRAP`, then applies migrations and grants as `context_layer_owner`. The container runs it before every start. `npm run seed` loads the demo and the variants the tests use by hand ([db/README.md](../../db/README.md)).
- `FOOTNOTE_DEV_PEOPLE_FILE` has no default: unset, the picker offers `db/seed/people.local.yml` only on the demo, and an install on its own data asks its first visitor who they are (`auth.first_person`). `FOOTNOTE_WEB_READ_LOOPBACK` is for the end-to-end tests only.
- `FOOTNOTE_PRODUCT_NAME` and what it does not rename: [the product name](../product-name.md).
- Request limits are FR-408. The web image's nginx forwards each caller's address and drops one a caller sends, and `compose.yaml` trusts it. nginx overwrites `X-Forwarded-For` with its own peer's address, so it gives per-caller limits only where it is the first proxy.
- Jobs: `observability.rollup` runs at 02:45, `partitions.ensure` at 03:00, `observability.snapshot` at 03:15 (the monthly snapshot of the withdrawn Summary) and `retention.run` at 03:30, all UTC. Jobs fail with retries and alerts (NFR-047). Job behaviour is in [the API page](api.md#observability) and [the evaluations page](../evaluations.md).
- `/metrics`: the MCP counter's `app_family` label comes from FR-410's fixed list, and counts exactly for operators, where Observability hides counts under `privacy.min_count` (FR-614).
- `settingSchemas` in `src/contract/admin.ts` says what each setting accepts.
- The CI job "Docker images: build, and boot the service in production mode" does the production steps against a stand-in provider (`tests/image/production-boot.sh`): it signs a person in through the web image, makes an access key and calls the MCP server with it. Then `tests/image/company-sign-in.sh` signs people in through Keycloak, a real provider, in a browser, with the TLS proxy, the keys, the secret file and the first admin's invite set up as [Run in production](../run-in-production.md#run-the-image-in-production-mode) says. The same job scans both images with Trivy and fails on a critical or high finding that a newer package fixes, as the release does.
- The site's commands avoid source paths: `node --run keys:create`, `node --run db:migrate` and `node --run db:restore-drill` are `src/server/create-keys.ts`, `db/prepare.ts` and `src/server/run-restore-drill.ts`. The service image has `package.json` but not npm, whose own bundled packages carry findings the image scan fails on.
- The service makes its own request ids and ignores one a client sends. `footnote audit --request <id>` finds history entries by request id, and an entry a scheduled job wrote has none.
- A session never opens `/metrics`. It also reports request durations and the live edition's age. The people picker logs a warning at start.
- The service sets its own security headers (`SECURITY_HEADERS` in `src/server/app.ts`) on what it answers, on port 3000 too, not only behind the web image's nginx.
- The service compresses what `/api/v1` answers for a caller that accepts it (`@fastify/compress` in `src/server/http/api.ts`), as the web image's nginx does, so a service without that proxy in front sends the 1.5 MB library index as about a tenth of it. Event streams are never compressed.

## Administer the service

- Settings are FR-809, the tool switch FR-407, client policies FR-408, domains FR-801 (with `PUT /areas/{id}/description`, FR-813), operations FR-810, and the history log FR-806 to FR-808.
- `POST /imports` is FR-120: the content is a list of items, or an object with an `items` list, up to 16 million characters. An exported item's `mentions` must match its markup, and a plain `summary` or `body` given with markup must equal its text. Applied proposals carry the channel `import`, in one transaction and one import batch.
- `GET /editions/{label}/export` is NFR-045 and NFR-093. It returns `footnote.edition/1`, with mention markup and mention rows, and a version the audience rule hides is listed under `withheld`.
- `GET /schema/item` is FR-124, from the same definition that checks items.
- CSV exports prefix a cell starting with `=`, `+`, `-` or `@` with `'`. The audit search takes `limit` up to 200 and `before`, and the export takes `after`.
- For writes, see [Run the web app on the service](../development.md#run-the-web-app-on-the-service).
- `/audit` and `/audit/export` both report the hash chain. The history event names include `tool.switched_on`, `tool.switched_off`, `area.created` and `area.changed`.
- Import level 1 checks format, vocabulary, sensitive text, the owner, and mentions (syntax, live targets, the limit). An import item with an id need not repeat unchanged fields, and unchanged entries do not count toward the limit of 500.
- The signing key is PKCS #8 PEM.

## Self-hosting

- `compose.yaml` names the project `footnote` whatever the folder is called, so the volumes are `footnote_db`, `footnote_keys` and `footnote_no-model`. Both containers run as unprivileged users (`node`, `nginx`), each with a health check, and the base images are pinned by digest.
- The keys in the volume are `oauth-key.pem` (signs agents' access) and `mcp-dev-key.pem` (signs local MCP tokens).
- `db/prepare.ts` makes the roles a dump does not carry. Migration rules are in [db/README.md](../../db/README.md): forward only, and an applied migration is never changed.
- `scripts/check-web-image.ts` checks the web image in CI, including the one inline theme script allowed by its hash, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin` and a `Permissions-Policy` that turns off the camera, microphone and location. The app's first load is about a third of its raw size on the wire. HSTS over plain http would pin every other local app on `localhost` to https.
- A demo whose library loads but whose present does not (the Norway story, which fills the Inbox and Observability) logs at a later start that the present is missing.

## Scanning and the restore drill

- `.github/workflows/security.yml` runs from the CI workflow, and the CI gate needs it. It covers `package-lock.json` and `site/package-lock.json`, with exceptions in `osv-scanner.toml`, and `.gitleaks.toml` (the default rules, the private-profile marker and the made-up keys the tests must recognise). The marker rule is proved on two files the workflow writes, one with the marker and one without, since no file in the repository may carry it.
- Run the scans locally:

  ```sh
  npm audit signatures
  osv-scanner scan source --lockfile package-lock.json --lockfile site/package-lock.json --config osv-scanner.toml
  gitleaks git --config .gitleaks.toml .
  ```

- The restore drill is NFR-044 and NFR-045. Edition digests recompute with `edition_content_digest` and in TypeScript from the restored rows, and the hash chain verifies with `audit_verify()` and with the drill's own copy of the rule, ending on the source's last hash. `tests/integration/restore-drill.test.ts` shows that a changed row, version, edition digest or history entry is each reported.

## The demo on Vercel

- The function is `api/footnote.js`, which loads `dist/vercel/footnote.mjs`, built from `src/server/vercel.ts` by `scripts/vercel-build.ts`. It is the same service as `src/server/main.ts`, built by the same `createService` (`src/server/service.ts`).
- It has no outbox listener: after each change through the API it relays the outbox once, and Vercel keeps the instance up until that is done (`waitUntil`). Running a job now is refused, as the runner is not running.
- The build always builds the web app as a production build, whatever `NODE_ENV` the project sets. The bundle is about 8 MB, carries the version and the picker's people (`FOOTNOTE_DEV_PEOPLE_FILE`, at build time), and keeps Vercel from tracing every package into the function.
- The ignored build step, `scripts/vercel-ignore.ts`, runs before the install with nothing but Node and git, so its rule is apart in `scripts/vercel-release.ts`. It reads the version the replaced deployment runs from `VERCEL_GIT_PREVIOUS_SHA`'s `package.json`, fetching that one commit when Vercel's shallow clone lacks it, and the release tag with `git ls-remote`.
- `vercel.json` carries the web image's security headers (`docker/security-headers.conf`; a test keeps the two the same). Vercel adds HSTS itself.
- `take` makes the roles when they are missing, and relays the demo's outbox so the inbox items are in the file. `restore` refuses a schema other than `public`, or a table, sequence, function or type in `public`, not counting what an extension made. Migrations take a session lock, which is why they need the direct address.
- The function opens no serving pool today, as it serves no MCP server. The default for `DATABASE_URL_SERVE` is `DATABASE_URL` with the user changed and the password dropped. Every statement runs inside a transaction, and every setting is local to its transaction, which the pooler supports. The pool is handed to Vercel with `attachDatabasePool`.
- Ask's words as server-sent events still have to be seen on a real deployment.
- `npm run db:snapshot` refuses a runtime role that is a superuser, bypasses row security, may create roles or databases, or belongs to another role. `neon_superuser` may create roles and databases and bypass row security. `take` drops its scratch database when done, and `restore` applies the grants.
- Without the bundle, Vercel would trace every package into the function, over the 250 MB limit.

## Connector authoring details

- For every definitions connector, whatever the hooks, every name has a group. A definition without a hint says `none`, one with a hint says `source` or `override`, and every warning code is worded.
- The third argument of `describeConnector` names a route. A null title is worded from the name, and environment names become `example_db` and `example_schema`.
- A member with an invalid domain value takes its group's domain, if any. A required `visibleIf` field needs a migration to give stored sources a value.
- `meaningMark` drops null, false, empty text, lists and objects.
