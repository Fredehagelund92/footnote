---
title: Where to run
line: Docker Compose, a cloud host or container platform, or Vercel for the demo, and what each one asks of you.
group: Run the service
order: 1
reviewed: 2026-11-05
---

Footnote has three parts: the service, the web app and a PostgreSQL 18 database. There are three ways to
run them. Docker Compose is the default, and [Try the demo](try-the-demo.md) uses it.
To run Footnote for your own team, run the same images on a host you choose. Vercel with Neon is only
for the demo.

|                          | Docker Compose                                                  | A cloud host or container platform                                                  | Vercel with Neon                                                        |
| ------------------------ | --------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| What it is for           | Trying Footnote on one computer                                 | Running Footnote for your own team, on AWS, Railway, Fly or another host            | The demo, and nothing else                                              |
| What you run             | `docker compose up`: PostgreSQL 18, the service and the web app | The service image, the web image and a managed PostgreSQL 18, behind an https proxy | A Vercel project with the service as a function, and a database on Neon |
| What you manage yourself | The computer, Docker, and the backups                           | The database, the https proxy, the keys, sign-in, backups and upgrades              | The demo's snapshot, its roles and its settings                         |
| What has been tested     | CI starts it with the demo                                      | CI boots the images in production mode. No named host has been tested               | Tests build the function and call it, without deploying it              |

## Docker Compose

[Try the demo](try-the-demo.md) installs it, [Use your own data](use-your-own-data.md) runs it on your own
semantic layer, and [Back up, restore and upgrade](back-up-restore-and-upgrade.md) keeps what people
wrote. `compose.yaml` sets `NODE_ENV` to `development`, which turns on the demo's people picker, so
keep both ports on this computer.

### The demo's settings

Set these in the shell, before `docker compose up` starts [the demo](try-the-demo.md):

| Setting             | Default | What it does                                                                                                             |
| ------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------ |
| `FOOTNOTE_WEB_PORT` | `8080`  | The web app's port on this computer                                                                                      |
| `FOOTNOTE_PORT`     | `3000`  | The service's port on this computer, where agents connect (`/mcp`)                                                       |
| `SEED_DEMO`         | `on`    | Loads the demo into a new, empty database. `off` starts empty: see [Use your own data](use-your-own-data.md#start-empty) |
| `CUBE_MODEL_DIR`    | Unset   | Your own Cube model's folder, read only: see [Use your own data](use-your-own-data.md)                                   |
| `DBT_MANIFEST_DIR`  | Unset   | The folder of your dbt project's `semantic_manifest.json`, read only: see [Use your own data](use-your-own-data.md)      |
| `MODELS`            | Unset   | `live` answers Ask and the test runs on a real model: see [Choose a model provider](model-providers.md)                  |

When 8080 or 3000 is taken by another program, move them, as in `FOOTNOTE_WEB_PORT=8081 FOOTNOTE_PORT=3001 docker compose up`. Docker Desktop refuses a taken port with an error. Colima may say nothing, and the other program then answers on that port. An agent then connects to the new service port, such as `http://localhost:3001/mcp`.

### From the published images

```sh
docker compose -f compose.yaml -f compose.images.yaml up
```

This pulls the images of the release your checkout names instead of building them, which takes about two minutes. They can be behind the code you cloned. The images are not published until the first release, so until then the command is refused: run `docker compose up`, which builds them from your checkout.

### What runs

| Part       | What it is                                                                                         | Address                  |
| ---------- | -------------------------------------------------------------------------------------------------- | ------------------------ |
| `db`       | PostgreSQL 18, with all the data, in the volume `footnote_db`                                      | None outside the network |
| `footnote` | The API, the MCP server for agents and the jobs, with keys and the secret store in `footnote_keys` | http://localhost:3000    |
| `web`      | The web app, served by nginx, which forwards `/api/v1` to the service                              | http://localhost:8080    |

A third volume, `footnote_no-model`, stays empty. It stands where your own model's folder goes when you name none.

### If the start goes wrong

#### Why does my own model's folder arrive empty?

When Docker cannot read the folder, the service refuses to start and says so in `docker compose logs footnote`. On a Mac, Docker Desktop shares only the folders under Settings, Resources, File sharing, and Colima shares your home folder unless told otherwise.

#### Why does the model provider refuse the key?

With `MODELS=live`, the service asks the provider at start whether it takes the key, which costs nothing. A wrong or revoked key is logged as `The model provider anthropic refused the key in ANTHROPIC_API_KEY (HTTP 401)`, and Ask then says the key was refused. The rest of the service works. Start it again with a key that works.

#### What if the demo is half loaded?

The start stops with `The demo is half loaded` and the cause. The demo is not retried: run `docker compose down --volumes`, then `docker compose up` again.

#### Why does the start refuse my own definitions after the demo?

The start stops with `holds the demo`, so your names are not mixed into the demo company. Run `docker compose down --volumes`, which deletes the demo's data, then start again with your folder named.

## A cloud host or container platform

This is the way to run Footnote for real people. It asks three things of a host: it runs containers,
keeps a folder between restarts, and ends https in front of them.

> **Not tested on a named host.** CI boots both images in production mode, against a stand-in
> sign-in provider and a PostgreSQL 18 container. The project has not tested them on AWS, Railway,
> Fly or a managed PostgreSQL, so this page gives no steps for any of them. Expect to work out the
> host's own part yourself.

[Run in production](run-in-production.md) has the steps, the settings and the proxy in front,
[the database guide](../db/README.md) says how to set up the roles, and
[Set up company sign-in](company-sign-in.md) has every sign-in setting.

### The service image on Vercel (beta)

The service image has run on one host so far: Vercel, as one function, with the web app beside it
as static files and the database on Neon. It runs the demo with the people picker, not Footnote for
a team, and needs two Vercel features in beta.
[The service image on Vercel](../deploy/vercel-container/README.md) has the files and the steps,
tested on Vercel only.

### The proxy in front

The proxy in front of the containers is now in [Run in production](run-in-production.md#the-proxy-in-front).

## Vercel with Neon

This runs Footnote's demo only. [Run the demo on Vercel and Neon](vercel.md) has the whole setup. It is
not a way to run Footnote for your own team.

## How you leave

Wherever it runs, it runs on machines you choose, and what people wrote can leave with you:

- **What agents read.** In Settings, Import and export, Export context saves what is published as one JSON file, which an import reads back ([Export an edition](administration.md#export-an-edition)). In Context, select items and choose Export, as Markdown or as a spreadsheet (CSV).
- **What happened.** In Settings, History log, Export saves every change, who made it and when, as JSON Lines.
- **Everything.** A database backup keeps it all, with every earlier version of each item ([Back up](back-up-restore-and-upgrade.md#back-up)).

It sends nothing about how it is used, and it checks for no licence and no update. It calls a model provider only when you set one up, reads the tools you connect without writing to them, and opens a public page only when someone pastes its link ([What leaves the service](security.md#what-leaves-the-service)).

The code is under the Apache License 2.0, so the copy you run stays yours to run and change.

With Docker Compose, `docker compose down --volumes` then removes it and its data.
