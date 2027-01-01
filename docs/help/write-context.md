---
title: Write context
line: How to add a context item, what to put in it, its writing checks, trying it, drafts, and waiting for review.
group: Context
order: 2
minutes: 9
reviewed: 2026-12-07
open:
  label: Write context
  href: /context/new
does:
  add-a-context-item: write_context
---

How to add a [context item](context.md), a short note about a number, what to put in it, and the line that stops an agent from reading a cause into it.

## Add a context item

1. Open **Context**.
2. Choose **Write context**.
3. Write in the fields, or ask writing help.

The editor opens on an empty item, with writing help beside it on a computer: paste a message or a link, or say what happened, in its box, and an AI model writes the draft beside it while you watch. See [Write with writing help](writing-help.md). Or write in the fields yourself.

> **Where it is on.** Writing help is there where an admin has turned it on, in Settings.

Draft from text fills the fields by rule, with no AI model: paste a message, a link, or just say what happened. The title, the text, the kind, the dates and where it applies fill in from your words, and you check each one. A link is read from its page, which becomes the source.

Where no model is connected, Draft from text is the panel beside the editor, the one in [With no AI model](writing-help.md#with-no-ai-model). Elsewhere it is in the editor's More menu, with Fill it in.

To write it with Claude or another agent of yours instead, see [Write with your agent](write-with-your-agent.md).

When Ask finds nothing written about a question, an owner of its domain, or an admin, can choose Write context under the answer. The same editor opens, with what the question was about filled in. When what you wrote to Ask says what happened, your words wait in the panel's box, ready to say: see [From Ask and the Inbox](writing-help.md#from-ask-and-the-inbox).

## What to put in it

![The editor for a new context item, What should agents know?, with its properties: Domain Sales, Kind Event, Status Not published yet and the owners, then Applies to, When, Source and Don't conclude, and the text below them.](../images/docs/editor-light.webp)

1. A title that is one plain sentence, with its date.
2. What agents should know: two or three sentences, with what it is not if people mix it up.
3. Where and when it applies: the metrics, the values (such as Norway or Email), and the dates.
4. A source anyone can open. When it is written nowhere a link opens, such as a decision or what you know, choose No link in Source and say in one line who or what says so, such as Pricing committee, the quarterly review. Agents are told there is no link to open. The check date is set for you.
5. Don't conclude: the one line that stops an agent from reading a cause into it. Left empty, agents get no such line, and a cause your text gives is passed on as yours.

In a domain you own, it is published at once. In another domain it goes to that domain's owners as a suggestion: [Review a suggestion](review-a-suggestion.md) is what they do with it. Applies to names only what [Definitions](definitions.md) lists.

### Add a new value

A value that isn't there yet, such as a new market or channel, can be added where you write.

- Inside a dimension in Applies to, such as Channel, the row under its values is New value in Channel. While what you type names none of its values, it reads Add “Paid social” to Channel. Enter chooses it when nothing matches, and ⌥↵ (Alt+Enter) chooses it from any row.
- Outside a dimension, words that name nothing exactly end the list on Add “Paid social” as a new value…, which asks which dimension. Each dimension shows a few of its values, so the right one is plain to see. Words that find nothing at all ask at once.

A small form takes the value's name. When another value of the dimension has the word already, the form says which, with Choose to pick that value instead.

Under Also called, add the other words people say for it, such as Partners for Affiliate: type each one and press Enter or a comma, and it becomes a chip. It is optional. A word another value of the dimension has, or another value your item adds, is said at the field, and the value can't be added until you take it out.

The form also says who publishes the value. It goes with your item, so whoever publishes the item publishes the value with it, with its other names: you, in a domain you own, or else the owner the item goes to, by name. Add the code in your data on the dimension's page: see [Definitions](definitions.md#code-in-your-data).

## Before agents read it

As you write, the editor reads your words and says what agents may read differently from how you meant them. The foot of the editor says how many are worth a look, such as 3 to look at: choose it to open **Before agents read it**, beside the text on a computer and under it on a phone. **Show what agents get**, in the editor's More menu, opens it too.

Each check is a rule that reads the words, as a spell checker does, with no AI model:

- Reads like a definition: the first sentence repeats what a metric it applies to already means in [Definitions](definitions.md). Agents get that meaning anyway, so say what is true beyond it: a change, a quirk or a rule.
- Has no date: a word such as recently, lately or last month, when neither the text nor When gives a date. Agents can't tell which days it means.
- Names a value Applies to doesn't: the text names a value, such as Spain, that is not in Applies to, so agents asking about Spain don't get it. Add Spain to Applies to adds it in one press.
- No date to check it again: words such as for now or until further notice, when When gives no last day. Agents keep getting it until someone checks it. Give When its last day if you know it; if not, the check says when its owner is asked.
- First sentence fits what agents read first: the first sentence is 280 characters or fewer.

Choose a check to light the words it means in your text, and choose it again to turn the light off. Set When, under a check about time, goes to When.

The checks advise and never stop you from publishing. They read your words, not the world, so they can't tell you an item is true.

## When the dates start too late

Agents find an item only for the days its When covers. A note about October that starts on 30 December is not found by a question about October.

When your text says what happened in a time that ended before your dates start, the editor says so under When, once you pause: This says October, but your dates start on 30 December.

- Use 1 to 31 Oct 2026 sets When to that time in one press. For a change that goes on, such as a new name since September, the button reads Start on 1 Sept 2026.
- Keep my dates puts the line away. It stays away for this note until its text or its dates change.

The line goes by itself once the dates fit. It never changes a date, and you can publish with it there.

It is a rule that reads the words, with no AI model, in English. When it is not sure, it says nothing: a time you name only to compare, a rule that counts from now on, or a month without its year in an item published earlier or a file that was imported. It reads a fiscal quarter, or a quarter with no year that names a figure, such as Q3 sales, only when an admin has set when your fiscal year starts. It says nothing of a change your text says is over, such as a trial that started in October and failed.

## Try it before you publish

Choose **Try it** at the top of the editor to see what agents get, beside what you write. It reads your words as they are now, with no AI model, and keeps nothing.

- **Agents get today**: what an agent asking about your item's topic, such as Orders in Spain, gets now. Each item comes with its first paragraph, the words agents read first.
- **After you publish**: what that agent would get with your item published. An answer from your item says Based on this draft, never Checked.
- How many questions agents asked this week would get your item. A topic asked fewer times than the workspace's minimum is not counted.
- The saved questions your item touches, if you own a domain or are an admin: how many still answer the same, and before and now for each one that moves. See [Quality: saved questions](see-what-agents-asked.md#quality-saved-questions).

It follows your words as you write. To ask your draft something else, type a question in words in the box under it and choose **Ask**: it is asked as an agent would ask it. Back to its own topic returns.

Try it shows what agents are handed. Each agent still writes its own reply from it, so it can't tell you what your own AI will answer.

## Save as draft

A new item saves itself as your draft once it has a title or a sentence, and the header says Saved. A reload, or a closed tab, loses nothing: open it again from Context. Your own draft keeps saving itself as you change it.

Not finished yet? Choose **Save as draft** in the editor to leave it for later. A draft is yours alone: only you see it in Context, with the chip Draft, and agents don't get it. Open it to finish it, then publish it, or send it to the domain's owners, from its page. You can also delete it there.

Once it is a draft, it saves itself as you write: the top of the editor says Saved.

## Waiting for review

A new item you send is Waiting for review until an owner decides. Context lists it with the chip Waiting, who sent it, how long ago and who decides. Only you, the owners of its domain and admins see it, and agents don't get it yet. Filter by Waiting for review to see them all.

While it waits, you can withdraw it from its page. If an owner closes it, your Inbox says Closed by them, with their reason.
