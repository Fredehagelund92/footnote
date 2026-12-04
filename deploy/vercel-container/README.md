# The service image on Vercel (beta)

Run Footnote's own service image, the `service` stage of the [Dockerfile](../../Dockerfile), as one
Vercel function, with the web app beside it on the same address. It is the closest Vercel gets to
running Footnote on any container host, and the steps are a start for one.

> **Beta, and tested on Vercel only.** It needs two Vercel features in beta: the Container Runtime
> and Services. It has run the demo, with the people picker, on a Vercel Pro team in `fra1` against
> Neon. It has not run on any other host. For the demo on Vercel without a container, see
> [The maintainers' demo on Vercel and Neon](../vercel/README.md).

Like that demo, keep it behind [Vercel Authentication](../vercel/README.md): anyone who can open it
can pick any person, an admin included.

## What is here

| File                | What it is                                                                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Dockerfile.vercel` | The `service-deps` and `service` stages of the Dockerfile, unchanged. Only the command differs: it runs the start script, and no migrations          |
| `footnote-start.sh` | Writes the agents' signing key from the setting `FOOTNOTE_OAUTH_SIGNING_KEY` to a file only the service reads, then starts the service               |
| `vercel.json`       | Two services on one address: `api`, the image, and `web`, the web app as static files. The repository's security headers, and the function in `fra1` |

Vercel cannot pick a stage of a Dockerfile, and the Dockerfile ends with the web image, so the
service's stages are copied here. `tests/server/vercel-container.test.ts` fails when they drift
from the Dockerfile, or the headers and paths from the repository's `vercel.json`.

The service serves `/api/v1`, `/health`, `/mcp`, `/oauth` and `/.well-known`. Every other path is
the web app, built with `VITE_API_MODE=http` as for the web image.

## Before you start

- A Neon database set up and migrated as in [The database on Neon](../vercel/README.md#the-database-on-neon).
  The image runs no migrations when it starts: that would need the owner's password in the function.
  Run `npm run db:migrate` from your computer, as the owner on the direct address, before each
  deploy that brings a migration.
- The Vercel CLI, signed in to your team.

## 1. The project

```sh
vercel project create <name>
vercel project update <name> --framework container
```

Without the Container preset, Vercel finds `package.json` and runs `npm run build` instead of
building the image.

Under **Settings, Deployment Protection**, keep Vercel Authentication on for all deployments.
For an agent to connect, create a Protection Bypass for Automation secret, as in
[Vercel Authentication stops agents](../vercel/README.md#vercel-authentication-stops-agents).

## 2. The settings

Add these to the project's production settings. The database addresses and the key are sensitive.

| Setting                      | Value                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`               | `context_layer_api` on Neon's **pooled** address                                                        |
| `DATABASE_URL_SERVE`         | `context_layer_serve` on the pooled address                                                             |
| `FOOTNOTE_OAUTH_SIGNING_KEY` | A key made with `openssl genpkey -algorithm ed25519`, the whole text. Without it, agents cannot connect |
| `FOOTNOTE_JOBS`              | `off`. Vercel stops an idle instance, so the job runner would miss runs and keep Neon awake meanwhile   |
| `FOOTNOTE_TRUSTED_PROXIES`   | `vercel`. The demo's function sets it on its own, the image does not                                    |
| `FOOTNOTE_WEB_ORIGINS`       | The project's address, such as `https://<name>.vercel.app`                                              |
| `MCP_RESOURCE_URL`           | `https://<the same address>/mcp`                                                                        |
| `NODE_ENV`, `FOOTNOTE_AUTH`  | `development` and `demo` for the people picker. Or production with company sign-in                      |
| `FOOTNOTE_FIXED_TODAY`       | The day the demo's snapshot was taken                                                                   |
| `PORT`                       | `3000`, the port Vercel sends requests to                                                               |

Pipe a secret straight in, so it never lands in a file or your shell's history:

```sh
openssl genpkey -algorithm ed25519 | vercel env add FOOTNOTE_OAUTH_SIGNING_KEY --environment production --sensitive
```

With jobs off, the scheduled jobs never run, as on the function. The monthly partitions need the
step in [Agents](../vercel/README.md#agents).

## 3. The folder to deploy

From a clean checkout of the commit to deploy, at the repository's root:

```sh
npm ci
npm run build:vercel
D=$(mktemp -d)
mkdir -p "$D/api" "$D/web"
git archive HEAD package.json package-lock.json .npmrc scripts/check-node-version.mjs src db docs/help .dockerignore | tar -x -C "$D/api"
cp deploy/vercel-container/Dockerfile.vercel deploy/vercel-container/footnote-start.sh "$D/api/"
cp -R dist/web/. "$D/web/"
cp deploy/vercel-container/vercel.json "$D/"
```

`npm run build:vercel` builds the web app as Vercel serves it, and stops when its inline script no
longer matches the `Content-Security-Policy` in `vercel.json`.

## 4. Deploy

```sh
(cd "$D" && vercel link --yes --project <name> && vercel deploy --prod)
```

The first build of the image takes about a minute and a half, later ones under a minute.

To deploy a change in `main`, run steps 3 and 4 again from the new commit. Migrate the database
first when the change brings a migration.

A project that Vercel builds from Git skips that last case by itself: its ignored build step
(`scripts/vercel-ignore.ts`, [What builds](../vercel/README.md#what-builds)) builds every push to
`main` except one that changes `db/migrations`. Later pushes are skipped too, until the deployed commit changes, because each is compared with it. To resume, migrate the database, then run steps 3 and 4 from the commit to deploy: a CLI deploy carries no git commits, so it builds. **Redeploy** in the dashboard on a skipped commit is skipped again.

## 5. Check it

```sh
B='<the bypass secret>'
curl -H "x-vercel-protection-bypass: $B" https://<address>/health/ready
curl -H "x-vercel-protection-bypass: $B" https://<address>/.well-known/oauth-authorization-server
```

The first answers `"database":"ok"`, the second names the address as its `issuer`. In a browser,
`https://<address>/?x-vercel-protection-bypass=<secret>&x-vercel-set-bypass-cookie=true` opens
the app past Vercel's login.

Then check it as a visitor finds it, after every deploy, from a checkout of the deployed commit:

```sh
VERCEL_AUTOMATION_BYPASS_SECRET="$B" npm run footnote -- check https://<address>
```

It signs in as Ravi Kapoor, asks the README's question and needs Checked with the customs rule
first, then needs `/mcp` to ask an agent to sign in at this address. It ends with
`Footnote is ready: open https://<address>`, or names the step that failed and exits with 1
([Check that it is ready](../../docs/reference/cli.md#footnote-check)). The secret is sent
with every request and never printed.

## What to expect

- **A slower first request.** After about five minutes without a request, Vercel stops the
  instance. The next request waits for a new one: about 4.5 seconds, against about 1.6 for the
  function. Later ones take about 0.2 seconds.
- **Logs.** Vercel files a line under the request open on that instance when it is written. A line
  written while none is open may not show up.
- **The command is the image's.** Vercel ignores a service's `command`, so the start script is the
  one place to change what starts.

## Remove it

```sh
vercel project rm <name> --confirm-name <name>
```

Then delete its Neon branch or database.
