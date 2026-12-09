---
title: Definitions
line: Metrics, dimensions and terms, a definition's page, and the values of a dimension.
group: Definitions
order: 1
minutes: 10
reviewed: 2026-12-08
open:
  label: Open Definitions
  href: /definitions
---

Definitions lists the metrics, dimensions and terms your workspace knows, and what each one means.

![An answer in Ask that quotes a definition. A label, A metric, in the words of the tool that defines it, marks Units sold, as the tool that defines it says it, over its words: the number of units customers bought, including units paid with store credit.](../images/docs/hub-definitions-light.webp)

## Overview

Metrics and dimensions come from the tool where your metrics are defined, and stay as that tool says them. Terms are your business's own words, each with an owner. Ask and agents read a question by these names, so a question that names a metric finds what is written about it.

## Metrics and dimensions

Open **Definitions** to see every metric, dimension and term your workspace knows.

They come from where your metrics are defined, and are read-only here: their meaning and other names belong to that source. Write context about them instead.

A line under the toolbar says which tool they come from and links to it in Integrations. One definitions tool is on at a time, so they all come from one. See [Integrations](integrations.md#one-definitions-tool-at-a-time).

A read makes a name for each new one, and it reaches Definitions once its owner publishes it on the Names card in the Inbox. An admin publishes a name that belongs to no domain. See [Set up your workspace](set-up-your-workspace.md#publish-the-names).

## A definition's page

A definition's page leads with what it means, in large words. One line under them says where the words come from and how to change them:

- A meaning read from a tool: a "From dbt" chip with the tool's logo, followed by "Change it there." A family adds "Written for the family." before "Change it there."
- A term: who wrote it and when, with **Edit**.
- A family: **Change the words**.

Under that, **Also called** lists its other names in one line. A metric then shows what moves it (see [What moves a metric](#what-moves-a-metric)), and then the context about it.

The context is one line per item, with its icon and title. When the list is wide enough each line also shows the item's domain and tags, leaving out this definition's own name; in the side panel and on a phone it is the plain line.

The rest waits in closed rows, each with a few words on what it holds:

- **Variants**, for a family: up to ten, one a line, each with how it is converted from another and its own words. Past ten, a table.
- **How it is built**, for a family: how it was found, and Split.
- **Where it comes from**: its domain and tool, with Open in source, and the source's name for it.
- **History**: every change, with Restore for a term.

Its quick view, the panel that opens beside Context, Ask and the Inbox, shows the same in the panel's width, with Back to where you were. Under the rows, **Try it with a question** asks about it in Ask, with a Back link to the item. It leaves the search on the list behind the panel as it was.

## What moves a metric

A metric's page, and its view in the side panel, show **What moves it**: the drivers people wrote about it, as a tree. A driver says what moves a metric, such as "Higher Sessions, higher Orders", with why people believe it. It is its owner's claim, so it needs no source.

Under each driver come the drivers of its own metric. After the tree, What it moves lists the drivers that start from this metric. The heading says Beta: drivers are new, and how they work may still change.

Each row shows which way with two arrows, the metric, why people believe it, where it holds when that is one market, how much is published about that metric, and whether the driver is published. A click opens the driver beside the page.

To add one, press A on the metric's page, or click the last row of the tree. Pick the metric that moves it, which way, and write why in a sentence. Tick **Part of how it is calculated** when it is. The list of metrics says when one already moves this metric, and picking it opens that driver.

Press Enter: it is published if you own the metric's domain, or sent to the owner. **Save as draft** keeps it as yours to finish later. The page stays as it is: the new row opens in the tree, and the message that follows has an Open button, which opens its panel beside the page.

The panel shows the sentence, the two metrics, why, and whose claim it is. **Edit** turns it into the same form, to change the metric, the way or why. Anyone else suggests a change there, and it goes to the owner.

A driver starts as always holding and everywhere, with a check date in 90 days. Agents don't get drivers yet, except on the maintainers' hosted demo and under `footnote dev`, where they read drivers when a question asks why.

## Values of a dimension

A dimension's page lists its values in a table, such as the markets of Market: each value's name, its other names, its code in your data when one has it, and how many context items apply to it.

These are the values context is written about, not every value in your data: nothing is read from your data, and your data tool has the full list. Until a dimension has values, an item can apply only to all of it, and its page opens on the box to paste them in.

A dimension can hold thousands of values, so the table starts with what you need most. Values that wait for an owner come first. Then come the values context names, the most named first, 50 at a time. One line counts the rest: search to find one, or Browse A to Z.

The search above the table finds a value by its name, another name or code in your data. Each word you type starts a word of the name, as in Applies to. Press / to go to it, and Escape to clear it. When nothing matches, it offers the words you probably meant, or to add what you typed.

A value anywhere else, such as Norway in an item's Applies to, opens this list searched for the value, lit.

So does a value you find in Search (Cmd K, or Ctrl K): type two letters or more, and a few values are listed under Values with the dimension each one belongs to. Point at a value here to see what it is, and Show in Context.

Choose **Add value** to add one, in the row at the top of the table. Its other names are words people say for it, such as Norge for Norway: type each one and press Enter or a comma, and it becomes a chip. Enter in the name adds the value and opens the next one, so a short list goes in without the mouse.

A word or a code another value has is said at the word, before anything is sent.

### Paste a list

Choose **Paste a list**, and paste one value per line, with other names after commas: Norway, Norge. The lines show as a table, marked New, before anything is published; a value the dimension has already says in your list.

Lines that can't go in wait above the table, each with the reason: a word another value has, a code another value has, or a line twice in your list. Change the name there, leave out the other name or code that clashes, or skip the line. A line you change stays there, marked Ready to go in, until you choose Done.

From a spreadsheet, copy the code and name columns: the first column is read as the code in your data, then the name, then other names. When the first column is the name, choose Read it as the name.

The bar under the table says how many values go in, and who publishes them. Lines that still need a change stay in the box after the rest go in.

### Code in your data

Some data keeps a code for a value instead of its name, such as NO for Norway. Open Your data stores a code for it, under the other names, and write the code in Code in your data.

An agent that sends the code as a filter, such as Market: NO, finds the value. The words of a question never do, so NO in a sentence stays a plain word. The line under the field says this with your value's own words.

Most values need no code. Leave it empty when your data has the value's name, whatever its case. Leave it empty too when your data writes the name in small letters joined by underscores, such as paid_social for Paid social: an agent's filter finds the value by that already.

> **Who publishes a value.** An owner of the dimension's domain, or an admin, publishes values at once. Anyone else's wait for one, who publishes them or leaves them out, in the table or on the Names card in the Inbox.

A value that waits is in the table for whoever added it, with whom it waits for, and for whoever publishes it, with who suggested it, Publish and Leave out. Nobody else sees it until it is published.

A dimension with no domain is an admin's. A word another value of the dimension has already is refused, and so is a code another value has: a code finds one value. A value's name in small letters joined by underscores counts as its code. A value for a dimension of dates, numbers or yes and no is refused too.

### Change or merge a value

Whoever publishes a dimension's values can change one and merge one into another. Open the menu at the end of the value's row.

Edit opens the value in its row: its name, its other names and its code in your data. Publish changes publishes it at once. The value keeps its place in every item that applies to it, under its new name.

Merge into… is for two values that are the same thing, such as Email and Newsletter. Find the value to keep, and read what the merge does before you merge.

- The value that goes becomes another name of the one you keep, and its codes go with it.
- The context items that apply to it apply to the one you keep, at the same moment.
- It is no longer a value of the dimension.

You merge a value only if you can change every item that applies to it. When one belongs to a domain you don't own, the merge says which domain, and an owner of that domain or an admin merges it.

A value that waits can be changed before it is published: Edit on its row in the table, or on the Names card in the Inbox. It still waits until it is published.

## Pages in Definitions

- Terms of your own, other names for a metric or a dimension, and a word that already means something else. Read more in [Synonyms](synonyms.md).
- One entry for many near-identical metrics, such as one for each currency, and how to model them. Read more in [Families and variants](metric-variants.md).
