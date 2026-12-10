---
title: Try the demo
line: The quick start. Install the demo on your computer with Docker, ask it a question, and connect Claude Code to it.
group: Get started
order: 2
reviewed: 2026-12-06
---

The quick start: install Footnote on your own computer with its demo, ask the question the demo is built around, and connect Claude Code to it. You need Docker, and the first start can take ten minutes. Its words are explained in [What it is](help/what-it-is.md).

> **Only for trying it on one computer.** Anyone who reaches it can sign in as an admin, and nothing is encrypted. Keep both ports on this computer, and put no company data in it.

## Install and start it

You need Docker Engine 25 or later with Compose v2: Docker Desktop, Colima or Docker on Linux.

```sh
git clone https://github.com/Fredehagelund92/footnote.git && cd footnote
docker compose up
```

The first start builds the images from the code you cloned and loads the demo, which can take ten minutes. To pull a release's published images instead, which takes about two minutes, start it [from the published images](where-to-run.md#from-the-published-images).

It runs on your computer with invented data and calls no AI service. Ctrl+C stops it, and `docker compose down --volumes` also removes its data, so the next start loads the demo again. Its settings, such as its ports, what runs, and what to do when the start goes wrong are in [Where to run](where-to-run.md#docker-compose).

When the start is done it says `Footnote is ready: open http://localhost:8080`. Its `ready` service has then signed in as Ravi Kapoor, asked the question below and got Checked with the customs rule first, and found the address for agents asking them to sign in ([`footnote check`](reference/cli.md#footnote-check)). When a step fails, it says which one and stops instead.

To check it from another terminal, `docker compose ps` shows each part `healthy`, and `docker compose logs footnote` shows what the start did.

## Ask the question

1. Open http://localhost:8080. You are Ravi Kapoor, the admin of an invented outdoor-gear retailer. A line under the header says so and names the first question to try. Close it with the cross and it stays closed in this browser.
2. Open **Ask** and ask _How did orders in Norway change in October 2026?_ To see Not found, ask one nobody wrote about, such as _Why did revenue drop in Germany last week?_
3. The answer is marked Checked and puts the customs rule first.

Checked is one of six [answer lines](help/answer-lines.md): each says what an answer rests on. Here it rests on a [context item](help/what-it-is.md#context-item), a short note about a number, that Jon Abara, the [owner](help/what-it-is.md#owner) of Sales, checked and published. [Write context](help/write-context.md) shows that item, part by part.

## Look around

The demo is a retailer that sells in twelve countries: its people, [domains](help/what-it-is.md#domain) and context items with their history, [suggestions](help/what-it-is.md#suggestion) waiting for review, and the questions agents asked over the past weeks.

**View as**, in the top right corner, shows the same company as Jon Abara, who owns Sales, or as Maria Lindqvist, who can read and suggest. Jon's Inbox holds suggestions waiting for him: [Review a suggestion](help/review-a-suggestion.md) says what he does with them. Sign out to pick any other demo person.

The demo also holds a few [drivers](help/definitions.md#what-moves-a-metric): what owners say moves a metric. Open Net revenue in Definitions and look at **What moves it**. Gross sales, Returns and Discount cost make it up, and it moves Gross margin and Return on ad spend in turn. It says Beta because drivers are new. Agents and Ask read them when a question asks why.

Switching person can take a few seconds on the hosted demo: the page dims under "Switching to" and the person's name until it is done.

`compose.yaml` runs the service in development mode for the demo's people picker, where anyone can sign in as anyone. The service image on its own starts in production mode, with company sign-in: see [Run in production](run-in-production.md).

## Connect Claude Code

With the demo running:

```sh
claude mcp add --transport http footnote http://localhost:3000/mcp
```

Then run `/mcp` in Claude Code, choose **footnote**, and choose **Authenticate**. Your browser opens Footnote: choose a demo person and **Allow**. Ask it how orders in Norway changed in October 2026. Other agents are in [Connect an agent](help/connect-an-agent.md).

## What next

- [Use your own data](use-your-own-data.md): your own semantic layer, with no demo data.
- [Choose a model provider](model-providers.md): Ask on a real model.
- [Back up, restore and upgrade](back-up-restore-and-upgrade.md): keep what people wrote.
- [Set up your workspace](help/set-up-your-workspace.md): the four steps of a new, empty workspace.
- [What's new](help/changelog.md): the changes people notice, newest first.
