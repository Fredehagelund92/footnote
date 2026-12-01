---
title: Context or model
line: A definition belongs in your semantic layer, what a table holds in your model, and what happened in Footnote.
group: Get started
order: 5
reviewed: 2026-12-01
---

Context is not there to patch a model that is unclear. If a note only explains what a metric or a column means, it is a second copy of something that belongs in the model, and the two will drift apart. Before you write a [context item](help/what-it-is.md#context-item), ask where the thing you know belongs.

## Ask where it belongs

| What you know                                                           | Where it belongs                                            | Why there                                                                                                     |
| ----------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| What a metric means, such as what Orders counts                         | Its definition, in your semantic layer, such as Cube or dbt | Every tool and every agent reads the fix there. Footnote reads the definition and shows it beside the context |
| What one table or column holds, such as which country a column means    | Your data model, at the source                              | A clear name helps every query, not only the ones that read Footnote                                          |
| What happened to a number, when and where, such as a stop in one market | A context item in Footnote                                  | It has dates, a place, a source and an owner who checks it, and it ends                                       |

## What a definition cannot say

A definition says what a metric is. It cannot say that a customs rule stopped online sales to Norway in August 2026, that a connector lost three hours of events one night, or that a promotion pulled orders forward into one week. These are bound to a time and a place, they end, and someone has to check them. No model can declare them ahead of time.

That is what a context item holds. Agents get it only for a question about its dates and its place, and after its check date it is told as possibly out of date until its owner checks it again ([Answer lines](help/answer-lines.md)).

## Signs it belongs in the model

- It would never end, and no check date would change it.
- It restates what a metric means, or names a table or a column.
- It tells agents to read one field instead of another.

Fix it in the model, then write context only for what happened. A Rule, the kind for a fixed way to read the numbers, should stay short and rare: a house rule, not a description of the model.

## When the model is the problem

Footnote reads your definitions and never changes them, so it leaves the fix to the source. Tell the people who own the model what is unclear. Until they fix it, a Warning can tell agents what to watch for, with an end date, so it goes away once the model is right.

## Where to go next

- [Write context](help/write-context.md): the four kinds, and how to write one.
- [Definitions](help/definitions.md): what Footnote reads from your semantic layer.
- [What checks prove](what-checks-prove.md): what Footnote checks, and what only an owner can.
