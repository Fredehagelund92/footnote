---
title: Context
line: What a context item is, its four kinds, an example part by part, and the pages on writing one.
group: Context
order: 1
minutes: 7
reviewed: 2026-12-04
open:
  label: Open Context
  href: /context
---

Context holds the short notes your team writes about the numbers, each one checked by its owner.

![The context item Online sales to Norway stopped on 4 August 2026, as its page shows it. A label, Who checked it, and when, marks the line at its foot: Sales, owned by Jon Abara and Sofia Brandt, checked 3 Oct 2026.](../images/docs/hub-context-light.webp)

## Overview

A context item is one short note about a number: what happened, where it applies, from when, and who checked it. Anyone in the workspace can write one. The owners of its domain publish it, and agents read only what is published.

## What a context item is

<!-- include word: Context item -->

One thing agents should know about the numbers: an event, a warning, a rule or a guide. A driver says what moves a metric. Each has a source and a check date.

<!-- /include -->

Each one belongs to a [domain](what-it-is.md#domain), and its [owner](what-it-is.md#owner) publishes it. Agents read only what is published.

## The four kinds

<!-- include kinds -->

- **Event**: Something that happened on a date, like a stop or a new rule.
- **Warning**: A limit or problem agents should know, like late or missing data.
- **Rule**: A fixed way to read the numbers, like a house rule.
- **Guide**: What to check before you explain a change.

<!-- /include -->

A new context item starts as an Event. Pick another kind under Kind when it is one.

A fifth kind, the Driver, says what moves a metric, as its owner says, with a source: "Higher Sessions, higher Orders".

It names the metric that moves, the metric it moves and which way, and its title is that sentence. It holds everywhere and always unless you narrow it, and it always has a check date. For now a driver comes in through an item file. Agents don't get drivers yet.

Context lists drivers with the rest, and Drivers above the list shows them on their own: see [Drivers](#drivers).

## An example

The demo's item about the stop in Norway, owned by Sales, has every part. Here its dates leave out the year.

![The context item Online sales to Norway stopped on 4 August 2026, as its page shows it: its text, the line it quotes from the customs notice, its domain, owners and when it was last checked, its source, and beside it what it links to and its history.](../images/docs/item-light.webp)

| Part                    | In the example                                                                                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kind                    | Event                                                                                                                                                                       |
| Title                   | Online sales to Norway stopped on 4 August                                                                                                                                  |
| What agents should know | A new customs rule stopped all online sales to Norway, so orders there fell to almost nothing. There are no stores in Norway, so the webshop was the only way to buy there. |
| Applies to              | Orders, Units sold and Gross sales, in Norway                                                                                                                               |
| When                    | From 4 August, still going on                                                                                                                                               |
| Source                  | A link to the customs notice, and the line copied from it, which says parcels from webshops outside Norway are held at the border                                           |
| Check date              | Set for you. Once it passes, the item needs a recheck.                                                                                                                      |
| Don't conclude          | Fewer orders in Norway after 4 August do not mean fewer customers.                                                                                                          |

The same news, written weakly:

| Part                    | In the weak item              | What is missing                                                       |
| ----------------------- | ----------------------------- | --------------------------------------------------------------------- |
| Title                   | Norway is down                | What is down, what happened, and when                                 |
| What agents should know | Sales in Norway dropped a lot | The cause, and how to compare the weeks before and after it           |
| Applies to              | Nothing                       | The metrics and the values, so agents know which questions it answers |
| Source                  | Nothing                       | A link anyone can open, so an owner can check it                      |
| Don't conclude          | Nothing                       | The line that stops an agent from blaming the drop on customers       |

## Find context

Press **Filter**, or F, above the list and type a few letters of what you want: "nor" finds Norway in Market, "ord" finds the metric Orders. Each value shows how many items it would show. Pick it, and it becomes a chip, such as "Metric is Orders".

- Several values in one chip keep any of them: "Market is any of Norway, Sweden".
- Two chips keep only what both keep: Orders, in Norway.
- Press "is" on a chip to leave those items out instead.
- Press a chip's name to change its values, or its cross to take it off. **Clear all** takes every chip off.

Two shortcuts set a chip for you. A metric or a value in a row's Applies to adds itself as a chip: point at it and its icon turns into a funnel, with "Filter by Norway" beside it.

While its filter is on it looks pressed, and pressing it again takes the filter off. Tab reaches it too, and the row's More menu has "Filter by" for each name in the row. On Definitions, the count of context about a metric opens this list with that metric chosen.

## Drivers

Press Drivers above the list, beside All and Conflicts, to see every driver under the metric it moves. Each row says which way, the metric that moves and why, where it holds, how its owner knows, and its status. How its owner knows is Part of the calculation, Shown by its source, or Believed.

A driver whose own metric has drivers opens with the arrow before its name, a step deeper each time. Filter and search work as on All, and Kind in Filter has Driver on All too.

Each driver comes up for a check every 90 days. Open the ones that are due, tick them, and press Confirm again on the bar: each counts as checked today, by you. It takes only the ones you opened.

## A name's card

Everywhere else, a metric, a dimension, a value, a domain or a person shows a small card when you point at it, Tab to it or tap it on a phone. The card says what the name is, what it means, its other names, and how many context items apply to it, with Show in Context to see them in this list.

A click, Enter, or Open in the card opens the name:

- A metric or a dimension opens its definition in the side panel. In a side panel it opens in the same panel, with a way back to the item you came from; the browser's Back and H go back too.
- A value, such as Norway, opens its dimension's definition at the value, lit. A value has no page of its own yet.
- A domain opens its page in Settings, and a person their page in People, for those who can open Settings there.

On a phone a tap shows the card first, with Open in it. In the History window a click shows the card only, and its Open closes the window before it goes.

The address keeps the chips, so a link shows the same list to anyone you send it to. When nothing matches, the list names each chip and how many items you would see without it. Press one to take it off.

## Pages in Context

- Add a context item, what to put in each field, drafts, and waiting for review. Read more in [Write context](write-context.md).
- Tell Claude or another agent what happened, and it writes the item with you, as your draft. Read more in [Write with your agent](write-with-your-agent.md).
- Paste a message or a link, and an AI model drafts the item beside the editor, a field at a time. Read more in [Writing help](writing-help.md).
- Who publishes what, how to add a domain, and inviting people. Read more in [Domains and owners](domains-and-owners.md).
