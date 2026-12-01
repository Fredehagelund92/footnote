---
title: What checks prove
line: What each of Footnote's checks tells you, what it does not, and what no check finds.
group: Get started
order: 4
reviewed: 2026-12-01
---

Each of Footnote's checks looks at one thing and stops somewhere. None of them looks at the world to see whether a [context item](help/what-it-is.md#context-item) is true: that is the [owner](help/what-it-is.md#owner)'s job.

![A ladder from one answer up to the owner's yes. At the bottom, an answer marked Checked: online sales to Norway stopped. The answer line Checked looks at a published item that fits the question, and stops at: is the item true. Ask's check of each sentence looks at each number and item against what Ask read, and stops at: is the reasoning right. Compared with the source looks at the summary against the sentence it copied, and stops at: is that sentence on the page. Try it looks at what agents would get after a change, and stops at: how an agent words its answer. Saved questions looks at the same items and line after each change, and stops at: a change to an item's text alone. Conflict looks at items a person marked as disagreeing, and stops at: a disagreement nobody marked. Outdated looks at its check date, and the definition it uses, and stops at: is it still true before then. Above them, the owner's yes: they read the item and open its source. Above that is the gap no check finds: a wrong item that quotes its source right, a quote that is not on its page, a link that no longer works, an owner who did not read, two items that disagree, never marked.](images/docs/checks-light.svg)

## The checks

| Check                                                                                      | What passing proves                                                                                                                                                                                                    | What it does not prove                                                                                                               |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| The answer line [Checked](help/answer-lines.md)                                            | A published context item applies to the question's metric, place and dates, and covers all it asks, with its dates given. At least one item had an owner's review. Nothing flags it, and its check date has not passed | That the item is true, or that its source link works. Nothing opens the link                                                         |
| Ask's check of each sentence                                                               | Each number in Ask's answer was in what Ask read or in the question, and each item it cites was read. A sentence that fails twice is not shown                                                                         | That a number sits in the right place, or that the reasoning is right. Wrong reasoning built from what was read passes               |
| Compared with the source, in the [review](help/review-a-suggestion.md)                     | For a suggestion an agent or writing help wrote: each date, number and clause of its summary is in the sentence it copied from its source                                                                              | That the sentence is on the page. The agent did not open it. A person's own edit is not compared at all                              |
| Try it, in the review                                                                      | What agents would get after the change, from the same rules that answer agents, with no model                                                                                                                          | How an agent words its answer. It asks the item's own metric, place and dates, not the words people use                              |
| Saved questions, in [Observability](help/see-what-agents-asked.md#quality-saved-questions) | After each change, whether a saved question still gets the same items and the same answer line: Same, Changed or Needs a look                                                                                          | That the saved answer was right. Only titles and summaries are compared, so a change to an item's text alone reads Same              |
| [Conflict](help/decide-a-conflict.md)                                                      | Two items a person marked as disagreeing both apply, so agents get both and say so                                                                                                                                     | A disagreement nobody marked. The review shows items whose metric, place and dates overlap, but nothing judges whether they disagree |
| Outdated                                                                                   | The item's check date has passed, or the definition it relies on changed or is gone from your semantic layer                                                                                                           | That an item before its check date is still true                                                                                     |
| [The proof](prove.md)                                                                      | How often an agent gives the reasons the question writer marked as right: with no context, with the same items as one plain file, and with Footnote                                                                    | That the items are true, or anything about another company, another model or a small gap                                             |

## What no check finds

The dashed box at the top of the picture is what gets past every check: a wrong item that quotes its source correctly, a quote that is not on its page, a link that no longer works, an owner who did not read, and two items that disagree when nobody marked them.

So the check that matters is the owner's yes, given after reading the item and opening its source. The other checks make that faster, and say when to look again.

## Where to go next

- [Answer lines](help/answer-lines.md): the six lines an answer starts with, and what to do about each.
- [Review a suggestion](help/review-a-suggestion.md): Compared with the source and Try it, as an owner sees them.
- [Context or model](context-or-model.md): what to write down here, and what to fix in your model instead.
