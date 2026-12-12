---
title: What's new
line: Changes people notice, newest first.
reviewed: 2026-12-12
---

## 0.1.2

2026-12-12

It can now read metric definitions from Snowflake and Databricks.

- Snowflake semantic views and Databricks metric views are new definitions sources. Both were built from the vendors' documentation and public samples, and have not yet been verified against a live account.
- In Integrations, Snowflake and Databricks now show their own logos, as the other tools do.
- In Agents and access, an agent's Details group its tools under Read context, Tell the owner and Drafts, say On or Off beside each switch, and count how many are on, such as 5 of 7 on. While Send a draft is on, its line says whom it sends for.
- The browser demo answers its four example questions as a local install with the demo data does, such as Checked for the question about orders in Spain.

## 0.1.1

2026-12-11

You can now try it in your browser, with no install.

- The landing page opens a demo that runs in your browser on invented data. Its Ask says no AI is connected and answers only its example questions.
- The site is now at getfootnote.io, and the old addresses lead there.
- Two new how-tos go from where your metrics are defined to an agent's first checked answer: [dbt MetricFlow](https://getfootnote.io/docs/connect-claude-code-to-dbt-metricflow/) and [views in model files](https://getfootnote.io/docs/connect-an-agent-to-cube/).
- The MCP Registry now lists it.
- A tool turned off for every agent now shows as off in each agent's Details, and counts as off.

## 0.1.0, the first release

2026-12-10

Your team writes down why a number moved, its owner checks it, and agents answer with it. This release is for trying on one computer, and is not ready for production.

- Ask answers from what is written, and says how far to trust it, such as Checked or Not found.
- Context, Definitions and the Inbox are where people write, review and publish.
- Connect an agent with one prompt, and choose what each agent may do.
- Run it with Docker, with the demo's invented data.

## Nothing written yet rows say how often agents asked

2026-12-09

In the Inbox, each Nothing written yet row now says how often agents asked, such as 30 asks, and the ones asked about most come first. Its second line says since when and how many this week.

- A gap nobody asked about this week waits behind one line at the end of its group on Needs me, and All lists it as before.
- On a list under 512 px wide the domain is a dot, and a screen reader still reads its name.

## Agents read drivers everywhere

2026-12-09

Agents and Ask read drivers in every workspace, not only in the demo and under `footnote dev`.

A `get_context` reply says how many drivers the owners wrote for the metrics asked about, and gives them when the agent asks, which it does for a question about why a metric moved or what affects it. A question about what a figure was gets the count only.

Each driver is still its owner's claim and never proof of a cause. The setting `FOOTNOTE_LAB_DRIVERS` is gone: a value left in your environment is ignored. See [Tools](tools.md) and [Definitions](definitions.md#what-moves-a-metric).

## The Inbox counts what it shows

2026-12-09

The place in the bar above a card, such as 3 of 20 in Needs me, now counts every card in the list, folded groups included, so folding a group no longer changes it.

- Go through no longer carries a number of its own: Needs me says how many cards are in it.
- A group of nine cards or fewer shows all of them.
- A longer group no longer ends in a Show more for a single card.

## The demo's agents read drivers

2026-12-08

In the demo and under `footnote dev`, agents and Ask now read drivers when a question asks why. Ask for what moves Orders and the answer can name the drivers people wrote, each as its owner's claim and never as proof of a cause. A question that asks what a figure is, or what it was, gets no drivers.

Your own workspace is unchanged: agents don't get drivers there yet. See [Definitions](definitions.md#what-moves-a-metric).

## Everyone can read the domains

2026-12-07

Domains and owners in Settings now opens for everyone in the workspace, not only owners and admins. A reader sees the domains, who owns each and how much context each holds, and opens a domain's page to read what it covers.

Its owners and admins change it: for anyone else the page has no controls, no invites and no email addresses. People stays with owners and admins, and only an admin adds a domain. See [Domains and owners](domains-and-owners.md).

## Write context brings what you told Ask

2026-12-07

When you tell Ask what happened and ask to write it down, such as "Orders are not being processed due to a vendor issue. Let's write that down", Write context under the answer now brings your words to the editor.

They wait in the writing help box, or Draft from text's where no AI model is connected, without the request to write them. Say them as they are, or change them first, and the draft fills in for you to check. A question is never brought along, and your words stay out of the page's address. See [Writing help](writing-help.md#from-ask-and-the-inbox).

## Ask's empty page is shorter

2026-12-07

With no AI model connected, as on the demo, Ask's empty page says so in one line, and an admin gets Connect a model at its end. Asked this week shows three topics, with the rest under More, and the demo's two questions to try are gone: the note under the header names the first. The way to connect your own AI now shows without a scroll.

## A lean driver panel, and drivers in one step

2026-12-07

A driver's panel shows what was written: the sentence, its two metrics, why, and whose claim it is. A place or dates show only when it was narrowed. Edit turns the panel into the same form you add one with, so you can change the metric or the way too.

Adding a driver is one step: Enter publishes it if you own the metric's domain, or sends it to the owner. A driver needs no source: it is its owner's claim. See [Definitions](definitions.md#what-moves-a-metric).

## Drivers leave the Context list

2026-12-06

Context no longer lists drivers, and Kind in Filter no longer offers Driver. A driver is read under What moves it on each of its two metrics' pages, and opens beside the page. Its check is a Needs a recheck card in the Inbox. In the editor, a driver's Applies to offers dimensions and values only, because its two metrics are in what it moves.

## Search a dimension's values

2026-12-06

A dimension's values open on a search, by name, other name or code in your data. Values that wait and the ones context names come first; Browse A to Z goes through the rest, 50 at a time. A dimension with 100,000 values opens as fast as one with ten. See [Definitions](definitions.md).

## Answer lines name what the answer cites

2026-12-05

In Ask, Conflict shows only when two items the answer cites disagree, and Outdated only when an item it cites needs a recheck. An answer that only lists what is written nearby, such as orders in other markets, stays Not found. See [Answer lines](answer-lines.md).

## Drivers in Context and in the Inbox

2026-12-05

Context lists drivers with the rest: Driver under Kind in Filter shows only them. Confirm again, under More on the bar, checks the ones you opened, as it does any item.

What moves it on a metric's page now says Beta beside its heading: drivers are new, and how they work may still change.

A suggested driver's review names the metric that moves, which way, the metric it moves, and how its owner knows. When a published driver says something about the same two metrics, it asks whether the new one replaces it, they disagree, or both hold.

## Change or merge a value

2026-12-04

Whoever publishes a dimension's values can change one in its row: its name, its other names and its code in your data. Open the menu at the end of the row and choose Edit.

Merge into… makes two values one: the value that goes becomes another name of the one you keep, and the items that apply to it apply to the one you keep.

A value that waits can be fixed with Edit before it is published, in the table or on the Names card. See [Definitions](definitions.md#change-or-merge-a-value).

## What moves a metric, on its page

2026-12-04

A metric's page, and its view in the side panel, show What moves it: the drivers people wrote about it, as a tree. Under each driver come the drivers of that metric, and after the tree comes what the metric itself moves. Each row says which way, why people believe it, where it holds, how much is published about that metric, and whether the driver is published.

Press A on a metric's page, or click the last row, to add one: pick the metric that moves it, which way, and why in a sentence. Enter keeps it as your draft and opens its panel. Add the source there, then publish it if you own the domain, or send it to its owner. Undo takes it back. Agents don't get drivers yet. See [Definitions](definitions.md#what-moves-a-metric).

The Built from tree, and the Built from, Used by, Converted from and Converted to rows on a metric's page, are gone: they told how a metric is worked out, not what moves it. A family's page still says how its variants are converted from one another.

## A dimension's values in a table

2026-12-04

A dimension's page lists its values in a table, with their other names, their codes in your data and how many items apply to each. Add value opens a row at the top: Enter adds a value and opens the next.

Paste a list shows what you paste as the table's new rows before anything is published. Lines that can't go in sit above it, each with its reason and a fix. A spreadsheet's code and name columns are read.

A value that waits is in the table for whoever added it, and for whoever publishes it, with Publish and Leave out. See [Definitions](definitions.md#values-of-a-dimension).

## A fifth kind of context item: the Driver

2026-12-04

A driver says what moves a metric, as its owner says, with a source: "Higher Sessions, higher Orders". Its title is that sentence. It holds everywhere and always unless you narrow it, and it always has a check date. A new driver about the same two metrics as a published one waits until its owner says how the two relate.

For now a driver comes in through an item file, and Context lists it with its kind. Agents don't get drivers yet. See [Context](context.md#the-four-kinds).

## Search finds values

2026-12-04

Press Cmd K, or Ctrl K, and type two letters or more of a value: "norw" lists Norway under Values, with the dimension it is a value of, such as Market. Enter or a click opens it the way a click on the value does anywhere else: its dimension's page at the value, lit. See [Definitions](definitions.md#values-of-a-dimension).

Search no longer puts Integrations ahead of a value you type, as it did from letters scattered over the names of the tools, so Enter opens the value. A tool's name, such as dbt, still finds Integrations.

## A name shows its card, and opens where you are

2026-12-04

Point at a metric, a dimension, a value, a domain or a person, or Tab to it, and a small card says what it is, what it means, and how many context items apply to it, with Show in Context. A click opens it: a metric or a dimension in the side panel, with Back to where you were; a value at its row on its dimension's definition, lit.

On a phone a tap shows the card first. In the Context list a name filters instead: it turns into a funnel when you point at it, looks pressed while its filter is on, and is in the row's More menu. See [Context](context.md#a-names-card).

## Filter and arrange the Inbox

2026-12-04

The Inbox has Filter and Display beside Needs me and All. Press Filter, or F, and narrow the list by domain, kind, or how long a card has waited.

Display groups the list by kind, domain or how long, orders it oldest or newest first, and shows each card on one line or two. A line under a filtered list says how many cards need you outside the filters. See [Inbox](inbox.md#filter-and-arrange-the-inbox).

The notes at the top of Definitions close too. Connect your AI stays closed once you close it, and "have no context yet" comes back when another definition has none.

## Filter Context by a metric or a market

2026-12-02

Press Filter, or F, on Context and type a few letters: "nor" finds Norway in Market, with how many items it would show. Pick a metric, any dimension and its values, a domain, a status, a kind, or In a conflict. Each filter is a chip, such as "Metric is Orders" or "Market is any of Norway, Sweden", and its "is" turns to "is not" with a press.

The address keeps the filters, so a link shows the same list. A metric or a value in a row's Applies to adds itself as a filter, and so does the count on Definitions. When nothing matches, the list says which filter to take off. See [Context](context.md#find-context).

## Context about a definition takes one line per item

2026-11-30

Under Context about on a definition's page and in its side panel, each item is one line: its icon and its title. When the list is wide enough the line also shows the item's domain and tags, without the definition's own name. In the side panel and on a phone it is the plain line. See [Definitions](definitions.md#a-definitions-page).

## The Inbox fits more cards on a screen

2026-11-29

Each card in the Inbox is one line: its icon, its title, its domain when the list is wide enough, and when it came in. On a phone, or in a narrow list, who sent it shows on a second line. A group shows its first six cards, then Show more. J and K go past the six without it.

After you decide a card, the next one that opens is the next in the list you see. When you searched, it stays among the results.

## Shift and Esc clear the filters

2026-11-29

On a page with filters or a search, Shift and Esc clear them all at once: Observability's Overview, Context, Definitions, the Inbox, Ask's chats, Help, People, Integrations and the domains in Settings. It works from the page and from the page's own search box. Esc alone still closes the smallest thing first and never clears a filter. The Clear buttons show the key in their tooltip, and ? lists it.

## Draft from text, beside the editor, with no AI model

2026-11-28

Where no AI model is connected, the panel beside a new item is Draft from text. Paste a message or a link, or say what happened, in its box, and the fields of the empty draft fill in from your words by rule.

A line above the title says what it filled in, with Undo, and each field it filled has a small mark. It cannot talk the draft through: that needs a model.

## Context by time shows every item, holds a large library and marks what agents asked

2026-11-28

Items with no dates stand on an Always line at the top of each group, which stays still while time scrolls past. Press N more to see the whole line in the side panel. The foot of the view says what each fill and mark means.

A folded group shows a quiet grey band of where its items start and end, and how many need a recheck beside its name. A strip over the view shows every year at once and the stretch on screen: drag it, or press where you want to go.

Fit shows every year on one screen, Cmd and the scroll wheel zoom where the pointer is, and arrows at the end of a row take you to the next item past the edge. A filter or search that leaves 400 items or fewer opens every group.

A dashed circle marks a day agents asked about something nothing is written for. It shows the topic and the day, never the question or who asked, and opens in the side panel with Write context. See [See what agents asked](see-what-agents-asked.md#who-sees-it).

## A definition's side panel matches its page

2026-11-28

The side panel that opens a definition beside Context, Ask and the Inbox now reads like its page: what it means first, in large words, its other names in one line with Add a name, a metric's Built from tree, the context about it, then the same closed rows.

A family's Variants row there shows the values its variants hold, with the usual variant, which an owner can change. See [Definitions](definitions.md#a-definitions-page).

## Writing help opens beside a new item

2026-11-28

Write context now opens the editor at once, with writing help beside it and the cursor in its box: paste a message or a link, or say what happened, and the draft fills in beside you.

The page that asked What happened? first is gone. Close the panel, and new items open without it in your browser until you open it again.

Write context under a Not found answer in Ask, and a Nothing written yet card in the Inbox, open writing help with what they found. Under an Outdated answer, and on a Needs a recheck card, Update it opens the item's editor with writing help asking what changed.

The arrow in writing help's box is called Say it, so Send is only the page's own button. Draft from text, in the editor's More menu, still fills the fields by rule, with no AI model.

## Connect your own AI from Ask and Definitions

2026-11-28

Until you connect an agent, Ask and Definitions show a quiet Connect your AI line. Choose the AI you use, copy what it needs, and the line says when it has signed in. It is gone once you have connected one.

Connect an agent now has a choice for each agent: Claude on the web or the desktop, Claude Code, Cursor, ChatGPT and Other agents. Claude and ChatGPT get their own steps for adding the address, and a coding agent still gets the prompt. See [Connect an agent](connect-an-agent.md).

## Plainer names for three things

2026-11-28

An item whose check date has passed, or whose definition changed, is now marked Needs a recheck, and the reminder to its owner is A recheck is due. In the Context list, the button that confirms the items you opened is now Confirm again.

The Inbox card for a question nothing is written for is called Nothing written yet everywhere, including this help. Not found stays the name of an answer line and of an alert.

Ask and your agent's tools use the new names too, and nothing you stored changed.

## A definition's page leads with what it means

2026-11-28

A definition's page shows what it means first, in large words, with one line on where the words come from. Its other names are one line under them, with Add a name.

A metric's Built from tree stays open. Variants, How it is built, Where it comes from and History are closed rows, each with a few words on what it holds. A family's page reads its values in the sentence, such as in EUR or USD, and lists up to ten variants one a line. See [Definitions](definitions.md#a-definitions-page).

## A source with no link

2026-11-28

What lives in someone's head or a chat thread has no page to link to. In the editor's Source, choose No link and write one line that says who or what says so, such as Pricing committee, 20 August 2026. The item can then be published, and agents are told there is no link to open. Your agent can write such a source too.

## Who you are, on your own data

2026-11-28

An install on your own data asks the first person who opens it for their name, their email and the workspace's name, and makes them its admin. It has no sample people.

## The first questions agents could not answer

2026-11-28

While fewer than five people have signed in, each question an agent finds nothing for shows in the owner's Inbox at once, as a Nothing written yet card. Later the usual count applies: 5 in 7 days.

## What to write next

2026-11-28

After the setup checklist, the Inbox keeps a Next card until five context items are published: the metrics nothing is written about yet, the ones agents asked about first, and where to find more of what your team knows.

## An agent writes many drafts, and sends none

2026-11-27

Your agent can turn a page of your wiki into context in one go: it writes each item as its own draft and sends none. They wait on one card in your Inbox, Your drafts, where you read them one after another and publish them together.

Your agents can now save 50 new drafts in 24 hours, with 50 waiting, up from 10 and 20. An admin can change both. See [Agent tools](tools.md).

## Whole words in Context by time and in wide tables

2026-11-27

In Context by time the line for today runs under the bars and their titles, not through them. A title whose bar starts before the left edge of the screen keeps its first words in view and ends in "...", on a phone too.

On a phone, and wherever a table is too wide for the page, Advanced and an integration's page show each row as a block: a setting's key, its value and what it does, or a folder with its domain, owners and documents. Nothing is cut mid-word and nothing scrolls sideways.

## Write context with your agent

2026-11-27

Write context now offers your own agent beside Fill it in. Write with Claude opens Claude's app on a new chat with a prompt ready: Claude writes the item with you as your draft, and you change the same draft in the app. Another agent you connected gets the prompt copied. It is also under a Not found answer and in the editor's More menu.

Your agent reads the draft again before each change, so it keeps your words. It looks again when you write to it, not while you type. In Claude Code, the same prompt is /footnote:write_context. [Write with your agent](write-with-your-agent.md) has the steps, and the line to keep in a Claude Project.

## A first item that is never lost, and nothing to guess

2026-11-27

A new owner's first hour lost words, or left them to guess. Now:

- A new context item saves itself as your draft once it has a title or a sentence. A reload loses nothing.
- When says how each choice differs, offers the date your text names, and takes a date you type.
- Don't conclude, left empty, adds nothing to what agents get. When your text gives a cause, the field says so.
- Every ready name on the Names card can be renamed before it is published, and short forms such as MRR keep their capitals.
- A definition with no description says where to add one in its tool.
- `SEED_DEMO=off docker compose up` starts with no demo and no definitions.

See [Write context](write-context.md).

## Metrics kept apart, and made one family later

2026-11-27

Metrics you keep separate on the Names card are now listed in Definitions, under Kept apart in the Families view, beside the families split since. An owner of their domain, or an admin, can make them one family there. A source's page in Integrations lists them too.

A family's History now names the person who published it, split it or made it one again, not the tool that reads its metrics. Delete on a family says to split it on its page instead.

## Counts in the thousands on a source's page

2026-11-27

A source's page in Integrations wrote counts in the thousands without a comma, such as "5062 definitions read". Its numbers, its activity and its list of what it reads now write 5,062.

## A new workspace says only what is so

2026-11-27

A first hour on a new install met screens that said something that was not so, or nothing at all. They now say what is so:

- After the demo, a start on your own definitions stops and says how to start empty, so the two are never mixed.
- Start from the guide, in About our business, gives the shape of the text to fill in, not the demo company's words.
- With no AI model connected, Ask gives each item's whole summary, and an admin sees how to connect a model.
- The Inbox says agents asked today on the day the first one asks.
- Agents and access counts the agents connected already, and a Domain field says when there is no domain yet.
- Invite people says when someone invited cannot sign in yet.
- A file address on the server itself that cannot be reached says why, and a key can be shown as you type it.

See [Set up your workspace](set-up-your-workspace.md).

## Tidier pages on a tablet and a phone

2026-11-27

A person's small round picture shows their initials, so the View as button on a phone and the author of a term in Definitions read as people. Definitions shows a term's marks in one column.

In Ask the sources under an answer are one list, in the order of their numbers, each on one line with the day it was checked, or what to do about it when it needs a look.

On a tablet an item waiting for review keeps its title in the top bar, and its other choices are in More. The documentation's top bar fits a tablet's width. On a phone a button beside a few words, such as a setup step's, sits under them.

## A phone's width keeps what a page holds

2026-11-27

A window made narrow enough to show a phone's layout started the page again, so a tested connection, and anything typed but not yet saved, was gone. The page now keeps it at every width.

## Room on a tablet, and buttons a finger can hit

2026-11-27

In a window under 1024 px wide the sidebar starts as its row of icons, so the Inbox, Ask and the lists have room on a tablet. The button at the top left opens it again.

The top bar of a page folds when it is narrow: its buttons show their icons before a title is cut short. On a touch screen the buttons in the top bar are the same size on every page, with room around each for a finger.

On a phone a side panel keeps all its buttons on the screen, the Context list gives its titles more room, and the table that compares a summary with its source fits the screen.

## One definitions tool at a time

2026-11-26

One definitions tool is on at a time, so Definitions lists each metric once. To switch, turn off the tool that is on in Integrations, then connect or turn on the other. Its definitions leave Definitions, and context that relies on one is marked until it is on again. See [Integrations](integrations.md#one-definitions-tool-at-a-time).

## Publishing many drafts says what happened

2026-11-26

Publish on selected drafts in Context shows "Publishing 50 drafts..." while it works, and its buttons wait until it is done. Drafts that were already published, by you a moment before, say "already published" instead of failing.

## Families with the same name are told apart

2026-11-26

Definitions listed the same name many times when several families shared it, such as Forecast Revenue. A read now gives each family a distinct name, and the families that already shared one were renamed once, with the change recorded in Settings history. See [Metric variants](metric-variants.md).

## Publish moves on at once

2026-11-25

Publish in a review opens the next suggestion at once. The one you left says Publishing, then Published once it is in, or why it couldn't be. Command and Z undoes your last decision from any screen, for as long as Undo is offered. See [Review a suggestion](review-a-suggestion.md#after-you-decide).

## The keys work on every list

2026-11-25

J and K move through Context, Definitions and the Inbox from the moment the page opens, and the row you move to takes the focus. With a side panel open, J opens the next row in it while the panel keeps the focus, and Esc closes the panel from anywhere. After a click on an Inbox card, one Enter opens it.

G then a letter goes to a place: I the Inbox, A Ask, C Context, D Definitions and S Settings. Press ? to see every key.

## See what a metric is built from

2026-11-25

A metric built from others shows them as a small tree, on its page and in the side panel, with the metrics they are built from in turn. Each line counts the published context about that metric, so you can see where something is written. It was replaced by [What moves a metric](definitions.md#what-moves-a-metric) on 4 December 2026.

## Lists keep their view, and Back goes back

2026-11-25

Context and Definitions keep their filters, search words, sort and grouping in the address, so a reload, or Back from an item's page, gives the same list with the row you came from in focus.

Moving through the Inbox with J and K no longer adds a Back step, so leaving the Inbox takes one Back. Esc, or the back arrow, on something opened from a list goes back to that list.

## Share a chat as a link

2026-11-25

Share chat, at the top of Ask, makes one link to a copy of the whole chat, under your name. Only people signed in can open it, each source only if they may read it, and it lasts 90 days. Stop sharing is in History. An answer no longer has a Share of its own. See [Share a chat](privacy.md#share-a-chat).

## Test a tool from its page

2026-11-24

Test connection is on every definitions tool's page now, under Connection, a tool set up on the server included. It tests the tool as it is saved, names each file a read skips, and says what to do when something fails. Families are always on the page too, with how to make one in your tool.

## Figures leave Ask, for now

2026-11-24

Ask no longer shows a number read from your definitions tool, and its page in Integrations has one connection again. Your workspace keeps no figures: an answer says what is written about a number, and the number itself is in the tool that holds your data.

## Drafts are yours alone

2026-11-24

Only the person who wrote a draft can see it now. Owners and admins see it once it is sent, as Waiting. The editor has Save as draft, and a draft's page sends or publishes it as it is.

Drafts you imported, or haven't saved for 30 days, wait on one card in your Inbox, which publishes or sends them all at once. An admin can delete the drafts of someone who left, without reading them. See [Write context](write-context.md#save-as-draft).

## Five tools for agents

2026-11-24

Agents now call five tools. Given no words, find_context lists what is defined and written down, a page at a time, with each item's summary. read_context gives an item's links with every read, so Agents and access no longer has a Let agents follow links switch, and Settings lists five tools.

Only get_context says to call it first, and only for a question about a metric, so an agent looks a name up with find_context. In Claude Code, get_context loads when a session starts. See [Agent tools](tools.md).

## The period you chose, in the answer

2026-11-24

When you choose other dates in Read as, the new answer says so: its Read as names the period with its days, such as last month with its first and last day, and its first sentence names it. The answer above keeps its own dates. An answer about what a metric means offers no dates, since they do not change it. See [Ask a question](ask-a-question.md#ask-again-at-other-dates).

## Waiting for review, and Don't publish

2026-11-23

A new item someone sent now shows in Context as Waiting, with who sent it, how long ago and who decides, to its sender, its domain's owners and admins. Filter by Waiting for review to see them all.

On its page an owner can publish it, edit it and then publish it, send it back with a note, or choose Don't publish with a reason. The sender reads who closed it and why in their Inbox. See [Review a suggestion](review-a-suggestion.md#from-context).

## Families where you connect a source

2026-11-23

Test connection now leads with the families a read would find: how many of the metrics are variants, and how each family was found, declared in your tool, from the calculation, from a rate or by names that look alike. A family found from a rate is now its own kind.

The Names card has a Families part apart from the Names, and a source's page counts its families with Review families. See [Variants](metric-variants.md#what-test-connection-says).

## Buttons that start with what you asked for

2026-11-22

The buttons that open a screen now fill in what they are about. Add the word to Definitions, under an answer that found a word nobody defined, opens a new term with that word. A definition card with no context yet offers its owners Write context.

In the Inbox, a report from Ask shows the question asked, with Try this question, and a card that needs a recheck because a definition changed has See the definition. See [Keep context up to date](keep-context-up-to-date.md#reported).

## Ask opens the screen it explains

2026-11-22

An answer in Ask that says how to do something in the app, such as writing a context item or inviting a colleague, now ends with a button that opens that screen. When the screen is not yours to use, the answer says who does it instead. See [Ask a question](ask-a-question.md#ask-how-it-works).

## Help pages open their screen

2026-11-22

Every help page about a screen now says where to start and has a button beside its title that opens that screen, such as New context on [Write context](write-context.md#add-a-context-item).

## Families declared in your tool

2026-11-21

A family can now be declared in your tool, under each variant's `meta.footnote`, and the Names card marks it declared in your tool.

A metric in USD worked out from its EUR twin is a family by Currency when its rate column converts other pairs too, and inside a family its page shows a Converted row, such as USD from EUR by the column. Metrics whose names alone look alike wait under Look alike, to publish as one family or apart. See [Variants](metric-variants.md#declare-a-family-in-your-tool).

## What a metric is built from

2026-11-21

A metric's page now says what it is built from, read from your dbt project: a ratio's two metrics and a derived metric's inputs, each a link, and the columns its calculation reads. Each input says which metrics use it. It was replaced by [What moves a metric](definitions.md#what-moves-a-metric) on 4 December 2026.

## Families of metrics

2026-11-20

A model with a metric for each currency and channel now shows each set of variants as one family, such as Revenue with 250 variants. The Names card publishes a family with one press, Definitions lists it once with a family mark, and a search for a variant finds its family.

Context about a family applies to every variant, and needs a recheck once when any of them changes. See [Variants](metric-variants.md#if-you-keep-a-metric-for-each-variant).

## Light and dark in the docs

2026-11-20

The Docs area has the theme control at the end of its header, as the rest of the app does, and keeps the same choice. Each page names the version it describes, with a link to read the latest on the web.

## A metric for each currency

2026-11-20

Test connection says when many metrics look like variants of a few, such as a metric for each currency, and links to [a page on modelling them as a dimension](metric-variants.md). It also reads a dbt file of up to 20 MB, and says how large a larger one is.

One context item can apply to hundreds of metrics and publishes in one step. When a question names no metric, agents are offered the metrics its words name. Definitions stays quick at thousands of rows, and the Inbox shows what needs a recheck before setup is done.

## The docs show the screens

2026-11-20

Docs pages can now show the screen they are about, in light or dark as you read them. New pages cover [asking a question](ask-a-question.md), [keeping context up to date](keep-context-up-to-date.md), [a question nothing answers](when-nothing-is-written-yet.md) and [what agents asked](see-what-agents-asked.md). [Agent tools](tools.md) is now one page, with what each tool takes and gives back.

## A new name and a new mark

2026-11-18

The app and its docs have a new name and a new mark.

## Agents get the definition in every reply

2026-11-18

When an agent asks about a metric, get_context gives the first sentence of its definition, in the words of the tool it comes from, in the short reply too. An agent that has used its calls for the minute still sees the tools, and a refused call says how many seconds to wait.

## Ask checks each answer before you see it

2026-11-18

Each sentence of an answer is held to what Ask read: its numbers and the items it cites. An answer that fails is written once more, and a sentence that still fails is replaced by a plain one. A sentence no longer loses words where a reference was taken out.

When no AI model is connected, as on the demo, Ask's empty page says so: answers list what your team wrote and an owner checked.

## The Inbox and Ask count the same week

2026-11-18

The Inbox's line for this week counts as Ask's Asked this week does: the last seven full days. Needs a recheck counts the same items as Context and Settings, so a domain shows one number everywhere.

## Choose the period on the read line

2026-11-17

The days on Ask's read line are a menu: Today, Any date, Last month, Last quarter, Last year and Pick dates. Each asks the same words again for that period.

A follow-up reads its period from your last question, so "and the month before?" moves it back a month. When a month without a year finds different items in two years, Ask asks which year you mean.

## The box sits under the question

2026-11-17

On a wide screen, a new chat has its box under the question, with the states an answer can have below it. The first question moves the box to the bottom. Asked this week opens with a bar of its topics by state.

## Ask says how it read your dates

2026-11-16

The read line says where Ask had to guess, such as "year not given". Words like "since the customs rule" read from the first day of the event of that name, and the read line names the event. Once the workspace sets the day its fiscal year starts, "Q3 FY26" reads as that quarter of the fiscal year.

## Used is one line

2026-11-16

Under an answer, Used is one line: how many items, and how fresh they are. Open it to see each one. An item that needs a recheck or is out of date stays in sight, with its own Mark it still true.

## Answers arrive a sentence at a time, in your language

2026-11-16

Ask shows each sentence of its answer once it is checked. It answers in the language you ask in and keeps every name as it is written. When nothing is written about a question, Tell the owner sends it to the owners' Inbox.

## Disconnect the agents you connected

2026-11-16

Everyone has Settings now. Agents and access lists the agents you connected, each with Disconnect, so you do not need an admin to take one away.

## The Inbox opens on what is for you

2026-11-15

Mentioned you and Suggestions come before the chores, and every group folds from its header. Needs a recheck starts folded when it holds more than 10 rows. Its card opens the item's text and names the definition that changed, with the day it changed.

## A suggestion says when the item changed under it

2026-11-14

A suggestion written before its item got a new version says so, and its first action returns it to the person who sent it. An owner can close a suggestion to archive an item, with a reason.

## The app opens on Ask when nothing needs you

2026-11-14

The app opens on the Inbox only when something waits for you, or on a new install's setup. Otherwise it opens on Ask.

## The editor says Saved only when it is

2026-11-13

The editor says Not saved yet until the first save, and leaving with words not saved asks first. A source that is not a link is marked at its field, and the reasons a publish was refused show at their fields.

## Search opens the definition on Enter

2026-11-13

In search, definitions come before context, and Enter opens the first row.

## The demo opens as its admin

2026-11-12

The demo signs you in as its admin. View as, at the top of every page, shows the same company as a domain owner or a reader sees it, without signing out.

## Filter by any dimension: pick it, then its values

2026-11-10

Overview's Filter button, or F, opens one list: pick a field or a dimension, then its values, the ones agents asked about most first, with what each counts, a search, A to Z, and is or is not. Type two letters to find a value in any dimension.

A filter reads in parts, such as Store · is any of · 3 values, and a click on its middle flips is and is not.

Beside the topics, the filter lists keep the fixed fields, one By list you switch between dimensions, and a list for each dimension an admin keeps here for everyone. Your recent dimensions come first in the filter, and stay in your browser.

## Select days on the chart, and drill into a bar

2026-11-03

Drag across Overview's chart, or press B and then Shift and the arrows, to select some days: the numbers add up just those days, the filter bar says which, and a link keeps them. Press a part of a bar to look at only that answer. Escape clears the days.

## Filters as chips, and filter lists with counts

2026-11-03

Overview's filters are chips you add from the bar (press F, or / to type), change in place, move and take off one at a time. A filter can keep a value or leave it out, and you can filter by market and metric too. Filter lists beside the topics show every value with what it counts. A link keeps every filter, and Back undoes the last change.

## Overview and Questions are one page

2026-11-03

Overview now holds the topics too: the numbers, questions per day and the topics follow the same range, domain, kind of agent, view and filters, and a changed number counts to its new value.

## "What is" starts with the definition

2026-11-03

Ask what a metric is, and the answer starts with its definition, in the words of the definitions source. With no context written about it, a Definition mark stands where the answer line would be.

## The review's Preview is the item's page

2026-11-03

In the review, Preview shows the item as its Context page will read once you publish it.

## Emoji in comments

2026-11-03

Type : in a comment to open the emoji list, and letters to narrow it.

## The Inbox pane starts with what agents say

2026-11-03

Select a card in the Inbox to see what agents say today, and what they will say after you decide. The button at the foot is named for the decision, and the other choices are buttons beside it, with their names.

## Observability opens on Overview

2026-11-02

Observability no longer has a Summary page or its monthly digests. It opens on Overview.

## Ask reads like a chat

2026-11-02

The answer line is a badge at the head of the answer, and the badge opens a card that says what it means. Sources are chips under the answer, and its actions are one row of icons. A question that gets nothing back stays in the chat, with Ask again.

## Conflicts are a filter of Context

2026-11-02

Conflicts is a filter of the one Context list, and every item in a conflict has a Conflict chip.

## Ask writes its answer as it goes

2026-11-01

An answer in Ask arrives a sentence at a time, and Esc stops it. Ask takes one question at a time. Ask next is gone: Ask offers questions only after one it could not answer.

## Ask about Definitions

2026-11-01

Ask answers questions about what Definitions lists, such as "list 10 dimensions", "how many metrics" or "what markets are there". When it looks nothing up, it says what it can answer.

## Publish without review

2026-10-31

An owner can let one agent publish low-risk new items in their domain without a review round, once an admin switches it on. Each one names the owner, and can be undone from its history: [Publish without review](publish-without-review.md).

## Compare two items that disagree

2026-10-31

Two context items that disagree open side by side. Keep this one, Keep both, Not a conflict or Ask the owner, each with why. Ask, the Inbox and the review lead to the same view with Compare and decide.

## Every agent has a name

2026-10-31

Every connected agent is listed by its name, with who it works for. An admin switches each of its tools on or off in its Details.

## Comment on a line in the review

2026-10-30

In the review, press C on a line or a field to leave a comment there. A comment can be marked as done, and opened again.

## The review shows the source

2026-10-30

The review opens on Source: each field before and after, and the text with line numbers and the changed words marked. Preview shows the rich text.

## Ask about the context itself

2026-10-30

Ask answers questions about the context's own records: what was created or changed, what needs a recheck, what is archived, who owns a domain, how many context items there are, and what agents asked that found nothing.

## Every list sorts both ways

2026-10-30

Choose a sort a second time to turn it around: A to Z becomes Z to A, and Newest first becomes Oldest first.

## Try a figure

2026-10-30

Figures show as the second connection of your definitions source, and Try a figure reads one value to show that the connection works.

## Access keys

2026-10-29

An Admin can make an access key for a bot or a scheduled job in Settings. A key names no person.

## Connect a tool in five steps

2026-10-29

Settings, Integrations connects a tool in five steps, from picking it to its schedule. Change settings goes through the same steps, and Disconnect stops reading it: [Integrations](integrations.md).

## Saved questions and alerts

2026-10-28

A saved question is checked again, and Quality shows whether its answer is the same, changed or needs a look. An alert rule raises a card in the owner's Inbox.

## Documents become suggestions

2026-10-28

Connect Markdown files in Git, or Google Drive, as a content source, and its documents arrive as suggestions to review.

## Related items

2026-10-28

A context page lists the items related to it, and opens one beside the page.

## Sign in with your company's account

2026-10-27

People can sign in with the company's OpenID Connect provider. An Admin invites people and gives them the Admin or Member role.

## Help in one place

2026-10-23

One Help menu in the sidebar, a short Help page, a card on every answer line, and ? for the keys.

## Agents can follow links

2026-10-23

An agent can follow a link between context items, definitions and domains, one step at a time. Related shows the same.

## Synonyms are tags

2026-10-22

Type other names for a definition and a comma; a word that already means something else says who has it.

## Event, Warning, Rule and Guide

2026-10-22

The four kinds of context have short, plain names.

## The review waits while you type

2026-10-21

Single keys never act in a note, offline publishing waits, and Publish the ones you've read lists them first.

## Connect an agent with one prompt

2026-10-20

A live line shows waiting, then Connected, with the agent's name and yours.
