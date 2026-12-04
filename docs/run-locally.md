---
title: Run it locally
line: Run Footnote on your own computer, with Docker to try it or from a clone to change it, and check that it is ready.
group: Get started
order: 3
reviewed: 2026-12-01
---

There are two ways to run Footnote on your own computer. Both end the same way: `footnote check` asks the demo a real question and says when Footnote is ready.

|                      | With Docker                                    | From a clone                                     |
| -------------------- | ---------------------------------------------- | ------------------------------------------------ |
| What it is for       | Trying Footnote, or trying it on your own data | Changing Footnote itself                         |
| What you need        | Docker                                         | Node 26 and npm 11                               |
| What you run         | `docker compose up`                            | `footnote dev`, or each part in its own terminal |
| A change to the code | Built again on the next start                  | Shows at once                                    |

> **Only for one computer.** Both run the demo's people picker, where anyone can sign in as anyone, an admin included. Keep the ports on this computer, and put no company data in it.

## With Docker

You need Docker Engine 25 or later with Compose v2: Docker Desktop, Colima or Docker on Linux.

```sh
git clone https://github.com/Fredehagelund92/footnote.git && cd footnote
docker compose up
```

The first start builds Footnote from the code you cloned and loads the demo, which can take ten minutes. When it is done, it checks itself and says:

```text
Footnote is ready: open http://localhost:8080
```

Open http://localhost:8080. [Try the demo](try-the-demo.md) has the question to ask and connects Claude Code, and [Your own data](use-your-own-data.md) runs it on your own semantic layer.

Ctrl+C stops it. `docker compose down --volumes` also deletes its data, so the next start loads the demo again.

## From a clone

This is for people who change Footnote. The service and the web app run from the code in your clone: the web app shows a change at once, and the service starts again by itself.

1. Get Node 26 and npm 11. The clone's `.nvmrc` names the Node version, so with nvm, run `nvm use`.
2. Get PostgreSQL 18 running. On macOS with Homebrew:

   ```sh
   brew install postgresql@18 && brew services start postgresql@18
   ```

3. In the clone, fetch the packages and copy the example settings:

   ```sh
   npm ci
   cp .env.example .env.local
   ```

   The example settings sign in to PostgreSQL without a password, as Homebrew's PostgreSQL allows. Elsewhere, change the database addresses in `.env.local`.

4. Get the database ready. This makes Footnote's database and its roles, and loads the demo. It takes a minute or two, and is safe to run again.

   ```sh
   npm run db:migrate
   ```

5. Start the service. It answers at http://127.0.0.1:3000.

   ```sh
   npm run dev:server
   ```

6. In a second terminal, start the web app. It opens at http://localhost:5173, and reads the service you started.

   ```sh
   npm run dev:http
   ```

Ctrl+C in each terminal stops them. The demo stays in the database for the next start.

To work only on screens, `npm run dev` runs the web app on invented data in the browser, with no service and no database.

### When a port is taken

Move the service in `.env.local`. Set `PORT`, and `MCP_RESOURCE_URL` to the same port, as in `http://localhost:3001/mcp`. Then start the web app on another port too, and tell it where the service is:

```sh
FOOTNOTE_API_URL=http://127.0.0.1:3001 npm run dev:http -- --port 5174
```

The service takes changes only from the web app's own address, so also set `FOOTNOTE_WEB_ORIGINS=http://localhost:5174` in `.env.local`.

### In one terminal, with nothing else installed

`footnote dev` runs the same service and web app from your clone, on a PostgreSQL 18 of the clone's own, after `npm ci`. It skips steps 2 to 6:

```sh
npm run footnote -- dev
```

It starts each part once the one before answers, asks the real question below, and says `Footnote is ready` only once the answer is Checked. Then it opens the web app in your browser, and the demo signs you in as Ravi Kapoor, its admin. A browser already signed in as someone else stays as that person. Ctrl+C stops what it started.

`--live` uses real models, asking for the provider's key when it is not set, and `footnote connect claude` adds it to Claude Code. The first run downloads PostgreSQL and builds the demo, which takes one to a few minutes; later runs take seconds. [The footnote command](reference/cli.md#footnote-dev) also shows its status and logs, stops it, and resets the demo.

## Check that it is ready

In a third terminal, in the clone:

```sh
npm run footnote -- check
```

It signs in as Ravi Kapoor, the demo's admin, and asks _How did orders in Norway change in October 2026?_ The answer must be Checked, with the customs rule first. Then the address agents connect to must ask an agent to sign in. It prints each step, and ends with:

```text
Footnote is ready: open http://localhost:5173
```

When a step fails, it says what it got and stops there. `docker compose up` runs the same check for you. To run it again yourself, from a clone with Node:

```sh
npm run footnote -- check http://localhost:8080 --mcp http://localhost:3000/mcp
```

[The footnote command](reference/cli.md#footnote-check) has every option of the check, and every other command.
