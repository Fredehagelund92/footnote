---
title: Write context
line: How to add a context item, what it is, what to put in it, its source and its check date.
group: Context
order: 1
minutes: 10
reviewed: 2026-11-28
open:
  label: Write context
  href: /context/new
does:
  add-a-context-item: write_context
  about-our-business: about_business
---

How to add a [context item](what-it-is.md#context-item), a short note about a number, what to put in it, and the line that stops an agent from reading a cause into it.

## Add a context item

To create one, open **Context** and choose **Write context**. The editor opens on an empty item, with writing help beside it on a computer: paste a message or a link, or say what happened, in its box, and an AI model writes the draft beside it while you watch, where an admin has turned it on. See [Write with writing help](writing-help.md). Or write in the fields yourself.

Draft from text fills the fields by rule, with no AI model: paste a message, a link, or just say what happened. The title, the text, the kind, the dates and where it applies fill in from your words, and you check each one. A link is read from its page, which becomes the source.

Where no model is connected, Draft from text is the panel beside the editor, the one in [With no AI model](writing-help.md#with-no-ai-model). Elsewhere it is in the editor's More menu, with Fill it in.

To write it with Claude or another agent of yours instead, see [Write with your agent](write-with-your-agent.md).

When Ask finds nothing written about a question, an owner of its domain, or an admin, can choose Write context under the answer. The same editor opens, with what the question was about filled in.

## What a context item is

<!-- include word: Context item -->

One thing agents should know about the numbers: an event, a warning, a rule or a guide. It has a source and a check date.

<!-- /include -->

## The four kinds

<!-- include kinds -->

- **Event**: Something that happened on a date, like a stop or a new rule.
- **Warning**: A limit or problem agents should know, like late or missing data.
- **Rule**: A fixed way to read the numbers, like a house rule.
- **Guide**: What to check before you explain a change.

<!-- /include -->

A new context item starts as an Event. Pick another kind under Kind when it is one.

## What to put in it

![The editor for a new context item, What should agents know?, with its properties: Domain Sales, Kind Event, Status Not published yet and the owners, then Applies to, When, Source and Don't conclude, and the text below them.](../images/docs/editor-light.webp)

1. A title that is one plain sentence, with its date.
2. What agents should know: two or three sentences, with what it is not if people mix it up.
3. Where and when it applies: the metrics, the values (such as Norway or Email), and the dates.
4. A source anyone can open. When it is written nowhere a link opens, such as a decision or what you know, choose No link in Source and say in one line who or what says so, such as Pricing committee, the quarterly review. Agents are told there is no link to open. The check date is set for you.
5. Don't conclude: the one line that stops an agent from reading a cause into it. Left empty, agents get no such line, and a cause your text gives is passed on as yours.

In a domain you own, it is published at once. In another domain it goes to that domain's owners as a suggestion: [Review a suggestion](review-a-suggestion.md) is what they do with it. Applies to names only what [Definitions](definitions-and-synonyms.md) lists.

A value that isn't there yet, such as a new market or channel, can be added where you write. Open a dimension in Applies to, such as Market, type the value, and choose the row that adds it, such as Add “Norway” to Market. Words that find nothing at all offer to add them to each dimension instead.

The new value goes to the owner with your item, and publishing the item publishes the value too.

## Save as draft

A new item saves itself as your draft once it has a title or a sentence, and the header says Saved. A reload, or a closed tab, loses nothing: open it again from Context. Your own draft keeps saving itself as you change it.

Not finished yet? Choose **Save as draft** in the editor to leave it for later. A draft is yours alone: only you see it in Context, with the chip Draft, and agents don't get it. Open it to finish it, then publish it, or send it to the domain's owners, from its page. You can also delete it there.

Once it is a draft, it saves itself as you write: the top of the editor says Saved.

## Write a draft with your agent

Your own agent can write a draft for you and change it, with `write_draft` (see [Tools](tools.md)). Open the draft in the app beside the chat, and you both work on the same draft.

- While the draft is open, the app looks for your agent's changes every few seconds, and when you come back to the window. What it changed comes in, and a line says so, such as Claude changed Title and When, 20 seconds ago. Undo, on that line, puts those fields back as they were.
- A field you are writing in keeps your words. Your agent's version waits under it, to use or to leave: Keep mine leaves it.
- A small mark beside a field means only your agent has written it, and nobody has read it yet. It goes once you change the field.
- Claude looks again when you write to it: it sees your changes the next time it reads the draft, not while you type.

Drafts you imported, drafts your agents wrote for you, and drafts you haven't saved for 30 days, wait on one card in your Inbox, Your drafts.

An agent can turn a page of your wiki into several drafts at once, and sends none of them: you read them here and publish them together. Its one button publishes each where you may and sends the rest to the owners of their domains. A draft that needs a fix first stays, with what it needs.

Open a draft on the card to read it in the card's place. The bar says where you are, such as 5 of 21, and J and K go to the next draft and the one before. Esc, or the arrow beside 21 drafts, goes back to the list where you left it.

Publish it with Enter, Edit it, or choose Don't publish, which deletes it at once with Undo. Then the next draft opens.

When someone leaves the workspace, nobody can read their drafts any more. An admin can delete them in **Settings**, then **Advanced**, by how many there are.

## Waiting for review

A new item you send is Waiting for review until an owner decides. Context lists it with the chip Waiting, who sent it, how long ago and who decides. Only you, the owners of its domain and admins see it, and agents don't get it yet. Filter by Waiting for review to see them all.

While it waits, you can withdraw it from its page. If an owner closes it, your Inbox says Closed by them, with their reason.

## An example

The demo's item about the stop in Norway, owned by Sales, has every part. Here its dates leave out the year.

![The context item Online sales to Norway stopped on 4 August 2026, as its page shows it: its text, the line it quotes from the customs notice, its domain, owners and when it was last checked, its source, and beside it what it links to and its history.](../images/docs/item-light.webp)

| Part                    | In the example                                                                                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kind                    | Event                                                                                                                                                                       |
| Title                   | Online sales to Norway stopped on 4 August                                                                                                                                  |
| What agents should know | A new customs rule stopped all online sales to Norway, so orders there fell to almost nothing. There are no stores in Norway, so the webshop was the only way to buy there. |
| Applies to              | Orders, Units sold and Gross sales, in Norway                                                                                                                               |
| When                    | From 4 August, still going on                                                                                                                                               |
| Source                  | A link to the customs notice, and the line copied from it, which says parcels from webshops outside Norway are held at the border                                           |
| Check date              | Set for you. Once it passes, the item needs a recheck.                                                                                                                      |
| Don't conclude          | Fewer orders in Norway after 4 August do not mean fewer customers.                                                                                                          |

The same news, written weakly:

| Part                    | In the weak item              | What is missing                                                       |
| ----------------------- | ----------------------------- | --------------------------------------------------------------------- |
| Title                   | Norway is down                | What is down, what happened, and when                                 |
| What agents should know | Sales in Norway dropped a lot | The cause, and how to compare the weeks before and after it           |
| Applies to              | Nothing                       | The metrics and the values, so agents know which questions it answers |
| Source                  | Nothing                       | A link anyone can open, so an owner can check it                      |
| Don't conclude          | Nothing                       | The line that stops an agent from blaming the drop on customers       |

## Publish many drafts at once

In **Context**, filter by Draft to see your drafts, and tick the ones you have read, or tick them all. Publish, on the bar that appears, publishes them at once in a domain you own, or in any domain for an admin. Each goes through the same checks as in the editor. A draft that is missing something, such as a source, stays ticked and says what.

More than five asks once first, because agents get them from the next question. It says how many go, their domains and kinds, and a few of their titles. One Publish takes the first 50 as the list shows them, and says so first; the rest stay ticked, and the line above the bar offers Publish next for them. Undo makes them drafts again.

Your own draft for a domain you don't own goes to its owners as a suggestion, so the button says Suggest. When nothing you ticked can be published, the line above the bar says why, such as Nothing to publish: these 3 are published already.

## About our business

One or two sentences on what the company does: what you sell, to whom, where and through which channels. Ask reads it with every question, and an agent when it connects, as background, never as a source. An agent connected now gets a change when it next connects. An admin writes it in **Settings**, then **General**, under About our business, in up to 500 characters.

Leave out numbers, dates, deals, legal conclusions, secrets and personal data. Figures, deals, dates and what happened in a market are context items, and the rest stays out.

The words people use and what they mean go in Definitions, as terms with an owner, not here: Ask and agents get a term with each question that uses its word. Under the text, a line that defines a word Definitions already has says so.

Once there are domains or definitions, **Write a first version for me** drafts the text from your domains, metrics and definitions, with the model Ask uses. The draft is not saved: change what is wrong, then **Keep it**, or **Discard** it. Ask and agents read nothing of it until you keep it.

**Start from the guide** puts the shape of the text on the page, with a part in brackets for each thing to say, such as what you sell. Click a part, or press Tab, and type your own words. It can be kept once every part is filled in, and it is not saved before that.
