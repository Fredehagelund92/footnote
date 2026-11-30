---
title: Definitions and synonyms
line: Metrics and terms, other names for them, and why some are read-only.
group: Definitions
order: 1
minutes: 9
reviewed: 2026-11-30
open:
  label: Open Definitions
  href: /definitions
does:
  families: [pick_usual_variant, family_meaning]
  terms-and-synonyms: add_definition
---

Metrics and dimensions, the business's own terms, and other names for them.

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

Its quick view, the panel that opens beside Context, Ask and the Inbox, shows the same in the panel's width, with Back to where you were. Under the rows, **Try it with a question** asks about it in Ask.

## Values of a dimension

A dimension's page lists its values, such as the markets of Market. These are the values context is written about, not every value in your data: nothing is read from your data, and your data tool has the full list. Until a dimension has values, an item can apply only to all of it.

Choose **Add a value** to add one, with other names people say for it and how the data writes it, such as NO for Norway. An agent that sends that as a filter, such as Market: NO, finds the value. The words of a question never do. Or choose **Paste a list**, one value per line, with other names after commas: Norway, Norge.

An owner of the dimension's domain, or an admin, publishes them at once. Anyone else's wait for one on the Names card in the Inbox, which publishes them or leaves them out. A dimension with no domain is an admin's. A word another value of the dimension has already is refused, and so is a value for a dimension of dates, numbers or yes and no.

## What a metric is built from

A metric's page says what it is built from, as its source's structure says it, under its description:

- Built from: a tree of the metrics it takes, such as a ratio's two, and the metrics those take in turn, each a level in. Each line counts the published context about that metric you may read. Press a line to open that metric beside the page. A metric built from another shows the same tree in its quick view.
- Columns: the columns its calculation reads, by name. A metric built from no other metric lists them as Built from.
- Used by: the metrics built from it.
- Converted from and Converted to: a metric in another currency, worked out from the other with one more column, such as `exchange_rate_usd`.

These come from the source at each read and are never edited here. They never show the calculation or a figure, never mark context as needing a recheck, and change nothing an agent is told. An input the source no longer has says so.

In the tree, Up and Down (or J and K) move between lines, Right opens a level and Left folds it, and Enter opens the line's metric. A large tree opens its first level only; a metric in two places shows under each, saying where else it is.

## Families

A family is one entry for many near-identical metrics, such as a metric for each currency and channel. Its row is as tall as a metric's, marked by a stack of tiles in place of a metric's tile. Point at the stack to see how many variants it has and what tells them apart, such as Family of 250 metrics, by Currency and Channel.

- Its variants are never rows of their own. A search for one finds its family, and says how many variants match. Its quick view then names the variant the search found.
- Its row, page and quick view lead with what the family means. In the quick view, the Variants row shows the values its variants hold, such as EUR and USD, marks the base and usual variants, and says which variant is converted from which.
- A family no words speak for reads No meaning yet in its row. Its quick view, and its card in Ask, say that its variants say what it is in their own words, and show those words. Owners and admins get Write what it means on the card.
- An owner of its domain, or an admin, can pick the usual variant, such as Revenue (EUR) web. Ask reads a question that names no currency or channel as that variant, and says so under the question. A question that names one is read as written.
- Its quick view and page say what the family means, and where those words come from, in this order:
  1. Words your tool writes for the family.
  2. Words an owner wrote for the family.
  3. The words most variants share, with each value shown as what it stands for, such as Currency, and a note on how a value is converted, such as (EUR × the row's rate), left out. A currency's name, such as euros, counts as its code. Words most variants hold within their own count too.
- A variant converted from another, or whose words say it is worked out from one at a rate, has no say. In a family by Currency, nor has the one variant of those that still have a say whose words say it is converted and name its own currency, such as converted to USD at each month's rate; a bare rate or conversion rate does not count.
- When only the variant the others are converted from is left, its words are the meaning.
- Words that still name one variant's value, such as in euros, are never the family's: it reads No meaning yet.
- An owner of its domain, or an admin, can choose **Change the words**: worked out from its variants, or written for the family. Written words can begin from what its variants say, each wording once. History keeps each choice.
- Variants whose own words say something else than the meaning are named, and agents read their words too. A family with no meaning names none. Nor do words written for the family when its variants share no words: those words speak for every variant.
- The Families view lists every family with how it was found, its variants and what tells them apart, what it means or No meaning yet, and the context about it that needs a recheck. A row opens the family's quick view.
- Under Kept apart, it lists each family split back into its metrics, with who split it and the context still about it. An owner of its domain, or an admin, can choose Make them one family again. [Split a family](metric-variants.md#split-a-family-into-separate-metrics) says what a split does.
- Kept apart also lists the metrics an owner kept separate on the Names card, with who did it and when. An owner of their domain, or an admin, can choose Make them one family.
- Its own page reads each value as the values it holds, such as in EUR or USD; past three, as what it stands for, such as Currency. Under Variants it lists them, one a line up to ten; past ten, a table narrows them by each value, such as Currency: EUR.
- How it is built says how the family was found, such as declared in dbt, and which variant is converted from which.
- Context about the family applies to every variant. See [Variants: a dimension, not a metric each](metric-variants.md).

## Terms and synonyms

<!-- include word: Synonym -->

A word that means the same as a metric or a dimension, such as GMV for Gross sales. Agents read it as that definition.

<!-- /include -->

- A term is a word with its own meaning, such as Peak season. An owner of its domain, or an admin, adds one with **New term** in Definitions.
- On a definition, its other names are under **Also called**. Choose **Add a name** and type: a comma or Enter makes each one a tag, and agents read each of them as that definition. Escape closes the field. A family takes other names as a metric does, and agents read the family by them.
- A name that was not added stays, marked, with one line under it that says why, such as when the definition was removed meanwhile. When the save did not go through, nothing changed, and Try again sends it again.
- A name that also means something else says so in a line of its own, under the names.
- In a term's editor, **Other name for** points the word at a metric or a dimension. A synonym's own page says Other name for and the definition it means.
- A word that already means something else says who has it, and is never saved twice. Case, spaces and accents don't make it another word: Salés is Sales.
- A word that looks like one in use, such as Sale beside Sales, only warns. Agents read them as two words, so you can still publish it.
- If a definitions tool later gives a word a second meaning, the word shows a conflict. Agents ask which one until it's settled.
