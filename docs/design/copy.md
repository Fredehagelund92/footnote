# Copy: wording and vocabulary

Part of the [design contract](design-contract.md). It says how every word people read is written: screens, toasts, errors, help pages, the documentation, the agent's one-line reply, demo text and release notes. Its copy rules are checks, not habits.

It replaces the earlier voice guide for the web app and for the service's own sentences. [`src/domain/words.ts`](../../src/domain/words.ts) holds the names of this page in code (glossary v2).

## The voice

Five rules sit on top of the rules below. They say how Footnote sounds. The 16 rules in section 2 say how a sentence is built, and these five decide the cases those leave open.

1. **Say it as you would to a colleague at the next desk.** Use the everyday word. If a product word is needed, explain it once, in the same line, with an example from the business. The exact technical term comes second and smaller.
2. **One word for one thing, and one thing for one word.** Take the word from the glossary. Never a second word for variety. Never the same word for a second thing.
3. **Say what happens.** A button names the result. An error says three things: what went wrong, what is safe, what to do next.
4. **One idea, one whole sentence.** Under 20 words, active, with a subject. Written whole, never glued from parts in code.
5. **Calm and kind, and always true.** A normal state is not a failure. No blame, no red for something that passes in a minute. Never promise what the app does not do.

Ten examples from the app, before and after:

| #   | Rule | Before                                                                                                                                                  | After                                                                                              |
| --- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | 1    | "Any agent that speaks MCP"                                                                                                                             | "Any other agent that can connect by address (MCP)"                                                |
| 2   | 1    | "Claim check ... Same? Check"                                                                                                                           | "Compared with the source ... Not sure. Compare them."                                             |
| 3   | 2    | "Scope" (column), "Applies to" (editor)                                                                                                                 | "Applies to" in both                                                                               |
| 4   | 2    | "Retry" (4 places), "Try again" (20 places)                                                                                                             | "Try again"                                                                                        |
| 5   | 3    | "Return"                                                                                                                                                | "Send back with a note"                                                                            |
| 6   | 3    | "Couldn't publish the names"                                                                                                                            | "Couldn't publish them. Nothing changed. Try again."                                               |
| 7   | 4    | "Could not not a conflict."                                                                                                                             | "Couldn't remove the Conflict mark. Nothing changed. Try again."                                   |
| 8   | 4    | "hidden: under 5, or it would give one under 5 away"                                                                                                    | "Hidden, to protect small counts."                                                                 |
| 9   | 5    | "The look-up failed"                                                                                                                                    | "Ask could not look this up just now. Ask again in a minute."                                      |
| 10  | 5    | "Nobody has written down anything about Orders in Spain in October 2026. That doesn't mean there's no explanation, only that none is written down yet." | "Nothing is written about Orders in Spain in October 2026 yet. There may still be an explanation." |

Three smaller rules follow from them:

- **Ask calls itself Ask.** Never "I", "the model", "the check", "the look-up" or the product's name. An agent says "I", because a person is talking with it. The service says "we" only for an outage it caused.
- **Writing help says "I" in its replies, and only there.** A person talks with it about their draft, so its reply reads "I wrote the title". The strip and the marks in the draft, which the app writes, say "Writing help changed Title", and an error is the app's: "Couldn't ask writing help." It never says a draft is ready, checked or sent: the page says that.
- **"Not" in full, and one negative at most.** "That doesn't mean there's no explanation, only that none is written down" has three.
- **A date has its year, and is written in British English,** whatever the browser's language.

### Words that must stay for the engineer

An engineer needs the exact term to search a log, match a setting or follow a guide. A sales person must not have to read it. Show **the plain line first, the exact term second and smaller**, in one of three shapes:

1. **Two lines.** The plain line is the label and the exact term sits under it, or beside it, in small mono: "Get context for a question" with `get_context`.
2. **Brackets on first use.** "As a spreadsheet (CSV)", "choose OAuth (sign in through the browser)".
3. **A fold.** "Developer details" in Ask, "For engineers" in Advanced.

A word that is only for engineers does not stay on a screen for everyone: dev server, thread, queue, ledger, facet, backing off, allow list, "the service", "Enter URL". Model ids, milliseconds and similar terms may stay on an admin page, with the unit spelled out once.

## Who we write for

People in finance, marketing, operations and management. Many read English as a second language. They know their business and their numbers. They should never need to know data or AI words.

## 1. Neutral wording

Footnote is open source and any company can run it. The words do not belong to one company.

1. **The product name lives in one constant.** `PRODUCT` in the web app (`lib/brand.ts`); `productName` in the service. A sentence never contains it. Copy says "it", "agents", "your workspace" or "the checked context". Wrong: "Footnote checks it before agents read it." Right: "It is checked before agents read it."
2. **Where the name does appear:** the logo's label, sign-in and the page title. Technical names that follow it (the address, the MCP server's name, the command line, the Drive service account) are built from the constant.
3. **Inside a command or an address the name may appear.** A sentence around it may not.
4. **A connected tool is named only on its own integration.** Cube is named on the Cube integration page, not in generic copy. Generic copy says "where metrics are defined" or "your definitions source". Agents (Claude Code, Cursor and others) are named in the connect steps, as data, and never inside the review's own sentences.
5. **No company names, no internal repository names and no employer words** in any text. The only demo world is Larchwood Outdoor.
6. **"Back to app"**, not "Back to" plus a workspace name, leads out of Settings and Observability.
7. **The workspace's name** is a setting an admin sets in General. It appears where a shared answer says where it came from.

## 2. Plain English

1. **Short words.** Say "use", not "utilise". Say "start", not "initiate".
2. **A label is one or two words.** Checked, Not found, Publish, Archive.
3. **A state line is a sentence of eight words or fewer.** "Only part of this is written down."
4. **A hint is fourteen words or fewer.** The four kind hints are examples.
5. **No contractions in labels, state lines or hints.** In a longer message a plain contraction (don't, can't, isn't, couldn't) is fine. Write "not" in full where it carries the weight: "This cannot be undone."
6. **No idioms.** No "on the same page", "ballpark", "in the loop", "heads up", "reach out".
7. **Answer first.** The first words say what happened or what to do. The reason comes after, or goes to Help.
8. **One idea per sentence.** About fifteen words, never over twenty-five. Keep the small words (the, a, that) that make a sentence easy to read.
9. **Say it positively.** Say what is true and what to do. One negative sentence at most, and only where it carries weight.
10. **One name per thing.** Take it from the glossary (below and in [the product page](../product.md)). Never a synonym for variety.
11. **Human values.** "23 Oct 2026", "12 to 19 May 2026", "3 context items", a person's name, a domain's name. No ISO dates, ids, edition labels, field keys or zero counts on a contributor's screen. Dates and numbers are written in British English (`en-GB`) whatever language the browser is set to, because Footnote is English only: a Danish browser reads "6 Oct", never "6. okt.". They go through `Intl`, by way of `src/web/lib/dates.ts` for a date. A calendar starts its week on Monday, opens on this month, and says a day to a screen reader as the eye reads it ("Friday, 23 October 2026").
12. **Calm and honest, never cute.** No jokes, no exclamation marks, no "Oops", no praise. No "Sorry" except for an outage we caused.
13. **Say what is kept.** Never promise anonymity. Say what is stored: scopes and counts, or a name with the words a person sent.
14. **People decide, software proposes.** "An agent suggested this. The owner of Sales publishes it."
15. **No em dash anywhere.** Use a plain dash, a full stop or a comma.
16. **Screen readers.** Every icon-only control has a name. A state change is said in words ("3 selected", "Added synonym GMV").

Do and do not:

| Do                                                                        | Do not                                                            |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| "Published. Agents now say ..."                                           | "The suggestion was successfully accepted into the live edition." |
| "Nothing published about this yet."                                       | "no_match: no governed item applies to that exact scope."         |
| "Couldn't publish. <the server's reason> Nothing changed." with Try again | "An error occurred."                                              |
| "Your suggestion is waiting for Jon Abara."                               | "Your proposal was submitted to the domain for review."           |
| "2 skipped: owned by Sales"                                               | "2 items could not be processed due to insufficient permissions." |
| "Fewer than 5"                                                            | "0" or a number that gives a hidden part away                     |
| "Looked up 2 context items, followed 1 link"                              | "Executed graph traversal over 2 nodes."                          |

A read that failed is said where it is shown, never as a page that says the item does not exist: "This page didn't load" with Try again and the request id, "Couldn't load the comments." under an item that did load, and a dash for the sidebar's Inbox count. Only the session and the workspace stop the app: a session check that fails says "Your workspace didn't open" with Try again, and one that is slow says "Still connecting to Footnote…" after 6 seconds.

## 3. The vocabularies

Each list below is one source in the code (a map or a constant), drawn by every place that shows it. A new word goes into the list first, in a reviewed pull request.

### Answer lines

The six states of an answer. One or two words, an icon and a tint, one short sentence under every line but Checked. In the Ask chat the badge stands alone and its sentence opens in its card.

| State key | Label             | Sentence                             | Long form (tooltip, Help) |
| --------- | ----------------- | ------------------------------------ | ------------------------- |
| grounded  | **Checked**       | (none)                               | Based on checked context  |
| partial   | **Partial**       | Only part of this is written down.   | Covers part of it         |
| missing   | **Not found**     | Nothing published about this yet.    | Nothing written down      |
| conflict  | **Conflict**      | Two items say different things.      | Context disagrees         |
| stale     | **Outdated**      | Some of this may be old.             | May be out of date        |
| failed    | **Not looked up** | Ask could not look this up just now. | Could not look up         |

A draft answer says "Based on this draft". The long forms are the only place the older labels may still appear.

A question that was not looked up (it names no metric and no value) has no state, so none of the six: Ask's line says **Nothing was looked up**, then the reason. Never Not found, which says nothing is written down.

A question about what a metric is or means, answered by its definition and nothing written about it, shows its state as a neutral mark in Ask: **Definition**, in the neutral tint with the Definitions icon. It is not one of the six: for context the answer is Not found, and agents get Not found. Its card says "Definition: Cube's own words.", then "Cube defines it this way, and agents get the same words. Nothing else is written about it here yet, so for context the answer is Not found.", then "If people need more than the definition, such as what to rule out or when it changed, write context.", and links to the definition. The tool's name there is data, read from the definition. Under the definition, its source is named as "From Cube, Discount cost", and one quiet line says "Nothing else is written about Discount cost yet."

An answer from the records (what was created, what is due, who owns a domain) has no state either. Its chip says **Records**, in the neutral tint with a table icon, and the line under it says "From the app's own list of what was written and changed. Not from your sales data." The answer is one sentence from a template ("Nothing was created in the last 24 hours."), and it ends "This answer is only for you. Agents do not get it." A question about one person's work gets "Ask does not answer questions about one person's work."

An analysis of the records is a records answer: the Records chip, the same line under it, and one sentence from a template. Its rows come in up to four sections, each headed by what it counts with its denominator: "No context written: 13 of 22 metrics". A ranking says its rule in words: "Look first at Orders in Spain: agents found nothing there most often." Its last lines say what the read cannot see and that agents did not read it: "Not seen: a definition your source does not hold, or a word people use that Footnote cannot read." A count never stands alone, and never a quality word such as "good" or "healthy" without the count behind it.

Every answer ends in the same footer, written by code, each line only when it has something to say: what a count is out of ("Out of 21 live context items.") and what the read could not see ("Drafts and suggestions are left out until they are published."), whatever the answer's state. What needs a recheck is never said again there: its row says it, with its day.

Beside the state of an answer that cites notes sits a receipt, built from those notes: "From 1 note, checked by Sofia Brandt on 12 Sept 2026." for one, "From 3 notes. Oldest check 20 Aug 2025, by Tomas Eriksen." for several, and under Outdated "1 of 3 notes. Needs a recheck since 2 Oct 2026." in place of the state's sentence. A note that needs a recheck has one name, "Needs a recheck", with its day ("since 2 Oct 2026") or its reason when it is no date; its actions are Still true and Edit, in every row and under the answer, and a reader who may not check it is told who can. Never write "check date" on screen. A citation mark is a small raised number, amber-edged when its note needs a recheck; its card has the kind and domain, the note's words, then Owners, Checked and Next check (amber "was due 2 Oct" once past). A tap on a phone shows the card first, with a full-width Open it. What agents asked says its days too: "This week here is 16 to 22 Oct 2026, as Observability counts it."

A count of what agents asked says what the reader's own Observability says: a floor as a floor ("13+"), a topic the question names that shows no count as "Fewer than 5", and a hidden count as "Hidden", never 0. When a model and the date reader read a question's dates apart, the answer says so: "The dates could also mean 1 to 30 Nov 2025."

When Ask cannot answer the question asked, it says so in a fixed sentence (FR-720). A limit sentence comes first, and what is written follows it. A cannot sentence stands alone: nothing was looked up, so it has no state.

| Exit             | Sentence                                                                                                                                                                                |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `limit:advice`   | What to do is not written down. Here is what is.                                                                                                                                        |
| `limit:forecast` | What happens next is not written down. Here is what is.                                                                                                                                 |
| `limit:outside`  | Ask knows only what is written here, not what others do. Here is what is.                                                                                                               |
| `limit:numbers`  | Footnote keeps no numbers, so Ask cannot work this out. Here is what is written.                                                                                                        |
| `limit:partly`   | Ask could read only part of this question. Here is what is written about what it names.                                                                                                 |
| `limit:general`  | Nothing is written about Poland in particular. Here is what is written in general.                                                                                                      |
| `cannot:numbers` | Ask does not hold the figures, only what is written about them. For the figure, ask your AI agent, such as Claude. It gets the figure from your data tool and reads this context first. |
| `cannot:source`  | Definitions live in your source tool, so Ask cannot change one.                                                                                                                         |
| `cannot:write`   | Ask does not write context. You can start it here.                                                                                                                                      |
| `cannot:person`  | Ask does not answer questions about one person's work.                                                                                                                                  |
| `cannot:not_yet` | Ask cannot answer this kind of question yet. It can tell you what is written about a metric, what changed lately, and who owns a domain.                                                |
| Plan not used    | Ask could not read this question just now, so nothing was looked up.                                                                                                                    |

A period a records read keeps no history for is said, never dropped: "This is how it stands today, not in 2025: the records keep no count by date." What the records keep about what an answer found stands in fixed sentences under its words: "Jon Abara and Sofia Brandt own Sales.", "Returns changed definition on 28 April 2026: check date 2 Oct 2026, needs a recheck, last checked 20 Oct 2026."

When nothing was read under a limit, the sentence ends at its first part ("What happens next is not written down."): there is nothing to go on to. `limit:partly` is said by code, when no model read a question that is not plainly a read; `limit:general` when a name has nothing of its own and what was read applies to everything. A plan never chooses either.

A due row says why it is due: **Check date 18 Sep 2026**, **Definition changed** or **Source missing**, and never a date the item has not reached.

Ask does not advise: no "should", "recommend" or "I suggest" in its own voice. A cited item may say so, and Ask may quote it.

### Kinds

Event (lightning), Warning (triangle), Rule (ruler), Guide (route). Stored as `event`, `issue`, `note`, `guide`. Hints, each fourteen words or fewer:

- Event: Something that happened on a date, like a stop or a new rule.
- Warning: A limit or problem agents should know, like late or missing data.
- Rule: A fixed way to read the numbers, like a house rule.
- Guide: What to check before you explain a change.

### Item statuses and freshness

Draft, Waiting, Live, Needs a recheck, Archived. Freshness is a dot. The tooltip gives the exact value.

**Waiting** is the chip of a suggestion that was sent and waits for an owner (**Waiting for review** in full, as in the Status filter). Its row and page say who sent it, how long ago and who decides: "Maria Lindqvist sent it 3 days ago. You or Sofia Brandt decide." Never "submitted", "in review" or "not published" for it. **Not published yet** is a draft's. A suggestion an owner chose not to publish is **Closed**, with the reason.

### Inbox cards and groups

| Card kind    | Group label             | Row evidence                                       |
| ------------ | ----------------------- | -------------------------------------------------- |
| `gap`        | **Nothing written yet** | How often a question found nothing                 |
| `flag`       | **Reported**            | What was reported                                  |
| `look`       | **Saved questions**     | How many need a look                               |
| mention      | **Mentioned you**       | Who, and where                                     |
| returned     | **Returned to you**     | Who returned it: "Returned by Jon Abara"           |
| closed       | **Closed**              | Who closed it: "Closed by Jon Abara", and why      |
| `check`      | **Needs a recheck**     | The check date that passed                         |
| `suggestion` | **Suggestion**          | Size and reach, "2 wording, 1 link - 12 questions" |

Under All: **Waiting on others** and **Done**. Never "Gap" or "Flag" as a card name.

The card is **Nothing written yet**. **Not found** stays the name of the answer line and of the alert rule, never of the card. The owner confirms a **Needs a recheck** item with **Still true**, or in the Context list with **Confirm again**; the answer line **Checked** and the result "Checked: still true" keep their words.

### Review

Change kinds: **Wording**, **Formatting**, **Link**, **Order**, **Added**, **Removed**, **Dates**. Decisions: **Publish**, **Edit**, **Send back with a note**, **Archive**, **Don't archive** (closes it with a reason), **Close the suggestion**, **Don't publish** (closes a new item or a change with a reason its sender reads). A returned suggestion's sender: **Edit and send again**. Group actions: **Publish the N you've read**, **Mark as read**. Outcomes stay on the page (a Publish in the review: the queue row says Publishing, then Published), with Undo. A failed try says "Couldn't publish." with the server's reason when it gave one, then "Nothing changed.", and Try again repeats the same action (in the editor a failed publish is said under the header, where the button is: the header says "Not published", and a strip says "Couldn't publish." with what failed and "Your text is kept here.", with Try again, and Save as draft on a phone; a refused publish in the review is a toast whose title is cut at about 40 characters at a whole word, with Open on its own line under the reason) (a returned note is sent as it reads now, not as it was); offline the button says "Publish is off until you're back". An Undo the service refuses (too late, or the card changed) says "Couldn't undo it." with the service's reason, and the screen stays as it was.

### History

An item's History rail says each row in one line that names the field: "Jon changed the text", "Sofia changed the title", "Jon changed the link", "Jon changed the dates", "Sofia checked it: still true", "Sofia published it". A second line only for what the first leaves out: "Sent by Claude Code for Lars Dahl.", "With Jon's permission to publish without review.", "Undone since.", a settled conflict's reason. **What agents get now** sits on the newest version that changed something, never on a check. A pressed row opens the item as agents read it then, in a window titled "Version N of M" (a check opens the version it confirmed). Its line on top: "Agents read this from 2 Nov 2026 until 13 Nov 2026." or "Agents read this now, since 13 Nov 2026.", then "Marked: what this version changed." while **Show changes** is on, or "The first version: everything here was new." Its actions: **Show changes**, **Restore as a draft**, **Undo this publish**; on a phone **Earlier** and **Later**, and **Back to the item**. The list beside it folds what made no version: "Checked 3 times, last 23 Nov", "Checked by Sofia, 24 Aug".

### The quick view's words

A suggestion's quick view (the Inbox pane and the dock) leads with the suggestion, in the words of `src/web/components/footnote/suggestion-lead.tsx`. Over the sender's reason: "Why, in Ines's words", a first name, never a pronoun. Over the item, what it is: **As agents will read it**, **As agents will read it, with the changes marked** for a change, **A draft, nobody has checked it** for a draft, **The item agents would stop getting** for an archive. What a change leaves alone, in one line: "Unchanged: applies to Units sold, Norway - when". Details to compare: "2 details to compare with the source", over **It says** and **The source says**, each read **Same**, **Check** or **Different**, never Checked. An overlap: "About the same thing as 2 published items", each named over **Published** and **Suggested**, and asked "How does it relate to “Norway orders count store credit”?": **It replaces it**, **They disagree: agents give both sides**, **They are about different things**. The rest of its topic: "1 more item applies to Orders in Norway". A withdrawal: "Lars took it back", then "The item stays published as it is. Closing this suggestion changes nothing for agents." Its button: **Close the suggestion**.

The folds: **What agents will say**, closed with what changes in counts ("Orders in Spain: 6 items instead of 5", "Units sold in Norway: the same 6 items, this one with new words"), its items marked **New**, **New words** or struck through as archived, and the answer line only when the decision makes it a warning; **All fields and the text**. Over the scope of a Nothing written yet card's draft: **Agents asked about**, then the scope, never their words. A count says how often, and is left out when there is none.

A Nothing written yet card with no draft says how often agents asked, never what: "Agents found nothing 27+ times since 2 Sept 2026." then "The last time was 8 Oct 2026." Under the minimum, as a floor: "Agents asked fewer than 5 times since 6 Oct 2026, and found nothing." Under them, one bar for each of the last 8 weeks since the first day, from Monday, with its count, and no strip when no week has a bar. Its key: "Each bar is a week, from Monday. A dashed bar is fewer than 5. A week with none has no bar." A screen reader hears every week in words: "week of 5 Oct 2026, fewer than 5".

### Saved question results

**Same**, **Changed**, **Needs a look**. "Couldn't check" is a failure of the run, not a result. Action: **Save question**. Line in a review: "N of N still answer the same".

### Other names

A definition's synonyms are listed under **Also called**: the tool's own names as locked tags, and the names people add. The action is **Add a name**, and one line says what they do: "Agents read each of these as Gross sales." With none: "No other names yet. Agents find it only as “Peak season”." A synonym's own page says **Other name for Net revenue**, and so does a term's editor (**Other name for**). Never "Another name" as a label, which reads as a rename.

A name that was not added stays in the box, marked, and one plain line under it says so, never a toast: "**“GMV” was not added.** It is already another name for Gross sales, added by Sofia Brandt." A save that did not go through says what is safe and offers **Try again**: "**“test” was not added.** The save did not go through, so nothing changed."

### Roles and people

**Admin** and **Member**. A page is **People**, never Users. Owning is shown as domain chips, not as a role. Actions: Invite people, Make a new link, Cancel the invite, Remove from the workspace.

### Reactions

**Agree**, **Looking**, **Done**, **Not sure**, **Thanks** (👍 👀 ✅ 🤔 🙏). No free emoji as a reaction.

### Agents and access

The live line: **Not connected yet**, or before a wait with agents connected already **2 agents are connected**; **Waiting for your agent to connect...**, **Still waiting**, **Connected: <agent>, <person>** (in the demo only, followed by **A pretend agent signed in.**), **Stopped waiting after 10 minutes**, **The connection was declined in the browser**. Actions: Copy, Keep waiting, Revoke.

### Integrations

States: Healthy, Failed, Needs a new key, Paused. Actions: Connect, Read again, Test connection.

### Alerts

Nine rules, each one sentence: Not found, A saved question needs a look, Conflict, More questions not found, Calls fail, Model spend, A connected tool could not be read, New views not chosen, A recheck is due. A rule raises an Inbox card. It never sends an email. Not found, A saved question needs a look and A recheck is due raise the Inbox's own cards; the other six raise an **Alert** card, in the Alerts group, with one action: **Open the topic**, **Open Overview**, **Open Usage**, **Open the integration** or, for new views, **Choose what to read**.

### Privacy words

"Fewer than 5" for a hidden count, and a dashed bar for a hidden week. "13+" for a total that would give a month or a week away. "Comments are not part of what agents get." "Emoji in context are read by agents too."

## 4. Banned words and what to write

Checked by the copy test and by lint (`footnote/plain-words`, the glossary in `words.ts`). The list starts at zero for the web app.

| Do not write                                                                                                                                     | Write                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| fact, for one entry                                                                                                                              | context item                                                                |
| the product's name inside a sentence                                                                                                             | it, agents, your workspace, the checked context                             |
| Cube (or any tool) in generic copy                                                                                                               | your definitions source; the name only on its integration                   |
| edition, in success copy                                                                                                                         | what agents get now (edition: Settings, Advanced, and the agent reply only) |
| anonymous, "nobody sees who"                                                                                                                     | say what is kept: scopes and counts                                         |
| Gap, Flag, as card names                                                                                                                         | Nothing written yet, Reported                                               |
| a draft called "checked context"                                                                                                                 | Based on this draft                                                         |
| Based on checked context, Covers part of it, Nothing written down, Context disagrees, May be out of date, Couldn't check, Not covered, as labels | Checked, Partial, Not found, Conflict, Outdated, Not checked                |
| Something happened, A problem with the data, Good to know, How to look into it, Caveat                                                           | Event, Warning, Rule, Guide, Don't conclude                                 |

| Users | People |
| administrator, auditor, approver, steward | Admin, Member, owner |
| AI app, client | agent |
| Try a question | Try it |
| Another name, as a label | Also called, Add a name, Other name for |
| proposal, accept, retire | suggestion, publish, archive |
| Back to <workspace name> | Back to app |
| "gap" for a person, "agent" for a person | the support team, someone on our team |
| an em dash | a plain dash, a comma or a full stop |

The code keeps its own words (item, area, retire, edition, scope, proposal). Only what people read changes. [`words.ts`](../../src/domain/words.ts) maps one to the other.

## 5. The checks

- **Copy test.** `tests/web/lib/copy.test.ts` reads every string a person can read (string literals, template text and JSX text, through the TypeScript syntax tree) and fails on a hand-written product name, a definitions tool named outside its integration, the banned words, any answer label that is not one of the six, any kind label that is not one of the four, a hint over fourteen words, a state sentence over eight, and a contraction in an answer label, its sentence or its long form. The same test checks the connect steps and the live line in every state: the name only inside commands and the address, never an em dash. The same rules are also lint rules on `src/web` (`footnote/plain-words` with glossary v2 and `brand/no-product-name`, `tests/lint/web-words.test.ts`) and as checks of the vocabularies in `words.ts` (`tests/server/domain/words.test.ts`). The checks of the connect steps read the app's own data, so they come with it.
- **Plain-words lint.** `footnote/plain-words` with the glossary reports old words. `brand/no-product-name` reports a hand-written name. A baseline ratchet (`copy-checks.baseline.json`) holds the old words outside the web app: the service's sentences, the contract's errors, the connectors' forms, the demo's fixtures and the command line's help. The web app has none.
- **Copy ratchets.** `npm run lint:words` also holds what people read outside the web app (`src/domain`, the contract, the connectors' forms, the demo's fixtures and the message of every service error) to glossary v2, reads the text the lint skips (a `switch` body, a toast's action, a one-word "Publishing…"), and runs six rules for the voice (`eslint.copy-rules.js`): `whole-sentences` (no label lower-cased into a sentence, no "a" before a value, no plural made with "s", no word cut in two), `sentence-length` (over 25 words fails, over 20 is a note), `one-word-one-thing` (Retry, sync, thread, "Needs checking", clash, "a read", lower-case gap and flag, and engineer words off their pages), `errors-say-three-things` (an error with a message, an error toast with a next step), `english-locale` (a date or number formatted in anything but `en-GB`) and `no-demo-in-shared-code`. Each counts against `copy-checks.baseline.json`: a rise fails, a fall is a note, and `npm run lint:words -- --update` lowers it. New text starts clean.
- **Reading report.** `npm run copy:report` gives, for the files a branch changes, the reading level (LIX), the sentences over 20 words and the glossary terms new to a file. CI writes it to the job summary of a pull request. It is a note and never a gate.
- **Review.** A reviewer reads the strings of a pull request aloud. If it needs a second reading, it is rewritten.

## 6. Demo text

Demo text uses the Larchwood Outdoor world only ([the demo world](demo-world.md)): invented people, events and `.example` addresses, real countries. Demo text has no causal words and no percent sign, and follows the banned-word list above. "Context item", "term" and "member" are allowed in demo text, because they are product words in v2.
