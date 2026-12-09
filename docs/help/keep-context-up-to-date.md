---
title: Rechecks
line: The Inbox cards for a context item that needs a recheck or was reported, and the ways to answer each.
group: Inbox
order: 5
minutes: 4
reviewed: 2026-12-05
open:
  label: Open the Inbox
  href: /inbox
---

A published context item has a check date. When the date passes, or a definition it relies on changes, the item needs a recheck, and agents are told it may be out of date. Your Inbox brings each one to you, with what someone reported, so the context agents read stays true.

![A card in the Inbox under Needs a recheck: Returns changed definition on 28 April 2026, in Sales. It says its check date passed on 2 October and agents are told it may be out of date. The item's text follows, and at the foot are Update it, More and Still true.](../images/docs/inbox-due-light.webp)

## Who gets these cards

The owners of a domain get the cards for the context items in it. Admins get them for every domain. In the Inbox they are under Needs a recheck and Reported.

## Needs a recheck: mark a context item as checked

The card says why the item is due:

- Its check date passed. Every item gets one when it is published: 90 days later, unless your workspace has set another number. An item about something still going on is checked again sooner.
- A definition changed. A connector read that a metric or dimension the item relies on changed in its tool, after the item was checked. The card names it and the day, and See the definition opens it beside the Inbox when you can read it.

When a definition the item uses is gone from its tool, the item's page says so under Needs a recheck, and Still true is refused: change the item instead.

Answer the card in one of three ways:

| Press          | When                       | What happens                                                                                                             |
| -------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Still true** | The item is right as it is | It counts as checked today, by you, and its next check date moves on                                                     |
| **Update it**  | Something in it changed    | The editor opens on the item, with writing help asking what changed. What you publish replaces it, with a new check date |
| **Archive**    | It no longer applies       | Agents stop getting it from the next question                                                                            |

**Archive** and **Ask someone who knows** are under the **More** button, beside Update it. The card leaves the Inbox, the next one opens, and Undo is offered for a moment. A card you answered is under All, as Done.

Not sure? Open **More**, press **Ask someone who knows** and paste the link to a colleague. Nothing is sent for you. The link opens one page that asks Is this still true?, with three answers: Yes, still true; It ended on a day; I don't know.

Their answer, their words and a link if they gave one show on the card under their name. Agents never get it, and the check is still yours: [When nothing is written yet](when-nothing-is-written-yet.md#ask-someone-who-knows) says more about the link.

Many at once: in Context, tick the items you opened and choose Confirm again under More on the bar. Each counts as checked today, by you. A driver comes up for a check every 90 days, like any item: its card is in the Inbox, and its row on a metric's page says Needs a recheck.

Until someone answers, an answer that uses the item starts with Outdated: see [Answer lines](answer-lines.md). In Ask, an owner sees Still true and Edit beside the item, in its row under the answer. The item's own page shows Needs a recheck too, with Still true beside it.

## Reported

Someone said an item is wrong or unclear, from Ask or from a chat with an agent. The card starts with who sent it, from where and when, and quotes what they wrote under their name. A report from an agent names the kind of agent, such as Claude Code, never the person it answered. Agents keep getting the item until it changes.

A report from Ask shows the question they asked. Try this question opens Ask beside the Inbox with it typed in, so you see the answer as it is for you before you change anything. It also shows the words they suggest and the link they sent, if they gave them. Their words wait as a suggestion on the item, and Review the suggestion opens it, to publish or not.

- Open the context item to read it, and change it if they are right.
- **Not a problem** closes the report when the item is right as it is. The item stays as it is.

When an agent found nothing at all, the card is under Nothing written yet instead: [When nothing is written yet](when-nothing-is-written-yet.md).
