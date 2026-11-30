---
title: Write with your agent
line: Tell Claude or another agent what happened, and it writes the context item with you, as your draft.
group: Context
order: 3
minutes: 5
reviewed: 2026-11-30
open:
  label: Write context
  href: /context/new
---

Tell Claude or another agent what happened, and it writes the context item with you. It saves it as your draft, you both change the same draft, and nothing is sent until you send it.

## Before you start

Connect your agent once, as [Connect an agent](connect-an-agent.md) says. It writes only your own drafts, as you, with write_draft, and reads them back with read_draft. An admin can switch either off for an agent in Agents and access.

## Start from the app

Open **Context** and choose **Write context**. In the editor's More menu, an item names your agent:

- Write with Claude opens Claude's app on a new chat, with the prompt in the box. Read it, and send it.
- Write with Cursor, or the name of another agent you connected, copies the prompt for you to paste into it. An agent that reports only a technical name, such as a proxy, shows as Write with your agent.
- Write with your agent, when none of yours may write a draft yet, opens Connect an agent.

<!-- include write-prompt -->

```text title="What Write with Claude sends"
Write a context item with me. Ask me what happened, when, and where it is written down, two questions at a time at most. Then save it as my draft with write_draft and give me the link. I may change the draft there too, so read it with read_draft before each change. Don't send it: I send it for review when it is ready.
```

<!-- /include -->

The same button is under a Not found answer in Ask, for an owner of its domain. There the prompt names what the item is about, its metrics, values and dates, and never the question anyone asked. On a draft you saved, it asks your agent to go on with that draft.

## Start from your agent

Just say it in the chat, such as: Write a context item about the stop in Norway; the customs notice is attached. In Claude Code, the prompt is also a command: type /footnote:write_context, and what it is about.

## Work on it together

Your agent asks what it needs, two questions at a time at most, saves the draft and gives you its link. Open it beside the chat. Only you see it, as with any draft of yours, and agents answering questions never get it.

Change what you like there, then write to your agent. It reads the draft again before each change, so it keeps your words and changes only the rest.

Your agent sees your changes only when you write to it. It looks again then, not while you type.

When it is ready, publish it in a domain you own, or send it to the domain's owners, from the draft's page, as [Write context](write-context.md) says. Your agent never sends it on its own.

## When your agent changes it

- While the draft is open, the app looks for your agent's changes every few seconds, and when you come back to the window. What it changed comes in, and a line says so, such as Claude changed Title and When, 20 seconds ago. Undo, on that line, puts those fields back as they were.
- A field you are writing in keeps your words. Your agent's version waits under it, to use or to leave: Keep mine leaves it.
- A small mark beside a field means only your agent has written it, and nobody has read it yet. It goes once you change the field.

## Your drafts in the Inbox

Drafts you imported, drafts your agents wrote for you, and drafts you haven't saved for 30 days, wait on one card in your Inbox, Your drafts.

An agent can turn a page of your wiki into several drafts at once, and sends none of them: you read them here and publish them together. Its one button publishes each where you may and sends the rest to the owners of their domains. A draft that needs a fix first stays, with what it needs.

Open a draft on the card to read it in the card's place. The bar says where you are, such as 5 of 21, and J and K go to the next draft and the one before. Esc, or the arrow beside 21 drafts, goes back to the list where you left it.

Publish it with Enter, Edit it, or choose Don't publish, which deletes it at once with Undo. Then the next draft opens.

When someone leaves the workspace, nobody can read their drafts any more. An admin can delete them in **Settings**, then **Advanced**, by how many there are.

## In Claude's app, use a Project

Claude's app has no instructions file. In a Project, open its instructions and paste the line that Connect an agent gives under Claude, so Claude checks your context first in every chat of that Project.
