---
title: What it is
line: What it does in two pictures, who it is for, what you can count on, and a glossary of its words, one line each.
group: Get started
order: 1
minutes: 5
reviewed: 2026-12-01
---

Your team writes down why a number moved, its owner checks it, and AI agents answer with it instead of guessing.

![An example of an agent answering the same question twice: How did orders in Norway change in October 2026? On its own, it guesses: This may reflect weaker marketing performance. With checked context, the answer starts with Checked: a new customs rule stopped all online sales to Norway from 4 August, so orders there fell to almost nothing. Under it is the note it read: written by Maria Lindqvist, and checked by Jon Abara, owner of Sales.](../images/docs/what-it-does-light.svg)

> **Try it on your own computer.** [Run the demo](https://getfootnote.vercel.app/docs/try-the-demo/) with Docker, then [try its two questions](https://getfootnote.vercel.app/docs/try-the-demo/#ask-the-question). One answer comes back Checked, and one comes back Not found.

## Who it is for

| For                                                      | What it gives them                                                                       | Start with                              |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------- |
| People who own a number, in sales, finance or marketing  | You write down once why it moved. Agents answer with your words, checked by you.         | [Write context](write-context.md)       |
| People who ask about numbers, in Ask or through an agent | Each answer says how far to trust it, and which owner checked it and when.               | [Ask](ask-a-question.md)                |
| Data leads who run the definitions and the agents        | It reads your metric names from where they are defined, and keeps no numbers of its own. | [Connect an agent](connect-an-agent.md) |

## How it works

![How it works, in four steps. 1: a person writes down why a number moved, as a short note. 2: the owner checks and publishes it, with a date to check it again. 3: an agent asks, and the answer starts with its line, such as Checked. 4: when nothing is written, the answer says Not found, and the question goes back to the owner's Inbox, so someone writes it down.](../images/docs/how-it-works-light.svg)

The note is a context item: what happened, where it applies, from when, and who checked it. Here is the one the agent read above, as its page shows it.

![The context item Online sales to Norway stopped on 4 August 2026, as its page shows it. A label, Who checked it, and when, marks the line at its foot: Sales, owned by Jon Abara and Sofia Brandt, checked 3 Oct 2026.](../images/docs/hub-context-light.webp)

## What you can count on

- Agents read only what an owner has published. See [Domains and owners](domains-and-owners.md#owners).
- Every answer starts with how far to trust it, such as Checked or Not found. See [Answer lines](answer-lines.md).
- When nothing is written, the answer says so instead of guessing, and the question comes back to the owner in the [Inbox](inbox.md). See [Nothing written yet](when-nothing-is-written-yet.md).

## The words

The glossary: each word of the screens and these pages in one sentence, with the page that explains it. The same words are on every screen.

### Context item

<!-- include word: Context item -->

One thing agents should know about the numbers: an event, a warning, a rule or a guide. A driver says what moves a metric. Each has a check date, and each but a driver has a source.

<!-- /include -->

In plain words, a short note about a number: what happened, where it applies, from when, and who checked it.

Read more in [Context](context.md), which shows one part by part.

### Domain

<!-- include word: Domain -->

An area of the business, such as Sales or Marketing. Every context item belongs to one.

<!-- /include -->

Read more in [Domains and owners](domains-and-owners.md#domains).

### Owner

<!-- include word: Owner -->

The person who publishes and checks a domain's context. Agents read only what an owner has published.

<!-- /include -->

Read more in [Domains and owners](domains-and-owners.md#owners).

### Suggestion

<!-- include word: Suggestion -->

A change someone else sends to an owner, from the editor or through their agent. It waits for review until the owner publishes it, sends it back or closes it.

<!-- /include -->

Read more in [Review a suggestion](review-a-suggestion.md).

### Answer line

The first line of every answer. It says how far to trust it: Checked, Partial, Not found, Conflict, Outdated or Not looked up.

Read more in [Answer lines](answer-lines.md).

### Definition

<!-- include word: Definition -->

A metric is a number you track, such as Orders. A dimension is a way to split a number, such as by market. A term is a word your company uses, such as Peak season.

<!-- /include -->

Read more in [Definitions](definitions.md).

### Synonym

<!-- include word: Synonym -->

A word that means the same as a metric or a dimension, such as GMV for Gross sales. Agents read it as that definition.

<!-- /include -->

Read more in [Synonyms](synonyms.md).

### Nothing written yet

<!-- include word: Nothing written yet -->

A question agents asked several times and found nothing written down for. Its card brings a draft.

<!-- /include -->

Read more in [Nothing written yet](when-nothing-is-written-yet.md).

### Reported

<!-- include word: Reported -->

Someone said a context item is wrong or unclear. The owner sees it in the Inbox.

<!-- /include -->

Read more in [Rechecks](keep-context-up-to-date.md#reported).

### Needs a recheck

<!-- include word: Needs a recheck -->

A context item whose check date has passed, or whose definition changed at its source. The owner confirms it is still true, or edits it.

<!-- /include -->

Read more in [Rechecks](keep-context-up-to-date.md#needs-a-recheck-mark-a-context-item-as-checked).

### Conflict

Two published context items that say different things. Agents give both and say so until an owner decides.

Read more in [Decide a conflict](decide-a-conflict.md).

### Don't conclude

<!-- include word: Don't conclude -->

A line that tells agents what not to read into this. Example: do not say the customs rule caused the drop.

<!-- /include -->

It is a field of a context item.

Read more in [What to put in it](write-context.md#what-to-put-in-it).

## Where to go next

- To see it answer, [run the demo](https://getfootnote.vercel.app/docs/try-the-demo/) and try its two questions.
- To start with your own metrics, [set up your workspace](set-up-your-workspace.md).
- To ask a question, open [Ask](ask-a-question.md).
