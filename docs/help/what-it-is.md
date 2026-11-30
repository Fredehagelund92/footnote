---
title: What it is
line: The loop in one picture, and a glossary of its words, one line each, with the page that explains it.
group: Get started
order: 1
minutes: 4
reviewed: 2026-11-30
---

This is where the people who know why a number moved write it down, and its owner checks it.

![The loop. A person writes down why a number moved. The owner checks and publishes it. An agent asks with get_context and reads what applies, and the answer starts with its line, such as Checked. When nothing is written, the answer says Not found, and the question comes back to the owner as a card in the Inbox, under Nothing written yet.](../images/docs/loop-light.svg)

## Overview

The owner is the person who publishes and checks the context of that part of the business, such as Sales. When someone asks an AI agent about the number, the answer says who checked it and when. When nothing is written down, the answer says so instead of guessing.

## The loop

1. A person writes down why a number moved, as a context item: a short note about the number.
2. The owner of that part of the business checks it and publishes it.
3. An agent, or a person in Ask, asks about the number and reads what applies.
4. The answer starts with a line that says how far to trust it, such as Checked.

When nothing is written, the answer says so, and the question comes back to the owner as a card in the [Inbox](inbox.md). The loop starts again from step 1.

## The words

The glossary: each word of the screens and these pages in one sentence, with the page that explains it. The same words are on every screen.

### Context item

<!-- include word: Context item -->

One thing agents should know about the numbers: an event, a warning, a rule or a guide. It has a source and a check date.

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

- To start with your own metrics, [set up your workspace](set-up-your-workspace.md).
- To ask a question, open [Ask](ask-a-question.md).
