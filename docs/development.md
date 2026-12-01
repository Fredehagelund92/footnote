# Develop Footnote

How the repository is laid out, how to run the front end and the service, the commands, what CI runs, the rules and the versions. To run the whole product, see [Try it](../README.md#try-it) in the README; to run it in production, see [Run in production](run-in-production.md).

## The two parts

The repository holds two parts. The **web app** in `src/web` began as the approved mockup
(now a reference in git history, under the tag `mockup-archive`) on the repository's router, icon module, class merge
and lint. Its screens are listed with their addresses in [docs/product.md](product.md), section 5:
the Inbox and the review, Ask, Context, Definitions, Observability, Settings, Help and the docs, the
sign-in page and an agent's consent page. Its pages read their data through one typed interface,
`FootnoteApi` (`src/web/api/client.ts`), with TanStack Query: the mock binding answers from the
demo world, with its review flags (`?state=loading`, `?state=failed`, `?state=offline`,
`?slow=1`, `?demo=`, `?model=none` for an install with no AI model, and the rest), and the http
binding talks to the service. `npm run dev` runs it
on the mock; `npm run dev:http` takes the http binding, which answers the wired methods
(`wiredMethods` in `src/web/api/http.ts`).

The **back end** is the service in `src/server`: a Fastify app with configuration, logging and a
health check, a PostgreSQL 18 database, scheduled jobs with an operations view, and the API the
app reads, described once in `src/contract` (oRPC, published as OpenAPI). See
[Run the web app on the service](#run-the-web-app-on-the-service).

### Words on screen and words in code

The screens and the help pages name things as people say them. The code, the API, the database
and the specification keep their own words. [src/domain/words.ts](../src/domain/words.ts) maps one
to the other, and [docs/design/copy.md](design/copy.md) says how to write, in the web app and in
the service's own sentences. The ones you meet most:

| On screen           | In code and the specification |
| ------------------- | ----------------------------- |
| context item        | item                          |
| suggestion          | proposal                      |
| publish             | accept                        |
| archive             | retire                        |
| domain              | area                          |
| Nothing written yet | gap                           |
| Not found           | `no_match`                    |
| integration         | source, connector             |
| agent               | client                        |
| what agents get     | served, delivered             |

This page is for the people who build the product, so from here on it uses the code's words
where it describes code, the API or the database.

## Run it in five minutes

You need Node 26 (see `.nvmrc`; with nvm, run `nvm use`) and npm 11. In a clone of the repository
([Try it](../README.md#try-it)):

```sh
npm ci            # installs exact, locked versions
npm run dev       # http://localhost:5173
```

You should see the sign-in page: pick a demo person. The app opens on their Inbox, or on Ask when nothing waits on them.
`Cmd+K` (or `Ctrl+K`) opens the search, and `?` every shortcut. The theme is in the menu at the
right end of every header.

This is the design preview: Ask's answers are made in the browser, not by the service.

Before you push, run everything that CI runs, except the browser tests:

```sh
npm run check     # type check, lint (ESLint and Stylelint), format check, unit tests
```

Browser tests (Playwright) need a browser once: `npx playwright install chromium`, then
`npm run test:e2e` for the golden job specs on the mock build.

To run the whole product instead, with its database and your own Cube model, see [Use your own data](use-your-own-data.md).

## What is in it

| Area        | What                                                                                                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App         | Vite 8 single page app, React 19, TypeScript strict mode                                                                                                                               |
| Routes      | TanStack Router, file based (`src/web/routes`), with zod search params ([docs/product.md](product.md), section 5)                                                                      |
| Data        | TanStack Query on one API boundary, `FootnoteApi`, with two bindings: the mock over the demo world, and the Footnote service through a client typed from the API contract              |
| Shell       | Sidebar (Inbox, Ask, Context, Definitions; Help, Observability and Settings at its foot) that folds to a rail, a header with the breadcrumb and the theme menu, one right dock, search |
| Components  | shadcn/ui on Base UI (style `base-nova`), Footnote's own parts in `components/footnote`, a Tiptap editor, sonner toasts                                                                |
| Styling     | Tailwind 4 with the tokens in one file, `src/web/styles/tokens.css`. Nunito Sans is self-hosted. Lucide icons come from one module                                                     |
| Guard rails | ESLint and Stylelint rules for the class rules, raw values, icons and plain words, with tests that prove they fail loudly                                                              |
| Quality     | Vitest; Playwright with the golden job specs on the mock build and in http mode, axe on every place, and a smoke journey on the demo install; GitHub Actions CI                        |

Agents get the published context over MCP, signed in, with a local dev token or with an access
key.

## Run the service from source

The service needs Node 26 and PostgreSQL 18. On macOS with Homebrew:

```sh
brew install postgresql@18 && brew services start postgresql@18
cp .env.example .env.local        # adjust the database addresses if your server differs
npm run db:migrate                # creates the roles and the database, applies the schema
npm run dev:server                # http://127.0.0.1:3000, restarts on change
```

`npm run db:migrate` is safe to run again.

The service starts empty. To load the demo, set `SEED_DEMO=on`, as `.env.example` does. It loads into a database that holds nothing yet, as long as `CUBE_MODEL_DIR` is the demo's model. Production refuses it, so a real install never gets demo data by accident.

What [Back up, restore and upgrade](back-up-restore-and-upgrade.md) keeps in containers lives elsewhere here:

| Part             | Where it is                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| The database     | The one `DATABASE_URL_MIGRATE` names in `.env.local`                                                          |
| The keys         | The files `MCP_DEV_KEY_FILE` and `FOOTNOTE_OAUTH_SIGNING_KEY_FILE` name, in the clone                         |
| The secret store | The folder `FOOTNOTE_SECRETS_DIR` names, when it is set. Without it, a tool that needs a secret can't connect |

Back up the database and prove the backup with these, which need PostgreSQL 18's tools on `PATH`:

```sh
pg_dump --format=custom --dbname="$DATABASE_URL_MIGRATE" > footnote.dump
npm run db:restore-drill
```

## Run the web app on the service

The API lives under `/api/v1`; its OpenAPI document is served at `/api/v1/openapi.json` and
committed as [docs/api/openapi.json](api/openapi.json). Every operation is defined once in
`src/contract`. After changing it, run `npm run api:generate`, which rewrites that document and
the web app's route table (`src/web/api/contract.json`); a test fails while either is stale.

With the service set up as in [Run the service from source](#run-the-service-from-source), the demo is loaded (`SEED_DEMO=on`); start both sides. The
demo gives the weekly runs and the gaps their history ([db/README.md](../db/README.md), "Demo quality history"); on an
empty database `npm run seed -- --items-only` loads the items alone:

```sh
npm run dev:server
npm run dev:http                  # http://localhost:5173, /api/v1 forwarded to the service
```

Without a session the app opens the sign-in page: pick a demo person. Sign out in the user menu
opens it again. The dev session API does the same from a script:

```js
await fetch('/api/v1/auth/sign-in', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Footnote-CSRF': 'dev-sign-in' },
  body: JSON.stringify({ email: 'per_maria@example.test' }),
})
location.reload()
```

`GET /api/v1/auth/people` lists the file's choices, with the roles each holds and their domains. `GET /api/v1/auth/session` returns the
signed-in person, current permissions and a CSRF token. Send that token as `X-Footnote-CSRF` on
subsequent POST requests, including `/auth/sign-out`. Sign-in uses the literal `dev-sign-in`
header instead; all mutations also require an exact Origin in `FOOTNOTE_WEB_ORIGINS`. The default
allows the Vite dev and preview origins. Override it for other ports. No CORS access is granted.

Sessions end after 12 hours unused or 7 days after sign-in (`FOOTNOTE_SESSION_IDLE_HOURS` and
`FOOTNOTE_SESSION_MAX_DAYS`), rotate at sign-in and are invalidated by sign-out, person deactivation
or erasure. Cookies are HttpOnly and SameSite=Strict, with Secure on HTTPS. Only token hashes
are stored, in the separate `auth` schema; roles are read afresh on every request. This dev
sign-in has no groups; company sign-in with OpenID Connect (`FOOTNOTE_OIDC_*`, with
`FOOTNOTE_OIDC_ADMIN_GROUPS` and `FOOTNOTE_OIDC_MEMBER_GROUPS`) is set up as
[Set up company sign-in](company-sign-in.md) says.

Administrators use `POST /roles/grant`, `POST /roles/revoke`, `POST /assignments/grant` and
`POST /assignments/revoke` (all under `/api/v1`; API only, with no screen in the web app). Role bodies are
`{ personId, role }`; assignment bodies also include `areaId`. The global role is `administrator`;
the domain role is `owner`. A domain may have several owners (giving the owner
role to one more person adds an owner beside the others) and a person may own several domains;
a domain keeps at least one owner, so the last one cannot be revoked. Changes retain their validity history and write
an attributed audit entry atomically. The people file bootstraps global roles once per person,
so restarting or signing in again never restores a revoked grant. The last active administrator cannot be revoked. Domain assignments are managed
through the API, or come from the bulk demo seed. Every signed-in person is a contributor.

People have two roles, Admin and Member; ownership lives on the domain (`PUT /areas/{areaId}/owners`
sets a domain's owners). Administrators list and change people under `/members` (`/members/{personId}/role`,
`/remove`, `/restore`); removing a person waits while a domain has them as its only owner. Invites are under
`/invites` (list, create, `/{id}/resend`, `/{id}/revoke`): an invite carries a role and owned domains,
returns a link on the web app's address, is stored only as a token hash, expires after 7 days and is
single use. An invite is accepted at the person's first OIDC sign-in, by the address the provider
has verified (`FOOTNOTE_AUTH=oidc`, docs/company-sign-in.md); `npm run footnote -- invite <email> --admin` invites
the first admin of a new install.

Context then shows the demo's items, read from PostgreSQL. The dev and preview servers forward
`/api/v1` to `FOOTNOTE_API_URL` (default `http://127.0.0.1:3000`). Ask's chats stay in the person's
browser with either binding: the service records who writes and decides, never what a person
reads.

Both bindings pass one conformance suite (`tests/web/conformance/footnote-api.ts`): the mock in
`npm test`, the http binding against PostgreSQL in `npm run test:integration`, for the methods it
wires (`wiredMethods` in `src/web/api/http.ts`), on the demo week
(`tests/web/http/demo-week.ts`): Larchwood Outdoor's context items, the terms and synonyms its
people wrote in Definitions, and the suggestions waiting for Jon Abara, sent through the service's
own API, with Lars Dahl's suggestion to archive that he took back in the comments. A method added
to the interface later answers not available on the service until its pull request wires it.

The golden job specs run in both modes. `npm run test:e2e` runs every one on the mock build;
`npm run test:e2e:golden-http` runs those whose screens are wired (the Inbox, the review, the
setup checklist, People, Context, Definitions, the editor, Related, Observability, comments with their
reactions and mentions, and Settings' domains and agents so far) on an http mode
build against the service, with its own login server for an agent that signs in, one at a time, each on its
own copy of the demo week seeded once into a template database; a journey that starts as a new
install (`?demo=setup`, or Observability's `?state=empty`) gets a copy of an empty workspace
instead, and `?demo=week` brings it back to the demo week; Quality's `?quality=failed` makes the
last check of the saved questions one that stopped part way, and Ask's `?example=` asks the example's question in the composer. It needs a local PostgreSQL 18 and a
superuser's connection in
`GOLDEN_DATABASE_URL` (default: `TEST_DATABASE_URL`, then the local server); it serves the app
on port 4175 and the service on 3110, or on `PW_GOLDEN_WEB_PORT` and `PW_GOLDEN_API_PORT` when
another run uses those. The specs read the mock's card, item and topic ids, the queue and its counts
through `tests/e2e/go.ts`, which gives the service's in http mode; a step that needs a later
pull request's server work is skipped in http mode only, naming that pull request, and so is a step
of a review flag only the mock has (`?state=quiet`).
`npm run test:e2e:seed` runs the web app on what `docker compose up` gives a new install: an
http mode build against the service, on a database `npm run db:migrate` prepared with
`SEED_DEMO=on`, named by `E2E_DATABASE_URL` (default: the local development database). CI runs it
on a PostgreSQL 18 container.
`bash tests/image/production-boot.sh`, after `docker compose build`, boots the service image as it
ships, in production mode, behind the web image, against a stand-in OpenID Connect provider: a
person signs in, makes an access key, and an agent calls the MCP server with it. CI's Docker job
runs it, then starts the demo with `docker compose up` and runs
`bash tests/image/compose-secrets.sh`, which saves a connector's secret and finds it again in a new
container. Then `bash tests/image/git-markdown.sh` connects Markdown in Git to a public repository
with the image's own `git`. The same job runs `bash tests/image/company-sign-in.sh`: the image in
production mode, behind a TLS proxy, signs the people of an invented realm in through Keycloak in a
browser, by invite, by group, and not at all for an unverified address or someone not invited.
`bash tests/image/quick-start.sh` types the README's Try it as written, on a computer with
Docker and nothing else on its ports: the clone, `docker compose up` in the foreground until its
`ready` service says `Footnote is ready` (the check of
[Check that it is ready](administration.md#check-that-it-is-ready)), the demo in a browser, the
same check from the computer, Ctrl+C, `docker compose down --volumes` and the ports moved. It
prints how long the first start took, and `node scripts/time-demo.ts` times the first page, the
Context list and a scripted answer. CI runs it on Ubuntu in its own job, after `npm ci` on Node 22 has refused and named the
Node to install. `node scripts/time-ask.ts` is Ask's speed gate on a real model, which a
maintainer runs before each release ([Releasing Footnote](releasing.md#make-a-release)).

## Folder map

```
src/
  domain/         the item model (zod/mini), pure and shared with the server
  contract/       the API contract (oRPC, zod/mini): every operation once, used by the service and the app
  cli/            `footnote`, the command-line tool: the contract client, never the service's code
  server/         the Footnote service: service.ts (composition root, used by main.ts and the Vercel function), app.ts, config, db, http, observability
    modules/        one folder per feature, reached only through its index.ts
      jobs/           scheduled jobs, heartbeats, the watchdog and the operations endpoints
      evals/          golden questions, answer tests through the MCP wire, judges, scorecards
      gaps/           gap detection and gaps
      models/         the model port: the scripted mocks, the Anthropic and OpenAI-compatible adapters and the spend ledger
      admin/          settings, tool switch, client policies, history log, item import, edition export
      library, areas, vocabulary, auth (dev and OpenID Connect sign-in, sessions and roles), oauth,
      access-keys, agents and the rest, one folder each
  web/            the web app: its shell and pages on a typed API
    api/            FootnoteApi (client.ts) and its method list, the query factories and what each write
                    makes stale (queries.ts), the http binding (http.ts) and the mock binding (mock/)
      mock/           the demo world: its fixtures (data/), its state, and its review flags (scenario.ts)
    routes/         one file per address (TanStack Router, file based); *.lazy.tsx for every
                    page but the Inbox and Ask
    components/     the shell, shadcn primitives (ui/), Footnote's parts (footnote/, obs/), the editor
      icons.ts        the only module that imports the icon library
    model/          the types screens read, their words and the rules that follow from them
    lib/            hooks over the API, the router's helpers (router.ts), search param schemas (search.ts), the brand
    pages/          one file per screen
    styles/         index.css and tokens.css
    theme-bootstrap.js  inlined into <head> to apply the theme before first paint
tests/
  server/         Vitest, the service without a database, and the pure domain
  integration/    Vitest, the service against PostgreSQL 18
  lint/           tests that lint deliberately wrong code and CSS, and break the module boundaries
  web/            Vitest, the web app (src/web); its FootnoteApi suite (conformance/), its http run (integration/)
  e2e/            Playwright: the golden job specs and axe, on the mock build and in http mode (http/)
  e2e-seed/       Playwright: the web app on the demo install, as docker compose up gives it
  image/          the built images: production mode (production-boot.sh, company-sign-in.sh) and the README's Try it (quick-start.sh)
docs/help/            the documentation, Markdown, shown at /docs, as the static docs site (npm run docs:build) and on the public site, checked to say the same (docs/help/README.md)
db/              migrations, grants, prepare.ts (npm run db:migrate) and seed/ (npm run seed, the demo Cube model)
compose.yaml      docker compose up: PostgreSQL 18, the service and the web app, from Dockerfile and docker/
site/             the public site: the landing page, and the docs from the pages in docs/ that are ready for readers: its own package (site/README.md)
```

### Why this layout

Footnote is one deployable and one npm package, not a workspace monorepo, with the web app
under `src/web`. `src/domain` holds the item model, because it
belongs to both sides. The service lives in `src/server`, next to `src/web`, with its own
`tsconfig.server.json`; its features become modules in `src/server/modules/<name>`. The root
`package.json` serves both; add the server dependencies to it. Lint keeps the parts apart: see
"Module boundaries" in `CONTRIBUTING.md`.

## Commands

| Command                                   | What it does                                                                                                                                                                                                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                             | The web app at http://localhost:5173, on its mock binding.                                                                                                                                                                                                                         |
| `npm run dev:http`                        | The web app in http mode: it reads the Footnote service through `/api/v1` instead of the mock.                                                                                                                                                                                     |
| `npm run dev:server`                      | The service at http://127.0.0.1:3000, restarted on change. Loads `.env.local` if it exists.                                                                                                                                                                                        |
| `npm run api:generate`                    | Rewrites `docs/api/openapi.json` and `src/web/api/contract.json` from `src/contract`                                                                                                                                                                                               |
| `npm run footnote -- <command>`           | The command-line tool: validate, import and draft items, export editions and the history log, check that an install is ready, run the proof, and run this checkout's own PostgreSQL 18 (`db`, `doctor`) (`--help`; [The footnote command](administration.md#the-footnote-command)) |
| `npm run db:new-migration -- <name>`      | Adds the next numbered migration in `db/migrations`, empty, and names it in `db/migrations/latest.txt`; `npm run db:renumber` moves your branch's migrations after `main`'s after a rebase                                                                                         |
| `npm run db:migrate`                      | Gets the database ready: roles and database when missing, migrations, grants, and the demo with `SEED_DEMO=on` (see [Run the service from source](#run-the-service-from-source))                                                                                                   |
| `npm run seed`                            | Loads the demo into an empty local database by hand; `-- --items-only` and `--library golden` are the variants the tests use (see [db/README.md](../db/README.md))                                                                                                                 |
| `npm run eval -- --area <id>`             | Runs a domain's test questions on the live edition now, with the mock model; `--real` needs a key and `--max-cost-usd`; `--resume <run id>` makes what an incomplete run is missing                                                                                                |
| `npm run db:restore-drill`                | Backs up the local database with pg_dump, restores it into a scratch database and proves it identical (see [Run the service from source](#run-the-service-from-source))                                                                                                            |
| `npm run db:snapshot`                     | The demo as a file, for a database without a superuser such as Neon: `take`, `restore` and `reset` (see [Run the demo on Vercel and Neon](vercel.md))                                                                                                                              |
| `npm run start:server`                    | The service without the file watcher                                                                                                                                                                                                                                               |
| `npm run build` / `npm run preview`       | Type check, then a production build of the web app in `dist/web` (`VITE_API_MODE=http` for the build that ships) / serve that build at http://localhost:4173                                                                                                                       |
| `npm run site:dev` / `npm run site:build` | The public site (`site`, after `npm --prefix site ci`): its docs at http://localhost:4321/docs/ / the landing page and the docs built in `site/dist`, with every link checked                                                                                                      |
| `npm run build:vercel`                    | The web app is built and the service is bundled into one file (only the service goes into that file), for Vercel (see [Run the demo on Vercel and Neon](vercel.md))                                                                                                                |
| `npm run size`                            | Builds the web app as it ships (http mode) and checks its first load against the budget, with the bytes, the budget and the margin; `node scripts/check-bundle-size.mjs` checks the build already in `dist/web`                                                                    |
| `npm run typecheck`                       | `tsc` for the app, the service, and the config and test code                                                                                                                                                                                                                       |
| `npm run lint`                            | ESLint, then Stylelint                                                                                                                                                                                                                                                             |
| `npm run lint:words`                      | Checks the words and the shape of the copy against `copy-checks.baseline.json`: a rise fails, a fall is a note (`-- --list` prints them, `-- --update` cuts); see [copy](design/copy.md#5-the-checks)                                                                              |
| `npm run copy:report`                     | A note on the files you changed since `origin/main`: reading level, sentences over 20 words, new glossary terms. Never a gate                                                                                                                                                      |
| `npm run format` / `npm run format:check` | Prettier                                                                                                                                                                                                                                                                           |
| `npm test`                                | Vitest: the app's units, the service's tests and the guard rail tests                                                                                                                                                                                                              |
| `npm run test:integration`                | Vitest: the service against PostgreSQL 18 (`TEST_DATABASE_URL`)                                                                                                                                                                                                                    |
| `npm run test:embedded-postgres`          | Vitest: `footnote db` and `footnote doctor` on the real PostgreSQL it downloads, in a folder of its own (`tests/embedded-postgres`)                                                                                                                                                |
| `npm run test:e2e`                        | Playwright: the golden job specs (`tests/e2e`) against a production build on the mock binding, the motion journey also with reduced motion, and axe on every place at 390 and 1440 in light and dark                                                                               |
| `npm run test:e2e:golden-http`            | Playwright: the golden job specs whose screens are wired (all but the list in its config), on an http mode build against the service and the demo week (needs PostgreSQL 18, `GOLDEN_DATABASE_URL`)                                                                                |
| `npm run test:e2e:seed`                   | Playwright: the web app on the demo install (needs a database `npm run db:migrate` prepared with `SEED_DEMO=on`, `E2E_DATABASE_URL`)                                                                                                                                               |
| `npm run check`                           | typecheck, lint, format check and unit tests                                                                                                                                                                                                                                       |

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request, every push to `main`, every night at
03:17 UTC, and by hand (`gh workflow run CI --ref <branch>`). Its first job,
**What the change needs**, sorts the changed paths into a tier with `.github/scripts/ci-scope.sh`,
and the expensive jobs run only when the tier needs them. Its last job, **CI gate**, passes when
every job passed or was skipped on purpose, and fails on a failure, a cancel, or a job that should
have run and did not. It is the one check the rule on `main` requires. A new push to a pull
request cancels the run it replaces; runs on `main` and at night always finish.

Three more workflows make releases ([Releasing Footnote](releasing.md)): `release-please.yml` keeps the
release pull request current after every push to `main`, `release.yml`
builds and publishes a release when a maintainer pushes a version tag, and `site.yml` builds
a release's offline copy of the public site; Vercel builds and serves the site itself
([The site](releasing.md#the-site)). `docs-touched.yml`
checks that a pull request people will notice changes the docs too
([The docs follow the change](#the-docs-follow-the-change)).

`demo-images.yml` builds `main`'s images every night at 04:41 UTC, starts the demo from them with
`docker compose up`, and runs the demo journey and the eight demo questions
(`tests/e2e-seed/demo.spec.ts` and `demo-questions.spec.ts`) in a browser against it. `release.yml`
runs the same on the images it published. To run them against a demo you started yourself, set
`PW_SEED_BASE_URL=http://localhost:8080` for `npm run test:e2e:seed`: nothing is built or started
then.

### Validation tiers

A pull request takes the highest tier any of its files falls in.

| Tier      | Paths                                                                                                                                                                                                                                   | What runs                                                                                                             |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Docs      | `docs/**` and Markdown files outside `src`, `tests`, `scripts` and `site`, except the three folders the apps read: `docs/help`, `docs/templates` and `docs/api`                                                                         | Type check, lint, plain words, format, unit tests (the docs check among them) and build                               |
| Medium    | Anything else: the web app, the domain, the contract, the tests, scripts and configuration                                                                                                                                              | Every app job: the checks, the service tests, the golden job specs in both modes, the demo install, the Docker images |
| Sensitive | `db/**`, `src/server/**`, any path with `auth`, `sign-in`, `mcp` or `security` in it, `SECURITY.md`, `.gitleaks.toml`, `osv-scanner.toml`, `.github/**`, every `package.json` and `package-lock.json`, `.nvmrc`, `.npmrc`, Docker files | Everything                                                                                                            |

Every tier also runs the security scan (known vulnerabilities in dependencies, and secrets in the
history), the held-out seal, the migration numbers check and **The site**: the public site's own
package ([site](../site/README.md)), type checked, linted, unit tested, built as it is published
and at the root of a host with every link checked, then smoke tested in a browser. It runs in every
run because the site reads the docs, the app's icons and the files its landing page cites. A change
that touches only `site/` takes no tier, so it runs these jobs and no others. A path no rule names counts as Medium,
and an empty change runs everything, so a gap in the rules runs more, never less. Change the rules
in `.github/scripts/ci-scope.sh`; a change there is itself Sensitive.

The slow jobs run in parallel parts, each on its own runner (and its own database where it needs
one): the checks in two jobs, the service tests in two parts, and the golden job specs in three
parts on the mock build and four in http mode. Every job stops after 25 minutes at most, so a hung
part fails instead of holding the run. The first load check writes the measured sizes, the growth, the
ceilings and the margins to its job's summary page.

### The docs follow the change

The docs are published once per release ([Releasing Footnote](releasing.md#the-site)), so a change
that skips them leaves that release's docs wrong. **The docs follow the change**
(`.github/workflows/docs-touched.yml`, `scripts/check-docs-touched.ts`) fails a pull request that
people will notice, or that changes a setting, when nothing under `docs/` changed and the
description does not say why:

- people will notice what reaches the release notes: a title that starts `feat`, `fix` or `perf`,
  any title with a `!`, or a description with a `BREAKING CHANGE:` or
  `BREAKING-CHANGE:` line ([the version number and the changelog](releasing.md#the-version-number-and-the-changelog));
- a setting is `.env.example` or the service's settings in `src/server/config`;
- to say why not, add a line to the description, such as
  `No docs change: the error message was already the one the docs show.`

It cannot tell whether the docs that changed are the right ones; the review does that. It runs
apart from CI, so editing the title or the description runs it again in seconds. The base
branch's copy judges the change, so a pull request cannot loosen it.

### Migration numbers

**Migration numbers** (`scripts/check-migration-numbers.ts`) runs first, beside the scope job, and
the jobs with a database wait for it. It compares the commit under test with its first parent,
the base branch, and fails within seconds when a new migration takes a number the base already
gives another file, when two files share a number, when a migration the base has is renamed or
deleted (except the one squash of the 58 earlier files into `0001_schema.sql`, which the check accepts only while the base still holds exactly those), or when
`db/migrations/latest.txt` does not name the last file. Its message says to rebase
and run `npm run db:renumber` ([Generated files and rebasing](#generated-files-and-rebasing)). Run
it yourself with `node scripts/check-migration-numbers.ts origin/main`.

### Up to date with main

A pull request is tested on the base it had when CI ran. Two pull requests that each pass on
their own can still fail together on `main`: both take the next migration number, or each adds a
little to the first load and together they pass its ceiling. So the rule on `main` merges a pull
request only when it is up to date with `main` and **CI gate** passed on that head: after another
pull request merges, update the branch and let CI run again. The repository belongs to a personal
account, where GitHub has no merge queue; the `merge_group` trigger in `ci.yml` waits for one.

The first load budget (`scripts/check-bundle-size.mjs`) measures a pull request against its base:
the unit job also builds the first parent of the commit under test, and the change may add at most
1 KB of first load script over it. So a pull request that merges first moves the base for the
others instead of failing them by a few bytes. A hard ceiling holds whatever the growth. The automatic repairs of the pipeline that validates
changes before they are pushed (no-mistakes) may not edit the budget, the `package.json` files,
the lockfiles or `db/migrations` (`protected_paths` in `.no-mistakes.yaml`): such a repair stops
and reports instead, and the change goes in a pull request of its own that says why.

### On main and every night

Every push to `main`, the nightly run and a manual run take the Sensitive
tier: every job, whatever changed. The nightly run also catches a new advisory against an unchanged
lockfile, and a flaky test that a single pull request run passed by luck.

### Generated files and rebasing

Some files are written by a command and checked by a test, so a stale one fails CI with the
command to run. Never edit them by hand, and never pick a side in a conflict in them: take either
side, then run the command again.

| File                                                 | Written by                                        | Checked by                                  |
| ---------------------------------------------------- | ------------------------------------------------- | ------------------------------------------- |
| `docs/api/openapi.json`, `src/web/api/contract.json` | `npm run api:generate`                            | `tests/server/api-contract.test.ts`         |
| `src/web/lib/cn-tables.gen.ts`                       | `npm run cn:generate`                             | `tests/web/cn-tables.test.ts`               |
| `src/web/routeTree.gen.ts`                           | the router plugin, on every build                 | the type check                              |
| `copy-checks.baseline.json`                          | `npm run lint:words -- --update`                  | `npm run lint:words`                        |
| `db/migrations/latest.txt`                           | `npm run db:new-migration`, `npm run db:renumber` | `tests/server/migration-files.test.ts`      |
| `CHANGELOG.md`, and the version in `package.json`    | release-please, in the release pull request       | the version: `tests/server/version.test.ts` |

The API's version, sent in the `x-footnote-api` header, is the digest of the OpenAPI document. It is
worked out when the service starts, so no file holds it. The document names Footnote's version, so
the digest changes with each release too ([Releasing Footnote](releasing.md)).

To add a migration, run `npm run db:new-migration -- <snake_case_name>`. It writes the next
numbered file in `db/migrations` and names it in `db/migrations/latest.txt`. Numbers run from 0001
without a gap ([db/README.md](../db/README.md)), so two pull requests that each add one take the
same number, and both change the one line in `latest.txt`: the second to merge shows a conflict
instead of leaving `main` with two files of one number. Then rebase and renumber:

```sh
git fetch origin
git rebase origin/main         # a conflict in db/migrations/latest.txt is expected
npm run db:renumber            # moves this branch's migrations after main's last one
npm run api:generate           # when the contract changed on either side
git rebase --continue
```

`npm run db:renumber` renames only the migrations `main` does not have yet, in their order, fixes
the files that name them, and writes `latest.txt`. Never rename a migration once it is on `main`:
a database that applied it would be refused.

The golden job specs in http mode (`playwright.golden-http.config.ts`) run every spec in
`tests/e2e` except a list of those that need the mock binding, one per line with its reason. A new
journey runs in both modes by default; add it to that list only while its screen is not wired.

### Batching merges

CI time is spent per pull request, so fewer, well formed pull requests merge faster.

- Stack dependent pull requests: base each one on the branch before it, and merge them in order.
  Each one runs CI on its own change.
- Merge small, independent pull requests together: put them on one branch, so one run covers
  them all. Keep Docs tier changes apart from code, so they take the short path.
- Add the `full-ci` label to a pull request to run everything whatever its tier: before merging a
  batch, when a Docs or Import change could still affect the app, or to repeat a nightly failure
  on a branch. Adding any label starts a fresh run, so add labels before you push where you can.

## How to add a component

1. Look before you build. Run `npx shadcn search @shadcn` for the part you need, and check
   `src/web/components/ui` and `src/web/components/footnote` ([components](design/components.md))
   for a part that already does it.
2. Add it with the CLI: `npx shadcn add <name>`. The CLI writes into `src/web/components/ui`.
3. Run `npm run lint -- --fix`. Every violation the class rules report is a real mismatch:
   replace it with a step or a token, or add a token to `tokens.css` and say why. The component is
   yours after that; the rules apply to it like any other code.
4. Icons: add the icon to `src/web/components/icons.ts` and import it from there. If the CLI
   wrote `from "lucide-react"`, change it.
5. Run `npm run check`, and `npm run test:e2e` for the golden job specs and axe.

A part you write for this product (not from shadcn) lives in `src/web/components/footnote`, composes
shadcn parts, owns its layout only, and takes colour, radius and motion from tokens. Shared
variants own control height, type and radius; feature code never overrides them.

## The rules

These are enforced by lint and tests, not by good intentions. `CONTRIBUTING.md` has the detail.

- Tailwind's spacing and text scales, and weights 400 to 700.
- No arbitrary Tailwind values outside a short list of named tokens, no raw palette colours, no
  numeric layers, no raw motion, no inline `style` for spacing or colour.
- Colour, radius, shadow, motion and the layout metrics come from `src/web/styles/tokens.css`,
  which holds the design contract's tokens ([design contract v2](design/design-contract.md),
  section 2). Every name in it is semantic.
- A part that can sit in the dock reads its container, never the viewport.
- One icon module, one component base (Base UI), one font family.

## Versions, and why

Every dependency is pinned to an exact version (`.npmrc` has `save-exact=true`), and the lock
file is committed. The versions themselves are in `package.json`; this table says why each main
package is there.

| Package                    | Why                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Node                       | The stack decision: TypeScript on Node 26. Pinned in `.nvmrc` and `engines`.                                             |
| TypeScript                 | Held where typescript-eslint supports it: TypeScript 7 is out, but the lint toolchain cannot use it yet.                 |
| Vite / plugin-react        | The recommended build tool; no server coupling.                                                                          |
| React                      | Pinned exactly so an update is a decision.                                                                               |
| Tailwind CSS               | Semantic tokens in CSS variables; spacing is computed, so the lint rules matter.                                         |
| shadcn CLI / style         | Copy-in components on Base UI, style `base-nova`.                                                                        |
| Base UI                    | The component base shadcn defaults to.                                                                                   |
| TanStack Router / Query    | Typed search params and intent preloading; server state cache.                                                           |
| zod                        | Used as `zod/mini` in the web app and domain to keep the browser bundle small. The service uses full `zod`.              |
| Playwright / axe           | The golden job specs and the accessibility checks.                                                                       |
| Vitest / jsdom             | Unit tests.                                                                                                              |
| ESLint / typescript-eslint | With `eslint-plugin-better-tailwindcss` for the class rules.                                                             |
| Fastify / pino             | The service's HTTP server and its JSON logger (the one Fastify uses).                                                    |
| pg                         | The PostgreSQL driver.                                                                                                   |
| pg-boss                    | The job queue and cron schedules, in PostgreSQL. Its schema is vendored in the baseline migration (`0001_schema.sql`).   |
| eslint-plugin-boundaries   | The module boundaries, with `eslint-import-resolver-typescript` to follow the path aliases.                              |
| Stylelint                  | With `stylelint-declaration-strict-value` for hand written CSS.                                                          |
| cn                         | The class merge helper the shadcn CLI now emits. It is pre 1.0; `@/lib/utils` re-exports it, so swapping it is one line. |
| react-day-picker           | The calendar of the date fields.                                                                                         |
| diff (jsdiff)              | The word diff the review and history draw (`components/footnote/bits.tsx`).                                              |

## Known limits

- The default build uses the mock binding; `VITE_API_MODE=http` switches to the service, as the
  Docker image builds it.
- Dependency scanning (OSV-Scanner) passes with two reviewed exceptions: one in `deepmerge`, which
  only the shadcn CLI loads, for its own configuration files, and one in `picomatch`, which only
  build and lint tooling reaches, with globs from this repository. They are listed with their
  reasons and an expiry date in `osv-scanner.toml`. Neither has a fixed version. `npm audit` finds
  no vulnerability; `.npmrc` turns off the audit on install, so look at it on purpose.
- axe passes on every place, but it does not replace a keyboard and screen reader review.
