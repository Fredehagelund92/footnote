---
title: Nothing written yet
line: The Inbox card a question with no answer raises, and how to write the context, check a draft or close it.
group: Inbox
order: 4
minutes: 7
reviewed: 2026-12-30
open:
  label: Open the Inbox
  href: /inbox
---

When agents keep asking about something and find nothing written down, the answer says Not found instead of guessing. The question then comes back to the owners as a card in their Inbox, under Nothing written yet, so the next answer can be Checked.

An agent that may send suggestions also asks the person, once for a topic, whether they know what happened, and only with their yes sends their words to the owners as a suggestion.

![A card in the Inbox under Nothing written yet: Orders in Spain, October 2026, in Sales. Agents asked about it 9 times this week. Below, the draft as agents would read it, in a dashed frame that says nobody has checked it, with what it applies to, when, its source and what not to conclude. At the foot are Not something we write down and Check the first version.](../images/docs/inbox-nothing-written-light.webp)

## What raises a card

A card is about one topic: a metric, the values asked about, such as a market, and the month. It comes when agents' questions about it find nothing 5 or more times in 7 days, a number an admin can change in Alerts.

While fewer than five people have signed in, it comes at the first question that finds nothing, or that an agent reports as wrong or missing: on a workspace that new, a count points to nobody you don't already know. When someone presses Tell the owner on a Not found answer in Ask, the card says so: [When you ask and nothing is written](#when-you-ask-and-nothing-is-written).

A word someone told an admin about from Ask, because no metric or context item uses it, comes to the admins as a card titled with that word.

The owners of the topic's domain get it, and admins. A topic that spans domains reaches the owners of each.

## What the card shows

- How many times agents found nothing for it this week. Under 5, it says fewer than 5 times, so a count never gives a person away.
- Whether people asked about it in Ask too.
- How often agents found nothing since the first time, and the last day they did. A bar for each of the last 8 weeks shows whether they still ask. A dashed bar is fewer than 5.
- A draft, if someone already wrote context for it: the draft as agents would read it, the details to compare with its source, and, folded, What agents will say once it is published.

## Answer it

| The card               | Press                                    | What happens                                                                                           |
| ---------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Has no draft           | **Write context**                        | The editor opens on the topic. When you publish, the card closes, and agents get the item from then on |
| You don't know         | **More**, then **Ask someone who knows** | A link to one question is copied, for you to paste to the person who knows                             |
| Has a draft            | Check the first version, or Review       | The review opens on the draft. Compare each detail with its source, then publish it                    |
| Is not for the context | **Not something we write down**          | The card closes, and agents keep saying honestly that nothing is written down                          |

Write the item as [Write context](write-context.md) says, and [review a draft](review-a-suggestion.md) as any suggestion.

## Written some other way

You don't have to write from the card. Context published any other way counts too, such as from Write context, an agent's draft or a merge from your repository. Every 15 minutes the topic of each card about something missing is asked as an agent would ask it, and the card closes when the answer is Checked or Outdated.

The latest month agents asked about and found nothing must be answered too, besides the card's own month. A month counts as a whole, so an item about one day in it answers the month.

A card stays when its topic is only partly answered, or the items disagree. It then says Something is written about it now, so read what agents get before you write more.

A card someone reported on, a person with Tell the owner or an agent with a report or feedback, stays even when its topic is answered. It says Something is written about it now, and closes only from the card: publish from it, or press **Not something we write down**.

These also close only from their own card:

- A card raised because an answer was reported as wrong or unclear, or because a definition changed.
- A card whose question had words that match no name in Definitions.
- A card about no metric and no value, such as a dimension alone or a word sent to an admin.

## Ask someone who knows

Often the person who knows what happened is not you. Open **More** on the card, press **Ask someone who knows** and paste the link wherever your company talks. Nothing is sent for you: the card only says the day you copied the link, never who opened it.

The link opens one page with one question. It shows the topic and its dates, never the words anyone asked. The person writes what happened in a sentence or two, changes the dates if needed, and adds a link to where it is written if they have one. What they send is a suggestion under their name, and it waits for you like any other.

They may send it without a link. Then you add a source before you publish, or confirm the link they gave by copying a sentence from it: the review says Add a source first, or Confirm the source first, until you do. Nothing they wrote reaches an agent before you publish.

Only people who can sign in can answer. With company sign-in, an admin can map a company group so that colleagues sign in without an invite. Anyone else is told to ask the person who sent the link.

## Undo

Undo is offered for a few seconds as the card closes. A card you answered is under All, as Done. If a publish that covered a card is undone, the card comes back, unless something else still answers it.

Once an item covers the topic, a question about it is answered from that item. If the item ever needs a look, its card is under Needs a recheck: [Keep context up to date](keep-context-up-to-date.md).

## When you ask and nothing is written

A Not found answer in Ask means nothing is written about it yet, and a card under it says what is missing. If you do not own that domain, Tell the owner sends the owners what you asked about and the dates, never your words. It waits in their Inbox as a card under Nothing written yet, where they can write it.

If you know what happened, I know what happened opens a new context item about it, which you send to the owners as a suggestion. It waits for them, and no AI agent gets your words until an owner publishes them.

When Ask finds no metric or context item that uses a word at all, Tell an admin sends the admins that word alone, never your question. If you are an admin or own a domain, Add the word to Definitions opens a new term with the word already in it.

### Not published yet

When nothing published covers your question, Ask also looks in your own drafts and in the suggestions waiting for review that you may open. A draft is yours alone. A suggestion waiting for review is open to the person who sent it, the owners of its domain and admins.

What it finds shows in a block of its own under the answer, Not published yet, in place of the card: each item with its state, its domain, who wrote it and the day.

None of it is part of the answer. It is not final, it is never a source, and agents don't get it until an owner publishes it. Under the items, one sentence may say what they would mean if published as written.

Open the draft opens your draft, and Review opens a suggestion that waits for you to decide. Anyone who may not open them sees no block at all, and a shared chat leaves it out.
