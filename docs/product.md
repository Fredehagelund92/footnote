# Footnote v1: the product

This page says what Footnote v1 is: the job, the people, the promise, every screen with its address, the six answer states, the kinds, the roles, the privacy rules and the words. It is short on purpose. The details of each rule are in the [design contract](design/design-contract.md), the [copy rules](design/copy.md) and the [requirements](requirements.md).

|                      |                                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status               | v1 spec, written from the approved mockup                                                                                                                                                                     |
| Date                 | 2026-10-25                                                                                                                                                                                                    |
| Acceptance reference | The Footnote v1 mockup, in git history, under the tag `mockup-archive` (section 14)                                                                                                                           |
| Written for          | Everyone who builds, reviews or runs Footnote: contributors, coding agents, and the people who pick Footnote up for their own company                                                                         |
| Order of authority   | The app first. Then this page and the design contract, which say what it does. Then the requirements, which are changed to match both. The mockup is a reference ([section 14](#14-the-acceptance-reference)) |

## 1. The job

Company data shows what happened to a number. It rarely shows why. A market closed, a tool changed how it counts, a partner's data came late. People know this. An AI agent cannot see it, so it guesses.

Footnote is a library of checked context that agents read before they answer. People write down what the numbers do not show. The owner of each domain checks it and publishes it. Agents get only what an owner published, each item with its source and its check date. When nothing is written down, the agent is told that too.

One sentence for the product: **agents read checked context before they answer.**

## 2. Who it is for

| Who                  | What they do in Footnote                                                                                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A member             | Writes context and sends suggestions. Asks questions in Ask. Comments. Sees what is waiting on them.                                                                                                  |
| An owner of a domain | A member who owns one or more domains. Reviews and publishes the context of those domains. Checks it again when its check date passes. Saves questions to watch.                                      |
| An admin             | Runs the workspace: people, domains, agents, integrations, limits. Can do everything an owner can do, in every domain.                                                                                |
| An agent             | Software outside Footnote (for example a coding agent or a chat app) that connects over MCP and calls the seven tools (section 10). It reads. It may also suggest, and write a draft with the person. |

The data team that runs Footnote is the first reader of this page. The people it serves are in finance, marketing, operations and management. Many of them read English as a second language. They know their business. They should never need to know data or AI words. [Copy rules](design/copy.md) says how Footnote speaks to them.

## 3. The promise

1. **Agents read only what an owner published.** A draft, a suggestion or a comment never reaches an agent.
2. **Every item has a source and a check date.** An item whose check date has passed is marked, and agents are told it may be old.
3. **Nothing written down is said as nothing written down.** An agent never fills a gap with a guess that sounds sure.
4. **People decide, software proposes.** An agent or an integration can suggest. Only a person publishes. An owner may decide in advance for one named agent's low-risk new items in their domain ([Publish without review](help/publish-without-review.md)); each is still their decision, under their name, and can be undone.
5. **Footnote stores no numbers.** It reads what a metric means, never its data, and says so when a question needs a figure.
6. **Footnote keeps no record of what people asked an agent.** It keeps only what a question was about and how often (section 9).

## 4. How it works

1. **Write.** Someone writes a context item, or an agent or an integration sends a suggestion.
2. **Review.** The owner of the domain sees the suggestion in the Inbox. The review shows exactly what changes, whether the claims match the source, whether it clashes with live context, and what agents would say before and after. The owner publishes it, edits it, or returns it with a note.
3. **Agents read.** An agent calls `get_context` with a question. It gets an answer line (one of six states), the items that apply, and one sentence to pass on.
4. **Gaps come back.** A question that found nothing, again and again, becomes a Nothing written yet card in the owner's Inbox, with a draft ready to review.
5. **Checks stay fresh.** Every item has a check date. When it passes, the owner gets a Needs a recheck card. Saved questions are checked again after every change, for free, so a publish that makes an answer worse is seen at once.

## 5. The screens and their addresses

The mockup writes an address after `#` (`#/inbox?demo=week`). The app uses the same paths and the same search names without the `#`. The mapping is one to one. Scenario flags such as `demo`, `state`, `example`, `links`, `connect`, `quality`, `bulk`, `decide` and `slow` only set up a demo or a fault for tests. They are not part of the product and never reach a production build.

The sidebar has four places: **Inbox**, **Ask**, **Context**, **Definitions**. At its foot: **Help**, **Observability** (admins and owners) and **Settings** (admins; owners see Domains and People). A search field sits at the top of the sidebar. The account button shows your avatar and name; the user menu it opens shows your role and every domain you own, and holds Connect an agent and Sign out. The theme menu is at the right end of every header.

### Inbox

| Screen                                                  | Address                                                 |
| ------------------------------------------------------- | ------------------------------------------------------- |
| Needs me                                                | `/inbox`                                                |
| All, with "yours, waiting on others" and Done           | `/inbox?tab=all`                                        |
| A card selected, its quick view in the pane             | `/inbox?card=<id>`                                      |
| Going through, one card at a time, and the run's end    | `/inbox?run=<token>&card=<id>`, `card=end`              |
| Narrowed by Filter, arranged by Display                 | `/inbox?domain=sales&kind=suggestion,gap&sort=oldest`   |
| The full-screen review of a card                        | `/inbox/<id>/review`                                    |
| A card's context item in the dock                       | `/inbox?card=<id>&dock=context.<item>`                  |
| Setup checklist on a new install                        | `/inbox`, shown while setup is unfinished               |
| Connect an agent as a dialog, search, shortcuts, report | `/inbox?open=connect`, `palette`, `shortcuts`, `report` |

The Inbox is a list in the middle and a detail pane on the right. The dock takes the detail pane's place, so there are never two right panels. The list is ordered by need, in groups with counts, Names first, since a read's names come before anything else, then what people wait on: Mentioned you, Suggestions, then Nothing written yet, Reported, Saved questions, Alerts, Returned to you (a suggestion of yours an owner returned with a note), Needs a recheck and Your drafts (one card for the drafts you imported or have not saved for 30 days, which publishes each where you may and sends the rest to the owners; a draft opens in the card's place, held in the address, with its place such as 5 of 21, J and K to the next and the one before, and Publish, Edit and Don't publish, after which the next draft opens). Under All it adds Waiting on others and Done. Every group folds from its header, which keeps its count; Needs a recheck starts folded when it holds more than 10 rows, unless a link points into it, and a search shows every match; its header names whose domains it counts, and the sidebar badge says it counts the checks due with the cards waiting. A card is one 36 px line: its kind's icon (a triangle when it needs care first), the title, a quiet mark for a mention of you or a new reply, a Nothing written yet row's asks ("30 asks", "under 5 asks"), the domain as a dot from 384 px of list and with its name from 512 px, and when it came in (a done card says its outcome); who it is from and what it changes are read out, and show on a second line in a list under 384 px, as on a phone. A group of nine cards or fewer shows them all; a longer one shows its first six and then Show more ("Show 10 more (15 not shown)"), ten at a time, and never a Show more for one card; J and K, a link and the next card after a decision draw a card past the six when they reach it. After a decision the next card is the next one down the list on screen that needs you, else the first above it: a search or a folded group keeps it inside what you see. One quiet sentence under the heading says what agents asked this week, in counts only, the same count as Asked this week in Ask. It counts the whole workspace, whoever reads it, and says so: "Across the workspace, agents asked 142 times this week." A domain's cards go to every owner of the domain and to every admin, so co-owners share one list and a decision leaves it for all of them; an alert goes by its rule's audience, and drafts and mentions stay the person's own. The pane's bar says the card's place in the tab's list ("3 of 20 in Needs me"), folded groups counted, so folding a group changes no number.

**Filter and Display** sit beside Needs me and All. Filter (F) is Context's chip bar over the Inbox's own fields: Domain, Kind (the groups above) and Waiting (Today, 1 to 7 days, Over a week, by the service's day), each value with how many cards it would show, is or is not. Display groups the list by kind (as it comes), by domain A to Z, by how long cards have waited (the oldest first) or not at all, orders each group by need, oldest or newest first (a card with no time, a mention, last), lays rows out as the width allows, always on one line or always on two, and has each row say when it came or how long it waited. Show as it comes puts them back. Both are in the address, one model with Context's (`lib/list-view.ts`): a filter keeps keys, never names (`domain=sales&kind=gap&waited=longer`), and a usual choice is left out (`group=domain&sort=oldest&rows=one&time=waited`), so a saved view can keep the address alone. A view only narrows: Needs me and the sidebar's badge are still the person's whole Inbox, and under a filtered list one line says how many cards need them outside the filters, with Show them. Filter and Display decide nothing and change nothing for anyone else. Display's choices are dropdowns like the product's other selects, and the bar stays in the same place on Needs me and All.

**Go through** (W, or the outline button beside the search field) opens what the list shows under Needs me one card at a time: the search, the order and folded groups too. The list steps aside for the card, in the same pane, with "5 of 20", a meter and what the list showed in its bar, the arrows across, and the way back to the list. From 1100 px a Next up column beside it lists the next four cards and how many are left. A decision opens the next card of the run. J, or the Down and Right arrows, goes on without deciding, and K, or Up and Left, goes back; the arrows work from the page or from a button on the card, never while typing. A card passed stays in Needs me as it was: going through decides nothing and changes no card. After the last card the run ends: it says how many cards were done and how many still need you, with Go through the ones left and Back to the list. The run sits in the address and its cards in the browser, so a reload and Back keep the place; a run the browser does not keep starts again on Needs me. Esc, the back arrow or Back return to the list on the card the run was on. On a phone it is the card's own page, with the same bar and 44 px controls.

A Nothing written yet card shows a gap: a topic agents keep asking about with nothing written down for it. In the list, the gaps come in the order of demand: the most asked since the first time first, then this week's asks, and each row says its total ("30 asks", or "under 5 asks" where a count is hidden) with "Agents asked 30 times since 29 Sept, 4 this week" on its second line. On Needs me a gap nobody asked about this week and nobody told the owners about waits behind one quiet line at the end of the group ("Show 1 not asked about this week"); it still counts, and All lists it as any other. A gap is Open, Covered or Set aside. It is Open while agents keep asking. Publishing context written from its card, or a suggestion written for it, covers it, and the card leaves the Inbox. So does anything else published that answers its topic, for a gap about something missing that nobody reported on: every 15 minutes its topic is asked as an agent would ask it, for its own month and the latest month agents asked about and found nothing, and an answer that is Checked or Outdated for both covers it. A topic only partly answered keeps its card, which says something is written about it now. A gap someone reported on, like a gap of another type, closes only from its card. Not something we write down sets it aside. Undo of either opens it again. When agents ask about a covered topic again and still find nothing, a new gap opens.

Ask someone who knows, on a Nothing written yet card without a draft and on a Needs a recheck card, copies a link to one question for the owner to paste where the company talks. Nothing is sent, and the card keeps only the day the link was copied. The link opens `/question/<id>`, outside the app's shell, for anyone signed in: the topic in large letters (metric, values, dates, never the words of a question), one answer, and one button that sends it to the owners under the person's name. On a Nothing written yet card the answer is a suggestion for the gap, which may come without a source; its owner adds or confirms one before it can be published. On a Needs a recheck card it is Yes, still true; It ended on a day; or I don't know, shown on the card, and the owner still does the check. Agents get none of it before a publish.

### Review

| Screen                           | Address                   |
| -------------------------------- | ------------------------- |
| The review, a queue by sender    | `/inbox/<id>/review`      |
| The quick view in the Inbox pane | `/inbox?card=<id>`        |
| The quick view in the dock       | `/inbox?dock=review.<id>` |

The quick view never publishes. The review is a full-screen page inside the app, with the sidebar folded to its rail. Section 6 of the [design contract](design/design-contract.md) has its anatomy. In the review, a comment can hang on a line of the text or a field; anyone who reads the suggestion resolves or reopens the thread, and open threads never hold Publish.

### Ask

| Screen                              | Address                                     |
| ----------------------------------- | ------------------------------------------- |
| Ask, empty, with Asked this week    | `/ask`                                      |
| A source in the dock                | `/ask?dock=context.<item>`                  |
| Ask in the dock beside another page | `<page>?dock=ask`                           |
| History                             | the left side of `/ask`; a sheet on a phone |

The empty Ask shows Asked this week: a bar of its topics by state, then one line per topic with its state and how often it was asked. On a screen wide enough, the box sits under the question, with the states named under it, until the first question docks it at the bottom. Until agents have asked anything, it offers up to four first questions instead, made from what the workspace has written: the scopes of its published context items, then its metrics. A workspace with nothing written yet gets no first questions, only the empty page's words. Those first questions are the only ones Ask suggests, with one exception: every refusal (a question Ask will not answer, such as one about one person's work) ends with questions to press, "What changed this week?" and "List the conflicts", and pressing one asks it. Under any other answer nothing in the chat suggests a question to ask. A dead end (a question it could not read, section 6, or a Not found answer, which keeps its next step) says in words what Ask can answer instead.

An answer arrives the way it does in other chat tools. The question shows in the chat the moment it is sent, and **Stop** takes the place of Ask until the answer is done. One quiet line says what the look-up is doing, from its real steps: "Looking up context...", then "Reading 3 context items...". The answer line, its sentence and the sources come in with the engine's answer and do not change after. When a model writes the words for the person (`models.assistant`, with real models), they then grow as they are written, a checked sentence at a time, each shown word by word. Each sentence is checked before any of it shows: it cites only the answer's items and adds no number they do not give. The words may use Markdown (bold, italic, code, lists, numbered lists, short tables and links) and are drawn as that, never as raw HTML. A link goes only to a help page or to an address the reads or the question give word for word, and opens as a source link does. Copy still copies plain text. The first sentence that fails ends the words there. When no sentence passes, Ask shows its own words from the items. The model never decides the state or the sources. Stop ends the look-up and the model's words: the answer finishes the sentence on screen, keeps its state and sources, and says it is not finished. A new question goes to the top of the view, and the view then stays where the reader puts it.

Ask also answers questions about the context's own records, such as "give me context created in the last 24 hours" or "who owns Sales?" (FR-718). The list is closed, and no model reads or writes them: what was created, what changed, what needs a recheck, what is archived, who owns a domain (or a metric's domain) and which have no owner, how many context items or definitions there are, what agents asked this week that found nothing, which context items disagree ("list conflicts", "any conflicts in Sales?", "what is unresolved?", each pair opening its own page, as Context's Conflicts filter lists them), and what Definitions lists: the metrics and dimensions ("list 10 dimensions", "how many metrics are in Sales?") and a dimension's values ("what markets are there?"). Each is counted from what the Context list shows the person asking, never a draft and never what one person did. A records answer has no answer line: a **Records** chip, the sentence "From the app's own list of what was written and changed. Not from your sales data.", one plain sentence, and at most five rows that open in the right panel, or a small table of counts, with Context keeping the full list. Nothing found is an answer too: "Nothing was created in the last 24 hours.", with the period in UTC and when the latest one was. It ends "This answer is only for you. Agents do not get it." A question about one person's work ("what did Maria write this week?") is refused, with what Ask can say instead.

Ask is the steward's companion for the context itself: what is missing, stale, conflicting or unowned (FR-720). Agents are the companion for numbers and advice, because Footnote keeps no numbers. So Ask also answers an analysis of the records, from what the person may see: "what definitions are missing?", "which metrics have no owner?", "is anything written twice?", "how complete is the Sales domain?", and from their own Inbox, "what is waiting on me?". Code counts every line. Each count has its denominator ("13 of 22 metrics"), up to four sections of up to five rows open their records, a ranking says its rule, and a last line says what the read cannot see, such as a definition the source does not hold. Nothing here sets an answer state.

### Context

| Screen                                     | Address                                  |
| ------------------------------------------ | ---------------------------------------- |
| The list                                   | `/context`                               |
| The list, only the items in a conflict     | `/context?show=conflicts`                |
| The list, filtered to a metric and a value | `/context?metric=Orders&d.market=norway` |
| A context item in the dock                 | `/context?dock=context.<item>`           |
| A context item's page                      | `/context/<item>`                        |
| New context                                | `/context/new`                           |
| A draft from a Nothing written yet card    | `/context/new?gap=<id>`                  |
| Edit                                       | `/context/<item>/edit`                   |
| Suggest a change                           | `/context/<item>/suggest`                |
| Try it from the editor                     | `/context/new?dock=try.editor`           |
| A conflict, to compare and decide          | `/context/conflicts/<item>.<item>`       |
| A conflict in the dock                     | `/context?dock=conflict.<item>.<item>`   |

Filter, or F, narrows the list with the same chips as Overview's filter bar, counted in the browser from the items the list already holds: Metric, every dimension and its values, Domain, Status, Kind and In a conflict, each kept, any of several, or left out ("Metric is Orders", "Market is any of Norway, Sweden"). Typing in Filter finds a field, a dimension or a value with how many items it would show; those counts leave out the field's own chip, so its other values stay in sight. The address keeps the chips in Overview's words (`metric=Orders`, `d.market=norway,sweden`, `!` for is not), so a link or a reload shows the same list. A metric or a value in a row's Applies to adds itself as a chip, and the rows show the names the chips chose first. Definitions' count of the context about a metric, and Show in Context on a definition, open the list filtered to it. A list the chips empty names them, and offers to take each one off with what it would then show.

Conflicts is a filter of the list, not a list of its own: All or Conflicts above the list (with how many conflicts there are), or In a conflict in Filter, shows the same table with only the items in a conflict. Every item in one carries a **Conflict** chip, filtered or not; the chip, or Compare and decide in the row's menu, opens the pair.

### Definitions

| Screen                                      | Address                        |
| ------------------------------------------- | ------------------------------ |
| The list                                    | `/definitions`                 |
| A definition in the dock                    | `/definitions?dock=def.<name>` |
| A definition's page                         | `/definitions/<name>`          |
| A definition's editor (terms and synonyms)  | `/definitions/<name>/edit`     |
| New term                                    | `/definitions/new`             |
| Connect the definitions source (from setup) | `/definitions?setup=1`         |

### Settings

Inside Settings, the app sidebar gives way to the settings menu, with Back to app on top. Seven sections in three groups: Workspace (General, Domains and owners, People), Connections (Agents and access, Integrations), System (Hosting, Advanced). Someone who isn't an admin has Domains and owners, read only unless they own the domain, and Agents and access, where they see and disconnect the agents they connected; an owner also has People. A domain's page for anyone but its owners and admins draws no controls, no invites and no email address. Settings itself opens for everyone, on their own section (an owner's domains, anyone else's agents); any other section says who to ask and leads to theirs. Only an admin adds a domain.

| Screen                                 | Address                                      |
| -------------------------------------- | -------------------------------------------- |
| General (About our business)           | `/settings/general`                          |
| Domains and owners                     | `/settings/domains`                          |
| A domain as its own document           | `/settings/domains/<domain>`                 |
| People                                 | `/settings/people`                           |
| Agents and access                      | `/settings/agents`                           |
| Integrations                           | `/settings/integrations`                     |
| One integration                        | `/settings/integrations/<id>`                |
| Connect an integration, five steps     | `/settings/integrations/<id>/connect?step=1` |
| Hosting (what the host set, read only) | `/settings/hosting`                          |
| Advanced (limits, editions, Deleted)   | `/settings/advanced`                         |

### Observability (admins and domain owners)

Inside Observability the sidebar gives way to its own menu, with Back to app on top: Agents (Overview), Answers (Quality, Feedback), System (Usage for admins, Alerts). `/observability` is Overview. Every page takes `range=7|30|90`. Admins also take `domain=` and `agent=`. An owner sees only their own domains.

Overview is one view over one state in the address: the numbers (Asked, Checked answers, Not found, saved questions), questions per day by how they were answered with a dashed line at each publish, and the topics, with the built-in views (All topics, Needs a look, Not found, Conflict, Outdated, Reported) and the workspace's saved views beside them. They all follow the same range, view and filters. The filters are chips in a bar, each a sentence in parts (a field or a dimension, how it matches, its values, and a cross): domain, answer, kind of agent (admins), metric, month asked about, In the Inbox, Reported, a topic's words, and any dimension, each kept, any of several, or left out, and a dimension also by any value at all. One Filter button, or F, opens a picker that asks for a dimension first and then its values: the fixed fields, the dimensions an admin pinned, the person's 3 recent ones (kept in their browser only), the 7 asked about most in the range and every dimension; typing finds a field or a dimension by name, and from 2 letters a value in any dimension, grouped by dimension. A dimension's values come from the service 50 at a time, the most asked about in the range first or A to Z, each with how many times agents asked about it over the topics that pass every other filter, never every value at once. The address keeps one param per field (`answer=missing,partial`, `q=` for a topic's words), one per dimension by keys (`d.store=alder_row,birch_quay`, `d.channel=!webshop` for is not, `d.campaign=*` for any value) and `chips=` when they are in an order of their own. Facets beside the topics hold the fixed fields, a facet for each dimension an admin pinned for the whole workspace (a setting, `observability.pinned_dimensions`, changed with a reason like any other; owners read it), and one By facet that switches between the other dimensions, starting on the most asked. Facets count every value without its own chip; their counts are the disclosed counts added up, and "Not shown" where the service keeps no count for the topics in view. A saved view keeps its chips in order, up to 20, a dimension's by its values' keys. The domain and the kind of agent narrow what is read, so the numbers and the chart are theirs; the other filters narrow the topics, and the numbers then add up what those topics may show ("83+"). The chart counts questions, so it follows the answer filter and says when it cannot follow the rest. A part of a bar adds its answer as a chip. A drag across the bars, or B and then Shift and the arrows, selects a run of days (weeks over 90 days): the address keeps it (`days=2026-10-12..2026-10-18`), the filter bar reads it as a sentence ("Time is 12 to 18 Oct"), and the numbers add up the bars selected as they show, "83+" when a part is hidden; Escape, Clear all or another range clears it. The topics still count the whole range, and say so. A number is a way into its topics: Checked answers and Not found narrow them to that answer. Changed numbers count to their new value and the bars move to theirs ([motion](design/motion.md)).

| Screen                                  | Address                          |
| --------------------------------------- | -------------------------------- |
| Overview: the numbers, chart and topics | `/observability`                 |
| The answer panel, a replay of a topic   | `/observability?dock=topic.<id>` |
| Quality, the saved questions            | `/observability/quality`         |
| Feedback                                | `/observability/feedback`        |
| Usage (admins)                          | `/observability/usage`           |
| Alerts                                  | `/observability/alerts`          |

### Help, documentation and sign-in

| Screen                                           | Address                 |
| ------------------------------------------------ | ----------------------- |
| Help: answer lines, ten words, how agents use it | `/help`                 |
| The documentation, its own site                  | `/docs`, `/docs/<page>` |
| The plain-text index for agents                  | `/docs/llms.txt`        |
| Sign-in                                          | `/signin`               |
| An agent's consent page: allow or deny           | `/connect/approve`      |

The consent page is where the login server sends a person whose agent asked to connect (`?request=` names the sign-in): they sign in there if they have not, read which agent asks and what it may do, and allow or deny it. The mockup does not draw it; it keeps the earlier app's page in this design.

The Help menu in the sidebar's foot opens a small menu: the Help page, the keys, the documentation and What's new in new tabs, Contact support, Report a problem.

## 6. The six answer states

Every answer to a question that was looked up, for an agent and for a person, starts with one answer line. The words are fixed. Each shows with its icon and its tint, never as colour alone. Under every line but Checked there is one short sentence. The long form is for a tooltip, Help and the answer line's card.

| Label                   | The sentence under it                | What it means                                                                                                                   | What to do                                      |
| ----------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| **Checked**             | (none)                               | Context applies, and its owner published it with a source and a check date.                                                     | Nothing.                                        |
| **Partial**             | Only part of this is written down.   | Context covers part of the question, a match is held back, nobody checked it, or the dates were assumed. The answer says which. | Write the missing part, or tell the owner.      |
| **Nothing written yet** | Nothing published about this yet.    | Nobody has written anything down for this. It does not mean there is no explanation.                                            | Write context, or tell the owner.               |
| **Conflict**            | Two items say different things.      | Two items that apply say different things. Agents give both and say so.                                                         | An owner keeps one, narrows one, or keeps both. |
| **Outdated**            | Some of this may be old.             | An item's check date has passed, or a definition it relies on changed.                                                          | The owner checks it: Still true, or Edit.       |
| **Not looked up**       | Ask could not look this up just now. | Ask could not look this up just now. That does not mean nothing is written.                                                     | Ask again in a minute.                          |

In the code the states are `grounded`, `partial`, `missing`, `conflict`, `stale` and `failed`. One function, `answerStateOf`, picks the state from the same facts for an agent's `get_context`, Ask, Try it and the replay, so they always agree: a metric or a value asked that no item covers in full makes the answer Partial for all of them (decision on issue 196). Ask's line names what its answer cites, not all that applies: Conflict only when two items it cites disagree, Outdated only when an item it cites needs a recheck, and Not found stays Not found when it cites only items written nearby, such as orders in other markets for a market Footnote does not know. A draft answer says "Based on this draft" and is never called Checked. The labels, sentences and long forms live in one list that Ask, Try it, Help, the docs, the charts and the copy test all read.

Ask answers with its loop (FR-718 to FR-720, [Ask's loop](evaluations.md#asks-loop)): one model reads with Footnote's own read tools, as the person asking, with the whole chat in view, and answers or asks one short question back. Code writes the rest from what the reads returned: the answer line, the sources, the footer and what was read. The chat stays in the person's browser and goes with each question.

A word that names no one metric is asked about by code before the model reads, with the metrics it may mean as the choices. Code settles a few more answers' shape before the model writes, each by a small named rule (`src/domain/ask-route.ts`): after an answer that cited several items, "that one" is asked about, with their titles as the choices; a question about one person's work, a ranking of people or blame is declined; a request to write or change a definition is answered with where it comes from, its source tool, and its words there; and a ranking by a figure, or a comparison with other companies, is answered that Footnote keeps no figures and holds only what is written. A question about what a metric means is answered by its definition, in the source's own words, under a neutral **Definition** mark when nothing else is written. "Try again" and the like ask the last question again, as Ask again does.

Then Ask's answer catalogue (`src/domain/ask-catalogue.ts`): each well-defined kind of question is an entry that code answers, from its own reads, with every count, total and list as the reads give them. A short call of the assistant's model, the planner, proposes the kind of the question and what it names (a domain, the person's own domains, the metrics and values asked about); code keeps the proposal only when the question's own words ask it and every domain is the workspace's, and otherwise the loop answers as before. The entries so far: what is missing, unowned or written twice, overall, by domain or in one domain; how often agents asked about a subject, what their calls found nothing for, or one domain's share of it, and whether such a count shown only as a floor, or hidden, is more than a number; what needs a recheck, overall, in a domain, in the person's own or among the items the last answer listed, and whose check falls due in a period; how many published items are about a metric or a value and how many still apply, and which went into the context in a period; and who last checked what the last answer listed, or its one item. A few kinds have one right first sentence, whatever is written: whether something is safe, trustworthy or worth doing, what will happen, which side is right, the value of a figure of the business, and how the business compares with other companies. For those code writes the first sentence (Nothing written gives a verdict; nothing written says what will happen; Ask cannot settle a disagreement; Footnote keeps no figures, or nothing about other companies) and the model writes the rest, and asked to pick between two items the last answer showed disagreeing, Ask names each side itself. "Are you sure?" begins with Yes when the reads made again still give what the last answer rests on. What the model still writes is held to a contract before it is shown: each sentence is a claim tied to the items it cites, and one that gives a verdict, a side or a prediction after a first sentence that says Ask gives none, advises in Ask's own voice, or quotes or numbers an item it does not cite is left out, with the footer's line that says a sentence is not shown. The service logs what the catalogue did with each question by the kind proposed and the entry that answered or why the loop did, never by the words, so the next entries are built for what people ask.

Ask answers the question asked, or says it did not (FR-720). It never replaces a question with a nearby read, does not advise in its own voice, and declines a question about one person's work in one sentence, with questions to press. An overview of the records or of the Inbox has no answer line: it is not an answer about context.

## 7. The kinds

A context item has one of five kinds. A kind shows as an icon only (neutral colour, a label in its tooltip and in Details).

| Kind        | Icon      | Stored as | What it is                                                        |
| ----------- | --------- | --------- | ----------------------------------------------------------------- |
| **Event**   | Lightning | `event`   | Something that happened on a date, like a stop or a new rule.     |
| **Warning** | Triangle  | `issue`   | A limit or problem agents should know, like late or missing data. |
| **Rule**    | Ruler     | `note`    | A fixed way to read the numbers, like a house rule.               |
| **Guide**   | Route     | `guide`   | What to check before you explain a change.                        |
| **Driver**  | Trend     | `driver`  | What moves a metric, as its owner says.                           |

The stored values are the earlier names. Screens, help and agents use the labels.

A driver (FR-150) says which metric moves another and which way, as its owner's claim: "Higher Sessions, higher Orders". Its title is that sentence, never typed. It starts as Always and always has a check date. It needs no source: it is its owner's claim, and its summary says why they believe it. It is written on a metric's page under What moves it, or through an item file or the API: the editor, Change kind and Context's Kind filter offer the other four. On the page it is a compact form, all that is typed of a driver: the metric that moves, which way, why, and whether it is part of how the metric is calculated. An owner of the metric's domain publishes it at once and anyone else sends it to them; either may keep it as a draft. Its panel shows those, a place or dates only when it was narrowed, and whose claim it is, and Edit turns the panel into the same form. Context does not list drivers and has no view of its own for them: the tree of what moves a metric is on its page, and a driver shows on both its metrics' pages. In the editor a driver's Applies to offers dimensions and values only, because its two metrics are in what it moves. Agents and Ask read drivers when a question asks why. `get_context` says in one line how many drivers the owners wrote for the asked metrics, and gives them only when the agent passes `related_metrics: true`: what moves the asked metrics and what they move, in a part apart from the context, said as each owner's claim and never setting the answer state. Ask's reads tell them the same way, drawn under the answer. In a paired test on questions that ask why, with the same agent and the same cases, answers that passed the checks rose from 2% without drivers to 40% with this read, a gain of 38 points that lies outside the test's margin of 23 points.

## 8. Statuses and freshness

A context item has one of four statuses, each a circle icon with a word on hover:

| Status              | Icon          | Meaning                                                                                                                                                          |
| ------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Draft**           | Dashed circle | Started and never published. Only its writer sees it, and no answer uses it. Only the agent its writer writes with may read it back. Only drafts can be deleted. |
| **Live**            | Check         | Published. Agents get it.                                                                                                                                        |
| **Needs a recheck** | Alert         | Published, and its check date has passed. Agents get it and are told it may be old.                                                                              |
| **Archived**        | Minus         | Retired. Agents no longer get it. Its history stays.                                                                                                             |

**Freshness** is one dot in the Checked column: filled up to 30 days since the last check, half full after that, and a hollow ring while the item needs a recheck (its check date passed or its source changed, checked or never). Age alone never makes an item due. A suggestion shows its state in words (waiting, published, returned, withdrawn).

## 9. Privacy

One rule everywhere: **from agents, Footnote keeps only what a question was about and how often (scopes and counts). It never keeps the words, and it never keeps who asked.**

1. **Scopes and counts only.** A question an agent asked becomes a topic: its domain, its metric, the value of each dimension it names, whatever the dimension is (a country, a channel, a segment or any other the source defines), and the month its dates start in. Nothing else about it is stored.
2. **Fewer than 5.** A count under 5 reads "Fewer than 5". No total is shown when a hidden part could be worked out by subtraction (it reads "13+"). This holds when several sums are put together too: where two or more totals shown side by side would let a reader work out a hidden count, the smallest shown count that stops it is hidden as well.
3. **Words are kept only when a person sends them on purpose, and then with their name.** That means a suggestion, a named report, a saved question and a comment.
4. **Ask chats are the person's own.** They stay in the person's browser and are seen only by them. Ask says so, and its empty state says what is kept.
5. **Agents never read comments, reports or saved questions.** An agent's answer is built from published context only.
6. **Report a problem** opens a mail with the page's address when `FOOTNOTE_SUPPORT_EMAIL` is set; unset, it opens a GitHub issue with the page's path only. A person's name goes with neither, and never an agent's words.
7. **No tracking.** Footnote sends nothing to anyone about how it is used. To learn which questions about the records people use, Ask counts which of its seven was asked each week, by its fixed name only: never the words, never who asked.
8. **No promise of anonymity.** Copy says what is kept, not that nobody can see.

## 10. What agents get

Seven tools. Each is described in one list in the code (`AGENT_TOOLS`), which Settings, Help and the docs read.

| Tool           | What it does                                                                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `get_context`  | The context that applies to a question about a metric, with the answer line and one sentence to relay.                                                                                           |
| `find_context` | Find context items and definitions by words, or, without words, list them by kind or domain, a page at a time: an item's title and summary, never its text.                                      |
| `read_context` | One context item in full: text, source, check date, the don't conclude line, and what it links to and from. Or one definition in full, even with no context item about it.                       |
| `report`       | Tell the owner something is missing, wrong or unclear, after the person says yes.                                                                                                                |
| `write_draft`  | Write a draft of the person's own, or change some of its fields. It is never sent. A field the person changed since the agent last read the draft keeps their words.                             |
| `read_draft`   | Read a draft of the person's own as it is now: each field, who changed it last and when, and the draft's revision. Only the person's own agent reads it.                                         |
| `send_draft`   | Send a draft of the person's own to the owner, after the person says yes: exactly the revision they saw. It waits in the owner's Inbox, unless the owner lets that agent publish without review. |

An agent offered `write_draft` also gets one prompt, `write_context`, which starts a draft about a topic with the person. The app's Write with Claude button sends the same words to Claude's app, or copies them for another agent of the person's.

The default reply holds the answer state, one sentence to relay (`say`), what was asked, the first sentence of each asked metric's definition (`defined`), the items that apply, a reply id and the edition. Where two items disagree, the reply says so. A mention in an item is only its words in `get_context`. Following it is a read: `read_context` gives an item's links one step out and in with every read, and never changes what an answer includes. Only `get_context` says to call it first, and only for a question about a metric; in Claude Code it loads when a session starts.

## 11. Roles

There are two roles.

| Role       | Can                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------- |
| **Admin**  | Everything: people, roles, domains, agents, integrations, limits, Usage, alert rules. Publishes in every domain. |
| **Member** | Signs in, writes context, sends suggestions, asks, comments. Becomes an owner when a domain assigns them.        |

**Owner is not a role.** Ownership belongs to the domain, and a domain can have several owners. An owner (who is not an admin) publishes, checks and archives context in their own domain, adds owners to it, saves questions for it, mutes alerts for it, and sees Domains, People and the Observability pages for it. Every control a person cannot use stays visible, with the reason.

Removing a person from the workspace waits until no domain has them as its only owner. Anyone signed in can comment. People edit and delete their own comments.

Every item uses the same three checks, whatever its risk.

## 12. Integrations

Integrations connect Footnote to where metrics are defined and where documents live. Connect one in five steps: Pick, Connect, Choose, Map, Schedule.

| Integration     | For         | Notes                                                                                 |
| --------------- | ----------- | ------------------------------------------------------------------------------------- |
| Cube            | Definitions | Metrics and dimensions are a read-only copy.                                          |
| Cube Cloud      | Definitions | Read-only, from a deployment's metadata. It sees no calculations.                     |
| Databricks      | Definitions | Read-only, from the metric views of a Unity Catalog catalog, with their calculations. |
| Google Drive    | Context     | Through a service account an admin shares folders with. Documents become suggestions. |
| Markdown in Git | Context     | Documents become suggestions.                                                         |
| Snowflake       | Definitions | Read-only, from the semantic views of a schema, with their calculations.              |
| dbt             | Definitions | Metrics and dimensions are a read-only copy, read from its semantic manifest.         |

**A sync never publishes.** Definitions are a read-only copy that flags the context relying on them. Documents become suggestions in the owners' Inbox, one per document, grouped under the read that made them.

## 13. The first day

A new workspace reaches its first answer from what the team wrote in about ten actions, ask first: the setup runs the loop once, in the order it happens. A question and a context item name what is live in Definitions, so the names come first:

1. Connect where metrics are defined, and publish the names its read made, on one card. Names with no domain go under one, filled in and made with them, owned by whoever publishes.
2. Ask about a number you know. Nothing is written yet, so the answer is Not found, and says whose it is to write.
3. Write what you know, and ask the same question again (it is typed in for you). See Checked, with the item and its owner.
4. Connect your own agent with the prompt, and ask it the same question.
5. Later: say what the business is about (About our business), and invite the people who own other domains, with their role and domains.

Ask answers from what the workspace has written. An item with no Applies to is read from its own words.

## 14. The acceptance reference

**The web app leads, and the Footnote v1 mockup is a reference.** The mockup was the acceptance specification while the web app was built from it: a complete clickable build of this page, with mock data from the Larchwood Outdoor demo world and no backend. The app now differs from it on purpose in places, such as Overview holding the topics and Conflicts being a filter of the Context list.

|                   |                                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| Mockup            | In git history, under the tag `mockup-archive`                                                              |
| Acceptance checks | The web app's own job specs in `tests/e2e` (Playwright), on the mock build and on the service, listed below |
| The mockup's role | A reference for the design. It is not changed to follow the app                                             |

If the app and the mockup differ, the app and these documents are right.

The job specs, one line each:

| Job | What it proves                                                                                                                                                                                                                                            |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| J1  | An owner reviews a suggestion and publishes it in three steps.                                                                                                                                                                                            |
| J2  | A member who owns no domain suggests a change and sees it waiting.                                                                                                                                                                                        |
| J3  | Someone asks, gets an answer that says how sure it is, and reports a wrong part. Answers arrive and can be stopped.                                                                                                                                       |
| J4  | A Nothing written yet card comes with a draft, reviewed and published like any suggestion.                                                                                                                                                                |
| J5  | An owner answers a report and the card is done.                                                                                                                                                                                                           |
| J6  | A read from a connected document arrives as a suggestion and is published.                                                                                                                                                                                |
| J7  | A new workspace reaches its first answer in about ten actions.                                                                                                                                                                                            |
| J8  | Loading, a failed load, offline, and a Publish that fails and works on Retry.                                                                                                                                                                             |
| J9  | Domains are documents; an empty one can be deleted, one with context cannot.                                                                                                                                                                              |
| J10 | People: invites with roles and domains; the last owner cannot leave; owners add owners to their own domain.                                                                                                                                               |
| J11 | Removed on 24 Nov 2026, with figures in Ask.                                                                                                                                                                                                              |
| J12 | Connect an agent: prompt, live line, hint after 2 minutes, stop at 10, Keep waiting.                                                                                                                                                                      |
| J13 | The review's keys never act while you type; Esc order; the key hint shows only where the key acts.                                                                                                                                                        |
| J14 | Deciding with no connection: Publish waits and says why; a failed try changes nothing; a returned note is kept.                                                                                                                                           |
| J15 | "Publish the ones you've read": opening is not reading; Undo puts all of them back.                                                                                                                                                                       |
| J16 | What needs care is said before anyone publishes; archiving always asks first.                                                                                                                                                                             |
| J17 | The review on a phone: the bar says the state and place; targets are 44 px; the comparison stacks, nothing cut or sideways.                                                                                                                               |
| J18 | After a decision: a key skips the wait, the pointer holds it, reduced motion waits for Next.                                                                                                                                                              |
| J19 | The Source review as the comparison: the bar, the Fields table with its switch, the text in two columns, only the changed words marked, a new look, a move and a link marked as what they are; S for the lines; N and P; Preview; the gate in both views. |
| J20 | Synonyms as tags: a word with another meaning says who has it and is never saved.                                                                                                                                                                         |
| J21 | Following links: Related and relations, what agents follow with `read_context`.                                                                                                                                                                           |
| J22 | Help: one menu, the keys, the Help page, the documentation, the answer line's card, Report a problem.                                                                                                                                                     |
| J23 | Focus moves after J, K and a decision; the last decision says everything is handled, with Undo.                                                                                                                                                           |
| J24 | Picking several rows works the same in every list (Shift range, Cmd toggle, X, Cmd A, Esc).                                                                                                                                                               |
| J25 | Bulk actions from one bar: Archive with Undo, Delete for drafts only, skips with reasons, Retry.                                                                                                                                                          |
| J26 | Emoji where people talk (`:` opens the list), the five reactions; none in context text.                                                                                                                                                                   |
| J27 | Observability: its menu, range and domain, Overview with its topics, Quality, Feedback, Usage, Alerts.                                                                                                                                                    |
| J28 | Ask ideas: Show me where it says that, Asked this week.                                                                                                                                                                                                   |
| J29 | Motion and loading: decisions do not wait, loading waits 150 ms and takes the page's shape, nothing moves unasked. Also run with reduced motion.                                                                                                          |
| J30 | Topics: an exact scope with its month; a month under 5 is never given away; a gap counts across a month edge; partly read calls are one line, never a topic.                                                                                              |
| J33 | Threads on the source: C or + comments on a line or a field; reply, react, resolve, reopen; the rail counts them live.                                                                                                                                    |
| J36 | Conflicts: the Context list filtered to them; compare two items that disagree side by side; settle with a reason and Undo; rights across domains; every place it appears.                                                                                 |
| J38 | Publish without review: an admin allows it, an owner lets one agent publish low-risk new Rules, turns it off; on the service an agent's Rule publishes and the owner undoes it.                                                                           |

The first plan for the web app named J1 to J29. J30 (topics) was added after that, so the full set is J1 to J33, and J36.

## 15. The glossary

One name for each thing, in every screen, help page, agent reply and demo text. The full rules are in [Copy](design/copy.md). The code keeps its own words (item, area, retire, edition, scope); [`src/domain/words.ts`](../src/domain/words.ts) maps one to the other.

| On screen               | Means                                                                                                                                                                                                                  | Code and specification       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| **Context**             | The area of the app and the whole body of what agents read.                                                                                                                                                            | the library                  |
| **Context item**        | One entry: an event, a warning, a rule, a guide or a driver, with a check date; all but a driver have a source.                                                                                                        | item, fact                   |
| **Definition**          | A metric, a dimension or a term, and what it means here. Metrics and dimensions are read-only copies from the definitions source.                                                                                      | catalogue entry              |
| **Term**                | A word with its own meaning, written here (Peak season).                                                                                                                                                               | person-written definition    |
| **Synonym**             | A word that means the same as a metric or a dimension (GMV for Gross sales), shown under Also called. Agents read it as that definition. One word has one meaning in the workspace.                                    | alias                        |
| **Domain**              | An area of the business, such as Sales. Every context item belongs to one. A domain is a document with owners and house rules.                                                                                         | area                         |
| **Owner**               | A person who publishes and checks a domain's context. Ownership belongs to the domain, not to a role.                                                                                                                  | steward                      |
| **Admin**, **Member**   | The two roles (section 11).                                                                                                                                                                                            | administrator                |
| **Suggestion**          | A change sent to an owner, from the editor or by an agent. It waits for review until the owner publishes it, sends it back or closes it.                                                                               | proposal                     |
| **Waiting for review**  | A suggestion that was sent and waits for an owner's decision (chip Waiting). Agents don't get it yet.                                                                                                                  | submitted, in review         |
| **Publish**             | An owner makes context available to agents.                                                                                                                                                                            | accept                       |
| **Archive**             | Take a published item out of what agents get, keeping its history.                                                                                                                                                     | retire                       |
| **Inbox**               | What needs the person, ordered by need.                                                                                                                                                                                | notifications, queue         |
| **Card**                | One row in the Inbox: Nothing written yet, Reported, Saved questions, Alert, Mentioned you, Needs a recheck, a Suggestion, or Your drafts.                                                                             | inbox item                   |
| **Nothing written yet** | A question agents asked several times and found nothing written for. Its card brings a draft.                                                                                                                          | gap                          |
| **Reported**            | Someone said a context item is wrong or unclear.                                                                                                                                                                       | flag                         |
| **Needs a recheck**     | A context item whose check date has passed.                                                                                                                                                                            | review due                   |
| **Saved question**      | A question an owner or admin keeps, and Footnote checks again after every change. Result: Same, Changed or Needs a look.                                                                                               | saved view, test question    |
| **Try it**              | What agents get for a question, on a draft or on live context, without asking an AI.                                                                                                                                   |                              |
| **Writing checks**      | Rules that read a draft in the editor and say what agents may read differently from what was meant, under Before agents read it. They advise, never stop a publish, and can't say an item is true.                     | writing checks               |
| **Ask**                 | The page where a person asks and sees the same answer line an agent gets.                                                                                                                                              | assistant                    |
| **Writing help**        | Help with writing one draft, in a panel beside the editor, on a computer or tablet. It changes the fields of the person's draft, and they check each one. It cannot send or publish. An admin turns it on.             | writing_help                 |
| **Draft from text**     | Fills in the fields of an empty draft from a message, a link or what the person says, by rule and with no AI model. They check each field. The editor's panel where no model is connected; otherwise in its More menu. | drafts.fromText              |
| **Records**             | What the workspace keeps about its context: when items were created, changed, checked or archived, and who owns each domain. Ask counts from them.                                                                     | library index                |
| **Topic**               | The exact scope agents asked about: domain, metric, values and the month. Grouped for reading only.                                                                                                                    | topic                        |
| **Edition**             | A sealed snapshot of what agents get. Shown only in Settings, Advanced, and in the agent reply. Never in success copy.                                                                                                 | edition                      |
| **Don't conclude**      | A line on an item that stops an agent from reading a cause into it.                                                                                                                                                    | caveat, what not to conclude |
| **Integration**         | A connected tool: where definitions live, or where documents live.                                                                                                                                                     | source, connector            |
| **Agent**               | Software outside Footnote that reads context over MCP. Never a person.                                                                                                                                                 | AI app, client               |
| **What agents get**     | The text an agent receives for an item or a question.                                                                                                                                                                  | served, delivered            |

Words that no screen uses: fact (for an item), gap, flag, approver, auditor, steward, caveat, AI app, Users (write People), anonymous, "Based on checked context" and the other old answer labels (kept only as the long form).

## 16. Not in v1

- Email or chat notifications and digests. The Inbox is the only announcement.
- Several workspaces in one install, and translations into other languages.
- A public status page.
- Four Ask ideas that the mockup does not draw: What it doesn't say, Rule these out first, Keep watching this answer, and a Coverage map.
