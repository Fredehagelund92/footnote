---
title: Families and variants
line: One entry for many near-identical metrics, how a read finds a family, and why one metric with a dimension works better.
group: Definitions
order: 3
minutes: 11
reviewed: 2026-11-30
does:
  families: [pick_usual_variant, family_meaning]
---

How Definitions shows many near-identical metrics as one family, and why one metric with a dimension works better.

Some models keep a metric for each currency or sales channel, such as Revenue (EUR) web and Revenue (USD) app. Model them as one metric, Revenue, with currency and channel as dimensions. Agents then find what your team wrote about revenue, whatever the currency.

## Families

A family is one entry for many near-identical metrics, such as a metric for each currency and channel. Its row is as tall as a metric's, marked by a stack of tiles in place of a metric's tile. Point at the stack to see how many variants it has and what tells them apart, such as Family of 250 metrics, by Currency and Channel.

### Its row and its page

- Its variants are never rows of their own. A search for one finds its family, and says how many variants match. Its quick view then names the variant the search found.
- Its row, page and quick view lead with what the family means. In the quick view, the Variants row shows the values its variants hold, such as EUR and USD, marks the base and usual variants, and says which variant is converted from which.
- Its own page reads each value as the values it holds, such as in EUR or USD; past three, as what it stands for, such as Currency. Under Variants it lists them, one a line up to ten; past ten, a table narrows them by each value, such as Currency: EUR.
- How it is built says how the family was found, such as declared in dbt, and which variant is converted from which.
- Context about the family applies to every variant. See [Why one metric works better](#why-one-metric-works-better).

### What it means

- A family no words speak for reads No meaning yet in its row. Its quick view, and its card in Ask, say that its variants say what it is in their own words, and show those words. Owners and admins get Write what it means on the card.
- Its quick view and page say what the family means, and where those words come from, in this order:
  1. Words your tool writes for the family.
  2. Words an owner wrote for the family.
  3. The words most variants share, with each value shown as what it stands for, such as Currency, and a note on how a value is converted, such as (EUR × the row's rate), left out. A currency's name, such as euros, counts as its code. Words most variants hold within their own count too.
- A variant converted from another, or whose words say it is worked out from one at a rate, has no say. In a family by Currency, nor has the one variant of those that still have a say whose words say it is converted and name its own currency, such as converted to USD at each month's rate; a bare rate or conversion rate does not count.
- When only the variant the others are converted from is left, its words are the meaning.
- Words that still name one variant's value, such as in euros, are never the family's: it reads No meaning yet.
- An owner of its domain, or an admin, can choose **Change the words**: worked out from its variants, or written for the family. Written words can begin from what its variants say, each wording once. History keeps each choice.
- Variants whose own words say something else than the meaning are named, and agents read their words too. A family with no meaning names none. Nor do words written for the family when its variants share no words: those words speak for every variant.

### The usual variant

- An owner of its domain, or an admin, can pick the usual variant, such as Revenue (EUR) web. Ask reads a question that names no currency or channel as that variant, and says so under the question. A question that names one is read as written.

### The Families view

- The Families view lists every family with how it was found, its variants and what tells them apart, what it means or No meaning yet, and the context about it that needs a recheck. A row opens the family's quick view.
- Under Kept apart, it lists each family split back into its metrics, with who split it and the context still about it. An owner of its domain, or an admin, can choose Make them one family again. [Split a family into separate metrics](#split-a-family-into-separate-metrics) says what a split does.
- Kept apart also lists the metrics an owner kept separate on the Names card, with who did it and when. An owner of their domain, or an admin, can choose Make them one family.

## Why one metric works better

- Agents read a question by the names in it. "Revenue in EUR" and "Why did revenue drop last week?" both name Revenue. With a metric for each variant, no metric is called Revenue: the question names nothing, and the agent is asked to name one.
- A context item about revenue applies to one metric, not to hundreds.
- A change to how revenue is worked out changes one definition. The context about it needs a recheck once, not once for each variant.
- [Definitions](definitions.md) stays a list people can read.

## What Test connection says

When a read would find families, Test connection in [Integrations](integrations.md), when you connect a tool or on its page, leads with them, before anything is published. It says how many of the metrics are variants, how many families they make, and how each family was found. After the first read, an owner of its domain, or an admin, confirms each one in the Inbox, under Families. Nothing is published before.

When many metrics only look like variants of a few, and the families found do not cover most of them, it says so too. It says how many, how many metrics they look like, and the words they are split by, such as eur, usd and gbp. It reads only the names, so now and then it is wrong. It only warns: you can still go on.

Either way, a currency or a channel kept as a dimension needs no family at all.

## How to model them

Keep one metric for each amount, and make what varies a dimension:

- Currency: a dimension of the orders, such as their currency code. A question about one currency filters by it.
- A sales channel, a region or a market: a dimension in the same way.
- A tool that lets one metric follow a choice, such as which currency to show, keeps one metric for every currency too.

## Totals across currencies

A sum over several currencies needs one reporting currency. Keep the amount in the reporting currency as a metric of its own, or let the choice of currency convert it.

## If you keep a metric for each variant

A read groups near-identical metrics into a family, such as Revenue, with 250 variants by Currency and Channel. It finds a family in four ways, and trusts them in this order:

1. Declared in your tool. A metric that names its family under `meta.footnote` is a variant of it, as written. Two metrics are enough.
2. Found from the calculation, with filters that differ only by the value they compare, such as EUR or web. Three metrics are enough.
3. Found from a rate. A metric worked out from another with one more column, such as Accrued share (USD) from Accrued share (EUR) and the column `exchange_rate_usd`. When that column does this for several pairs, each pair is a family by Currency.
4. Suggested by the names alone. Metrics whose names are one name in other currencies, such as Shipping fee (EUR) and Shipping fee (USD), wait under Look alike on the Names card. They are never a family until you say so.

Only currency is read from names alone, and from a rate. A currency code, such as EUR, is on one list every company shares, so a code in a name is a currency. Any other word, such as web or retail, could be a value of any dimension, or just part of the name. For those, declare the family in your tool or let the calculation show it.

- The Names card has two parts: Families and Names. Families shows the families waiting, counted by how each was found. Those that look alike or need another name come first. The ready ones follow, grouped as declared in your tool, from the calculation or from a rate. Publish one, or all the ready ones at once, and its variants are published with it.
- A source's page in Integrations counts its families the same way, and Review families opens the Families part of the Names card.
- Select a family's name on the Names card to see what it would mean, the values its variants hold and who owns it. There, Keep them separate publishes each metric by its own name. A family your tool declares is changed in your tool instead.
- Under Look alike, choose Publish as a family, or Keep them separate to publish each metric by its own name.
- Metrics kept separate stay so: the next read suggests no family for them. Definitions lists them under Kept apart, in its Families view. An owner of their domain, or an admin, can choose Make them one family there.
- Definitions lists the family once, marked by a stack of tiles, as [Families](#families) says. A search for a variant, such as revenue eur web, finds its family. Only the family's own page lists the variants, says how the family was found, and which variant is converted from which.
- A context item about the family applies to every variant, and agents get it for a question about revenue.
- When any variant changes, the item needs a recheck once, not once for each variant.

A source that gives only the names of its metrics, not how they are worked out, makes families only from what it declares. The other metrics whose names look alike wait under Look alike.

## Split a family into separate metrics

A family a read found can be split back into its metrics from the family's own page. An owner of its domain, or an admin, chooses Split into 2 metrics. One dialog says what happens first:

- Each variant becomes a metric in Definitions, under the name it has. The family goes, and its history, meaning and usual variant are kept.
- No word of a context item about the family changes. Each keeps reaching agents for every former variant and needs a recheck, and its owner gets a card in the Inbox. Keep for both points it at each of them, and Edit points it at some of them.
- A question that names only the family then names no metric, so agents ask which one is meant.
- The next read keeps them apart. Undo, or Make them one family again under Kept apart in Definitions, joins them again.

Anyone else reads who decides: the owners of the family's domain, by name.

A family's History names who published it as a family, chose what it means, split it and made it one again. Only a family your tool declares also shows what your tool says.

A family is never deleted in Definitions: Delete says to split it on its page instead, and each of its metrics stays. A family your tool declares is changed there.

A family your tool declares is never split here. Its page says where it is declared, under `meta.footnote.family`, links its model file when the source names one, and copies the key. Change it in your tool, and the next read follows.

## Declare a family in your tool

You never have to. Declaring is the surest way, and the only way for variants that are columns of their own, such as a sales line. Under each variant's `meta`, write the family's name and the values that tell it apart:

```yaml title="A metric that names its family, in dbt"
metrics:
  - name: net_revenue_retail_eur
    config:
      meta:
        footnote:
          family: net_revenue
          by:
            sales_line: retail
            currency: EUR
```

In a tool whose metrics are measures, the same `footnote` key goes under the measure's `meta`. Every variant names the same family and the same keys under `by`, each with its own values. A name under `by` that is a dimension of the view is shown by that dimension's name.

To say what the family means, add `family_description` beside `family`, with the same words on each variant that has it. Definitions and agents then read those words for the family, and nobody can replace them here. Variants that give different words are read without them, and Test connection says so.

A family that can't be kept is read as separate metrics, and Test connection says why: only one metric names it, its metrics are in different views, one is a dimension, they name different keys under `by`, or two name the same values.
