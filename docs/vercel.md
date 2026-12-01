---
title: Vercel and Neon
line: The web app as static files, the service as one function, and PostgreSQL 18 on Neon.
group: Run the service
order: 4
reviewed: 2026-11-29
---

Run the demo as a Vercel project with its database on Neon. To run it for your own team, see [Where to run Footnote](where-to-run.md) instead.

> **Keep it behind a login.** This is a hosted trial, not a public demo. Anyone who can open the deployment can pick any person, an admin included, and change settings. Keep it behind [Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication), so only your team gets in.

## What runs where

| Part                | Where                | What it is                                                                    |
| ------------------- | -------------------- | ----------------------------------------------------------------------------- |
| The web app         | Vercel's CDN         | The same build the web image serves                                           |
| The service         | One Vercel function  | The same service, answering `/api/v1`, `/health` and the agents' doorway      |
| The database        | Neon, PostgreSQL 18  | Reached through Neon's connection pooler, as `context_layer_api`              |
| The demo, as a file | Your computer, or CI | The demo seeded on a PostgreSQL you are a superuser of, then restored on Neon |

The web app and the function share one address, so the session cookie works as it does behind the web image.

## What the function leaves out

- **Scheduled jobs.** An instance is frozen between requests, so jobs never run. A demo reset from its snapshot does not need them.
- **The Cube compiler.** Integrations cannot read or check a Cube model. With `CUBE_MODEL_DIR` unset, it serves the demo's definitions.

Inbox items still arrive with the change that makes them.

## Agents

The function serves the MCP server at `/mcp` and the login server agents sign in with, at `/oauth` and `/.well-known`, once the project has a signing key. Then Connect an agent offers the address, and says Connected once a person approves an agent in the browser.

1. Make the key once, on your computer:

   ```sh
   openssl genpkey -algorithm ed25519 -out footnote-oauth-key.pem
   ```

2. Add the file's whole text, from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----`, as the project's sensitive setting `FOOTNOTE_OAUTH_SIGNING_KEY`. Then delete the file.
3. Deploy again.

Every instance signs with that one key, so a token one instance signed works on all of them. Without it, the function serves neither server, and Connect an agent says this workspace has no address for agents.

A new key ends every connection: each agent signs in again.

Each call an agent makes is logged in a table split by month, and the scheduled job that adds next month's part never runs here. A new snapshot each month adds them, or run this as `context_layer_api` on the direct address:

```sh
psql '<context_layer_api, on the direct address>' -c "select cl_ensure_delivery_partitions(2), cl_ensure_request_partitions(2)"
```

### Vercel Authentication stops agents

An agent signs in with requests of its own, which carry no Vercel login. Vercel Authentication answers them with its own sign-in page, so the agent never reaches Footnote. There are two ways through:

- **Claude Code, with the bypass secret.** In the project's settings, under Deployment Protection, create a Protection Bypass for Automation secret. Add the server with it, and every request Claude Code makes gets through, signing in included:

  ```sh
  claude mcp add --transport http footnote https://<address>/mcp \
    --header "x-vercel-protection-bypass: <secret>"
  ```

  The person who approves the agent in the browser is signed in to Vercel already. Anyone with the secret gets past Vercel's login, so share it as you would a password. The Claude and ChatGPT apps cannot send a header, so they cannot connect this way.

- **A public address.** Set Vercel Authentication to protect previews only. Every agent can then connect, and so can anyone with the address, who can then pick any person, an admin included.

## Build

`npm run build:vercel` builds the web app and bundles the service into one file. `vercel.json` sets the rest, with the function in Frankfurt (`fra1`) and 60 seconds to answer.

The build also checks the page's inline script against the `Content-Security-Policy` in `vercel.json`. When they differ, it stops and prints the `script-src` to put there.

To see what Vercel would build without deploying, run `vercel build` in a copy of the repository that is linked to a project.

### Only a release builds

The demo builds only for a release. The ignored build step in `vercel.json` skips every push and every pull request. Production builds a commit only when its version has its release tag and the deployment it replaces runs an older one. A redeploy of the commit already deployed builds, and so does production's first deployment.

A tag starts no build on Vercel, so after a release the **App on Vercel** job in `release.yml` calls the project's deploy hook, which builds `main` with the new version.

To connect it, once, a maintainer creates a deploy hook for `main` in the project's **Settings, Git**, and adds its address as the repository secret `APP_DEPLOY_HOOK`. Without the hook the job says so in the run, and the next push to `main` builds the release.

## The database on Neon

Create the Neon project in the same region as the function: AWS Europe Central 1 (Frankfurt) for `fra1`. Choose PostgreSQL 18, which the migrations need.

### Roles

1. In the Neon console, create `context_layer_owner`, and a database `footnote` that it owns.
2. Connect as `context_layer_owner` and create the three runtime roles, each with a long random password of its own:

   ```sql
   create role context_layer_api login password '<password>' nosuperuser nocreaterole noinherit nobypassrls nocreatedb;
   create role context_layer_serve login password '<password>' nosuperuser nocreaterole noinherit nobypassrls nocreatedb;
   create role context_layer_readonly login password '<password>' nosuperuser nocreaterole noinherit nobypassrls nocreatedb;
   ```

Use SQL rather than the console for these. A role made in the console is a member of `neon_superuser`, and `npm run db:snapshot` refuses a runtime role with that much power.

Keep the passwords in your password manager and in the project's settings, never in a file in the repository.

### The demo, from a snapshot

The demo seed needs a superuser, and Neon has none. So seed it on a PostgreSQL 18 you are a superuser of, such as a local one, and restore the file as the owner.

```sh
# 1. Seed the demo in a scratch database and write it to a file (about 3 MB, a minute or two).
DATABASE_URL_BOOTSTRAP=postgres://<superuser>@localhost:5432/postgres \
  npm run db:snapshot -- take --file footnote-demo.dump --model vercel-gateway:anthropic/claude-haiku-5.5

# 2. Restore it into the empty database on Neon, as the owner, on the direct address.
DATABASE_URL_MIGRATE='postgres://context_layer_owner:<password>@<endpoint>.eu-central-1.aws.neon.tech/footnote?sslmode=require' \
  npm run db:snapshot -- restore --file footnote-demo.dump
```

- `--model` sets every model role but the judge to that provider and model, so the service can start with real models. Without it, the file keeps the defaults, which need `ANTHROPIC_API_KEY`.
- `restore` refuses a database that already holds anything.
- Use Neon's direct address for `restore`, `reset` and `npm run db:migrate`, never the pooled one, with `-pooler` in its host. They need a session of their own.

### Reset the demo

This drops everything the owner owns in that database, including anything you added beside the demo, and restores the file. It refuses a database that holds anything but the demo.

```sh
DATABASE_URL_MIGRATE='<the owner, on the direct address>' npm run db:snapshot -- reset --file footnote-demo.dump
```

With Neon branches, the reset can be Neon's own: restore the file into a branch `golden`, make the branch the function reads (`live`) its child, and reset `live` from its parent. The addresses stay the same.

The demo's story is told relative to the day it was seeded, and its partitions run a few months ahead. Take a new snapshot every month, and with each release that adds a migration.

## The project's settings

Set these as the project's environment variables in Vercel. A key or password goes in only there.

| Setting                        | Value                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                 | `context_layer_api` on Neon's **pooled** address, with `?sslmode=require`                                          |
| `DATABASE_URL_SERVE`           | `context_layer_serve` with its own password, on the pooled address                                                 |
| `FOOTNOTE_WEB_ORIGINS`         | The deployment's address, such as `https://footnote-demo.vercel.app`. A preview address needs its own value        |
| `MCP_RESOURCE_URL`             | `https://<the same address>/mcp`, the address agents connect to                                                    |
| `FOOTNOTE_OAUTH_SIGNING_KEY`   | The login server's key, for [agents](#agents). Without it, agents cannot connect                                   |
| `NODE_ENV` and `FOOTNOTE_AUTH` | `development` and `demo` for the people picker. Or production with [company sign-in](company-sign-in.md)           |
| `MODELS`                       | `live` for Ask's own words from a real model. Start-up refuses until each role's provider has its key              |
| `VERCEL_AI_GATEWAY_API_KEY`    | The key of the AI Gateway, with a budget on that key. Ask still answers without the model when the budget is spent |
| `FOOTNOTE_FIXED_TODAY`         | The day the snapshot was taken, so the demo's today stays its own. Refused in production                           |
| `LOG_LEVEL`                    | `info` unless set                                                                                                  |

The function sets `FOOTNOTE_TRUSTED_PROXIES=vercel` unless you do, and keeps its own files in `/tmp`.

A pull request gets no preview ([Only a release builds](#only-a-release-builds)). A preview you deploy yourself needs its own `FOOTNOTE_WEB_ORIGINS`, because a change from any other address is refused.

## Callers' addresses and request limits

Every request reaches the function through Vercel's edge. `FOOTNOTE_TRUSTED_PROXIES=vercel` believes that one hop and counts by the address the edge writes in `X-Forwarded-For`. So each visitor has a count of their own, and nobody can lock out sign-in for everyone else.

- Setting it to an empty value overrides the default, and every caller then shares one count.
- Never set `vercel` where anything but Vercel's edge connects. It believes whoever connects, so a caller could name any address and never be limited.
- The counts live in each instance, so a visitor may get more through at busy times. For a hard limit, add a rate limit rule in Vercel's firewall.

## Connections to the database

Each instance keeps at most five connections for the app and five for agents, on Neon's pooled address. Vercel closes idle ones before it freezes an instance, so a frozen instance holds none.

Neon's compute sleeps after five minutes with no queries. A new connection waits up to 15 seconds for it to wake, so the first visitor after a quiet spell waits a moment rather than gets an error.

## Check a deployment

```sh
curl https://<address>/health/ready
```

It answers `"database":"ok"` once the function reaches Neon. A `503` with "The service could not start" means a setting is wrong, and the function's log names it.

With the signing key set, check the doorway for agents:

```sh
curl https://<address>/.well-known/oauth-authorization-server
curl -i -X POST https://<address>/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}'
```

The first names the address as its `issuer`. The second answers `401` with a `WWW-Authenticate` line that points at `/.well-known/oauth-protected-resource/mcp`.

After every deploy, check the demo as a visitor finds it, from a checkout of the deployed commit:

```sh
VERCEL_AUTOMATION_BYPASS_SECRET='<the bypass secret>' npm run footnote -- check https://<address>
```

It signs in as Ravi Kapoor, asks the README's question and needs Checked with the customs rule first, then needs `/mcp` to ask an agent to sign in at this address. It ends with `Footnote is ready: open https://<address>`, or names the step that failed and exits with 1 ([Check that it is ready](administration.md#check-that-it-is-ready)).

The secret is the Protection Bypass for Automation one ([Vercel Authentication stops agents](#vercel-authentication-stops-agents)); it is sent with every request and never printed. Leave it out when Vercel Authentication is off.

The first request after a quiet spell waits for Neon to wake, so the first step can take seconds.

To see Ask's words arrive a sentence at a time, sign in as a person and ask a question about a metric.
