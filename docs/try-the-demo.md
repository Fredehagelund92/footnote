---
title: Try the demo
line: The quick start. Install the demo on your computer with Docker, ask it a question, and connect Claude Code to it.
group: Get started
order: 2
reviewed: 2026-11-20
---

The quick start: install Footnote on your own computer with its demo, ask the question the demo is built around, and connect Claude Code to it. Its words are explained in [What it is](help/what-it-is.md).

## What you will see

![Three steps in Ask on the demo. One: Ask offers two questions to try, How did orders in Norway change in October 2026, and one nobody wrote about, Why did returns in Sweden jump in March 2023. Two: the Norway question is answered Checked, and its first item says online sales to Norway stopped in August 2026 under a new customs rule. Three: the Sweden question is answered Not found: nothing written covers Returns and Sweden, and Sales is owned by Jon Abara and Sofia Brandt.](images/docs/try-the-demo-light.webp)

Connected to the demo, Claude Code gives the same reason for Norway, says the owner of Sales checked it and when, and gives no figure, as Footnote holds none. It takes Docker, two commands to start it, a press in the browser, and one command to connect Claude Code. The first start can take ten minutes.

> **Only for trying it on one computer.** Anyone who reaches it can sign in as an admin, and nothing is encrypted. Keep both ports on this computer, and put no company data in it.

## Install and start it

You need Docker Engine 25 or later with Compose v2: Docker Desktop, Colima or Docker on Linux.

```sh
git clone https://github.com/Fredehagelund92/footnote.git && cd footnote
docker compose up
```

The first start builds the images from the code you cloned and loads the demo, which can take ten minutes. Footnote has not had its first release yet, so there are no published images to pull instead.

It runs on your computer with invented data and calls no AI service. Ctrl+C stops it, and `docker compose down --volumes` also removes its data, so the next start loads the demo again. Its settings, such as its ports, what runs, and what to do when the start goes wrong are in [Where to run](where-to-run.md#docker-compose).

To check it from another terminal, `docker compose ps` shows each part `healthy`, and `docker compose logs footnote` shows what the start did.

## Ask the question

1. Open http://localhost:8080. You are Ravi Kapoor, the admin of an invented outdoor-gear retailer. A line under the header says so and names the first question to try. Close it with the cross and it stays closed in this browser.
2. Open **Ask** and ask _How did orders in Norway change in October 2026?_ Under the box, the same question is a button you can press. A second button asks one nobody wrote about, which shows Not found.
3. The answer is marked Checked and puts the customs rule first.

Checked is one of six [answer lines](help/answer-lines.md): each says what an answer rests on. Here it rests on a [context item](help/what-it-is.md#context-item), a short note about a number, that Jon Abara, the [owner](help/what-it-is.md#owner) of Sales, checked and published. [Write context](help/write-context.md) shows that item, part by part.

## Look around

The demo is a retailer that sells in twelve countries: its people, [domains](help/what-it-is.md#domain) and context items with their history, [suggestions](help/what-it-is.md#suggestion) waiting for review, and the questions agents asked over the past weeks.

**View as**, in the top right corner, shows the same company as Jon Abara, who owns Sales, or as Maria Lindqvist, who can read and suggest. Jon's Inbox holds suggestions waiting for him: [Review a suggestion](help/review-a-suggestion.md) says what he does with them. Sign out to pick any other demo person.

Switching person can take a few seconds on the hosted demo: the page dims under "Switching to" and the person's name until it is done.

`compose.yaml` runs the service in development mode for the demo's people picker, where anyone can sign in as anyone. The service image on its own starts in production mode, with company sign-in: see [Run in production](run-in-production.md).

## Connect Claude Code

With the demo running:

```sh
claude mcp add --transport http footnote http://localhost:3000/mcp
```

Then run `/mcp` in Claude Code, choose **footnote**, and choose **Authenticate**. Your browser opens Footnote: choose a demo person and **Allow**. Ask it how orders in Norway changed in October 2026. Other agents are in [Connect an agent](help/connect-an-agent.md).

> **Tried in December 2026.** Once, on the demo, with Claude Code and Claude Sonnet 5.5. Check that the answer names the customs rule, says the owner of Sales checked it and gives the date, and makes up no figure. If it asks for Norway by a name the demo does not use, it is told the names it may use, and asks again.

## Test your own agent

Before you install anything, ask the agent you use today, the one that reads your data:

```text title="The prompt"
Orders in our biggest market fell last month. Explain why, and for each reason say who confirmed it and when.
```

Count the reasons that come with a name and a date, and the ones it had to guess. Then connect it to the demo, as above, and ask about Norway again.

> **Tried in December 2026.** Once each, with Claude Code and Claude Sonnet 5.5. With no tools, it said it had no data and did not guess. With the demo connected, it gave each context item that applied, with the owner who checked it and the date. It then asked for the figures, to know which market is the biggest, as the demo holds none.

## How you leave

`docker compose down --volumes` removes it with its data. The demo itself calls no AI service and sends nothing about how it is used. An agent you connect sends what it reads to its own model provider. A team that runs it for real takes its context with it, as [Where to run](where-to-run.md#how-you-leave) says.

## What next

- [Use your own data](use-your-own-data.md): your own semantic layer, with no demo data.
- [Choose a model provider](model-providers.md): Ask on a real model.
- [Back up, restore and upgrade](back-up-restore-and-upgrade.md): keep what people wrote.
- [Set up your workspace](help/set-up-your-workspace.md): the four steps of a new, empty workspace.
- [What's new](help/changelog.md): the changes people notice, newest first.
