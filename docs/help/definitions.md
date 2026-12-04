---
title: Definitions
line: Metrics, dimensions and terms, a definition's page, the values of a dimension, and what a metric is built from.
group: Definitions
order: 1
minutes: 6
reviewed: 2026-12-04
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

A definition's page leads with what it means, in large words. One line under them says where the words come from and how to change them: Read from dbt, change it there; for a term, who wrote it and when, with **Edit**; for a family, **Change the words**.

Under that, **Also called** lists its other names in one line, then a metric's Built from tree and what uses it, then the context about it.

The context is one line per item, with its icon and title. When the list is wide enough each line also shows the item's domain and tags, leaving out this definition's own name; in the side panel and on a phone it is the plain line.

The rest waits in closed rows, each with a few words on what it holds:

- **Variants**, for a family: up to ten, one a line, each with how it is converted from another and its own words. Past ten, a table.
- **How it is built**, for a family: how it was found, and Split.
- **Where it comes from**: its domain and tool, with Open in source, and the source's name for it.
- **History**: every change, with Restore for a term.

Its quick view, the panel that opens beside Context, Ask and the Inbox, shows the same in the panel's width, with Back to where you were. Under the rows, **Try it with a question** asks about it in Ask, with a Back link to the item. It leaves the search on the list behind the panel as it was.

## Values of a dimension

A dimension's page lists its values, such as the markets of Market. These are the values context is written about, not every value in your data: nothing is read from your data, and your data tool has the full list. Until a dimension has values, an item can apply only to all of it.

A value anywhere else, such as Norway in an item's Applies to, opens this list at the value, lit. So does a value you find in Search (Cmd K, or Ctrl K): type two letters or more, and a few values are listed under Values with the dimension each one belongs to. Point at a value here to see how many context items apply to it.

Choose **Add a value** to add one. Its other names are words people say for it, such as Norge for Norway: type each one and press Enter or a comma, and it becomes a chip. Or choose **Paste a list**, one value per line, with other names after commas: Norway, Norge.

### Code in your data

Some data keeps a code for a value instead of its name, such as NO for Norway. Open Your data stores a code for it, under the other names, and write the code in Code in your data.

An agent that sends the code as a filter, such as Market: NO, finds the value. The words of a question never do, so NO in a sentence stays a plain word. The line under the field says this with your value's own words.

Most values need no code. Leave it empty when your data has the value's name, whatever its case. Leave it empty too when your data writes the name in small letters joined by underscores, such as paid_social for Paid social: an agent's filter finds the value by that already.

> **Who publishes a value.** An owner of the dimension's domain, or an admin, publishes values at once. Anyone else's wait for one on the Names card in the Inbox, which publishes them or leaves them out.

A dimension with no domain is an admin's. A word another value of the dimension has already is refused, and so is a value for a dimension of dates, numbers or yes and no.

## What a metric is built from

A metric's page says what it is built from, as its source's structure says it, under its description:

- Built from: a tree of the metrics it takes, such as a ratio's two, and the metrics those take in turn, each a level in. Each line counts the published context about that metric you may read. Press a line to open that metric beside the page. A metric built from another shows the same tree in its quick view.
- Columns: the columns its calculation reads, by name. A metric built from no other metric lists them as Built from.
- Used by: the metrics built from it.
- Converted from and Converted to: a metric in another currency, worked out from the other with one more column, such as `exchange_rate_usd`.

These come from the source at each read and are never edited here. They never show the calculation or a figure, never mark context as needing a recheck, and change nothing an agent is told. An input the source no longer has says so.

In the tree, Up and Down (or J and K) move between lines, Right opens a level and Left folds it, and Enter opens the line's metric. A large tree opens its first level only; a metric in two places shows under each, saying where else it is.

## Pages in Definitions

- Terms of your own, other names for a metric or a dimension, and a word that already means something else. Read more in [Synonyms](synonyms.md).
- One entry for many near-identical metrics, such as one for each currency, and how to model them. Read more in [Families and variants](metric-variants.md).
