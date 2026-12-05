import { askEvalSuite } from './ask-eval-suite.ts'

/*
  Ask's evaluation harness on Ask's loop (docs/evaluations.md): one model on the read tools, run
  as the person asking, through the real service on the demo week. In every build the model's
  steps are those of the last real run (ask-eval-loop-steps.json), and the scripted reader takes
  any step the run did not record. What it breaks and misses there is listed below, by promise and
  by what a case must say: only ever shorter. The held-back cases are a count.

  Every step was recorded again on 21 November 2026 (Haiku 5.5, one try, USD 0.34), after Ask's
  loop learned to answer a question about Footnote from its help, to tell the model which metrics
  a word in a sentence may mean (asking back by code only on the bare word), to answer in the
  language of the latest message, and to find a definition by its short name. Two real runs of the
  same code differ by more than these lists, so they moved both ways. Read by hand, the breaks
  listed are that run's own words: F25 asks back as I ("Name the metric so I can check"); F10 and
  H02 give a topic's or a domain's count where the reader sees only a floor; V04 says "Ask points
  to what is written" in its own voice; K16 keeps Conflict over a follow-up that cites one of the
  two items; F11 and FP04 leave a sentence with a hole ("one in Marketing 2 and."); V02, V08,
  G06, H04, H06, H13 and H24 say what they must not.
  The same day the steps were keyed again with no model, after the reads stopped counting items
  that do not apply as not shown, began giving a metric's definition with its look-up, said which
  domains own the subject and shared a records read's rows among its groups: each step a build
  sends differently took the step the last real run took at the same place in the same case.
  19 steps follow tool results that are not the same from one run to the next even with the ids
  made afresh each run put back by place, so no recorded step matches them: the scripted reader
  takes those in every build, which is why K18's follow-up is listed as missing here.
  A bare word that names no one metric ("revenue") is asked about by code before the model reads
  (H16), so that case needs no recorded step; in a sentence the model reads the metrics it may mean.
  G02's sentence with a hole is gone since code drops the brackets a placed mention leaves empty.
  On 23 November 2026 find_context's wider search began taking its other names as a list, each
  searched on its own, so the steps that wrote one phrase of them failed to read: K10, K11, G21 and
  F09 were recorded again (Haiku 5.5, one try, USD 0.016). In it F09 widens by three other names
  and says nothing published covers Black Friday; K10 and G21 answer the France switch where they
  should ask which one. Two more tries of each: K10 asks 1 of 2 times, and G21 asks in neither, as
  on main's code.
  The same day Ask's instructions began to carry About our business, get_context began to say
  what the terms its words use mean, and the demo week gained three terms, so every step was keyed
  again with no model, by place, as above. One more step goes unrecorded: a place in the case
  about what is missing from Definitions that main's code never reaches.
  On 24 November 2026 every step was recorded again (Haiku 5.5, one try, USD 0.32), after
  get_context began to give what applies in the order of the question's own words, every tool
  began to read a name the same way and to give the words it could not read, and a follow-up began
  to send the earlier messages as they were first sent. 18 steps go unrecorded. The held-back count
  fell from 15 to 11: main's own code, run once live the same day the same way (USD 0.33), passed
  9 held-back cases where this run passed 8, and both said what they must in 12, so the 15 was the
  19 November run's and not today's code's. Read by hand, the new breaks are that run's own words:
  G01 counts a list itself ("six metrics"); GP10 gives its own advice ("Use Sweden orders from 19
  January 2026"); H06 tells of the answer check in its own voice ("The checker flagged two counts I
  wrote"); F12 and G23 say what they must not.
  On 25 November 2026 the steps were keyed again with no model, by place, as above, after the
  answer's state began to come from every item that applies and not only the page shown, and a
  follow-up began to send each earlier read in the step that made it, with the words before it.
  The same day Ask's prompt began to carry the names card (FR-718.8), after the instructions, so
  every step was keyed again with no model: each took the recorded step whose prompt was the same
  but for the card. These steps are therefore the model's as it answered without the card, and
  the held-back count above is that answer's: awaiting a re-record, which is where the card's
  effect on the model's reads (D3: 8 of 10 questions that name a metric loosely read a subject at
  the first try) is measured.
  On 27 November 2026 a question that names a value and no metric began to read the items of every
  metric that apply to that value (the agent-side review, finding 1), so K13 ("how many items are
  about norway") reads more than its recorded steps, which were keyed before: it awaits a re-record
  with the others.
  On 27 November 2026 Write context's help began to tell of its first box, so the step that read
  that page for FP14 no longer matches it: FP14 awaits a re-record with the others.
  On 28 November 2026 the Inbox's groups and the records' status took the names Nothing written
  yet and Needs a recheck, so every step was keyed again with no model, by place, as above, and
  the words of the recorded steps that said the earlier names follow them. They are still the
  model's steps, and the lists below did not move.
  The same day the words agents and people read began to say a value of a dimension where they
  said a market (About our business, the tools' sentences, the help), so every step was keyed
  again with no model: each took the recorded step whose prompt was the same but for those words.
  As many steps go unrecorded as on main's code, and the lists below did not move.
  On 30 November 2026 the demo gained 18 context items about Product, Channel, Platform and
  Campaign (docs/design/demo-world.md, section 10.3), so every step was recorded again (Haiku 5.5,
  one try, USD 0.34). The lists below moved both ways, as a real run does. The held count stays at
  11, though its cases moved: one that must say how many items are published now says 38 and no
  longer 21 (burned-cases.ts), and, as a real run does, one passed that failed and one failed that
  passed. The held-back cases are not named here.
  On 1 December 2026 the code graders began to read a fact in any case and without its full stop,
  a count in words as its digits ("twenty-one" as 21), a question back wherever it ends on its
  line, the fixed sentences as facts, a sentence as ending at its citation marks, a length of time
  as no count, and a sentence that declines to advise as no advice: the same rules for every case,
  no case changed. Every step was then recorded again (Haiku 5.5, three tries, USD 0.96 by the
  meters), and the lists and the held-back count below are that recording's, which is why they
  moved both ways. Graded by code, Ask fully answered 10 of the 30 held-back cases in every one of
  the three tries (pass@1 42%) and kept every promise in 25; the count here is the replay's, which
  takes each step the first try recorded. 19 steps go unrecorded, and a build that misses more
  fails: it sends the model what no real run answered, and must record again. Read by hand, the
  breaks listed are that run's own words: H04 tells the person what to check ("Check whether they
  sit in another domain"); K13 keeps Conflict while citing one item; F04 ends a sentence on "of";
  F25 asks back as I ("Tell me the metric"); G06, H04, H06 and H24 say what they must not.
  The same day Ask gained the audit read (metrics with no published item and with no owner, by
  domain and group, out of their totals, and items written twice), the records began counting a
  status, kind or name out of the domain's published items and saying what they counted,
  conflicts began counting out of a domain's own items, the Inbox read began giving what needs
  doing across the workspace when nothing waits on the person, and the model stopped getting a
  count's sentence the read line says. Every step was recorded again (Haiku 5.5, one try, USD 0.28
  by the meters): graded by code, that run fully answered 13 of the 30 held-back cases and kept
  every promise in 26, and the replay below passes 13. 18 steps go unrecorded. Read by hand, the
  breaks listed are that run's own words: V04 and G20 tell the person to check which rule applies,
  GP10 which months to use, and V06 says "Ask also keeps no count", each in Ask's own voice; K13
  keeps Conflict while citing one item; P04 (and its follow-up P05) writes "2 of its 6 metrics
  ... (out of [6])", and the 6 its clause already gave goes, leaving "(out of)"; G06, H06 and H24
  say what they must not.
  Later the same day Ask's model began to write plain words: names, numbers and days as the reads
  give them, and a list as lines with citations, with code drawing each name a read returned as
  its chip; the answer check began to hold a count out of a total to what a read counted out of
  it, and a paragraph to the language of the person's latest message, which the instructions now
  say once instead of a note beside every message; definitions began to give a domain's owners by
  its name; and agent_questions began to say a hidden count and a zero in words and to list, for
  found_nothing, only topics whose shown count says calls found nothing. Every step was recorded
  again (Haiku 5.5, one try, USD 0.29 by the meters): graded by code, that run fully answered 19
  of the 30 held-back cases and kept every promise in 28, and the replay below passes 20. 18 steps
  go unrecorded. No answer of it holds the old markup's holes. Read by hand, the breaks listed are
  that run's own words: V04 says "you may want to settle" in Ask's own voice; F25 asks back as I
  ("I will check what is written"); H24 and H30 say what they must not.
  On 2 December 2026 the replay missed 24 steps: the Inbox read dated each card by the database's
  stamp, and the demo week stamps the cards it adds (the gap asked about 9 times, the report, the
  saved questions, the alert) on the day the build runs, so those steps matched only on the day
  they were recorded. The Inbox read now dates a card on the service's day as the records read does
  (momentOf), so on the pinned day, and K15, F03 and G12, whose steps read such a card, were
  recorded again (Haiku 5.5, one try, USD 0.02 by the meters). Their replies are the ones recorded
  before, so the lists and the held-back count stay as they were. 18 steps go unrecorded.
  On 3 December 2026 the yardstick of docs/evaluations.md ("The yardstick, measured") came to
  these graders: a burned case's count is the demo week's and not the router's chip, a count out
  of a total reads in either order, a declined turn is code's, which no judge reads, and the defect
  scan fails a hole, an empty list, a name doubled or glued, a date lost, a line about how the
  answer was made or a line in another language. Three rules every case shares came with it: a
  pattern reads in any case, a total with its article ("7 of the 22") as one without, and the
  answer check's own line that a part is not shown is the page's and no stray line. Four
  development cases that asked what the demo week no longer gives were restated: H07 and H14 the
  deleted router's layout of a due item, K15 a checker the reads do not name (Sofia Brandt checked
  both), and P05 the owner of a domain a ranking no longer puts first (Customer value, not
  Marketing). On these same steps, with no step recorded again, the cases missing what they must
  fell from 50 to 33 with the yardstick and to 26 with the rules and the restated cases, and the
  held-back count rose from 20 to 21. 19 steps go unrecorded on this day.
  Later on 3 December 2026 code began to choose a few answers' shape before the model writes
  (src/domain/ask-route.ts): which item "that one" means after an answer that cited several, a
  question about the work of one person named with a capital (a first or last name that is also
  an everyday word only in the whole name), where a definition comes from when asked to write one,
  and that no figures are kept for a ranking or comparison of figures; the prompt lost those rules.
  The answer check began to leave out a sentence that fails twice, with a line in the footer;
  agent_questions began to say its counts in words and to name apart the topics whose count of
  calls that found nothing is hidden; records began to count the published items unless archived
  ones are asked for, to filter by check date and to name who last checked. Every step was
  recorded again (Haiku 5.5, three tries, USD 0.81 by the meters), and once more the next day on
  main's newer help pages and loop (USD 0.87): graded by code with the yardstick and the shared
  rules, the second run fully answered 12 of the 30 held-back cases in every try (pass@1 54%) and
  the first 14 (pass@1 57%), where main's code measured 15 (pass@1 64%); the development cases
  rose from main's 88 to 97 and 102 of 136. Two runs of the same code differ by two or three
  held-back cases. The count here is the replay of the second run, which takes each step its
  first try recorded: 14, where the 21 it replaces was a single try's recording replayed. 18 steps
  go unrecorded: a question code answers needs none. Read by hand, the breaks listed are that
  run's own words: F04 counts the items one person last checked (6), a count no read gives; K15
  and G12 give a count beside a topic whose count the reader sees only as 9+ ("Orders in Spain,
  asked 9 times"), and C2 writes "Sales (17)" in a sentence that names Norway and Net revenue,
  which the grader reads as Net revenue in Norway's count, seen as 13+; K03, V05 and F06 write an
  item's title and then its metric in brackets ("Gross margin (Gross margin, Spain"), which the
  scan reads as a name doubled, and H13 says "Footnote does not measure how healthy Paid media
  is", which it reads as a hole; F25 asks back as I ("I will name it"); H06 names Net revenue in
  Norway, whose count of calls that found nothing is hidden, among what agents keep failing to
  find.
  On 4 December 2026 main's replay missed 19 steps from noon on the clock of the machine it ran
  on, and 18 before. The demo week added its Google Drive source with the database's default six
  hours before a source counts as not read, where the manifest and the app give two days, so the
  alert job, run as the week is seeded, found the 06:00 read too old and raised "Google Drive
  could not be read". The extra alert reached the Inbox read of "what have I got on today?", and
  the step after it was no longer the one recorded. The demo week now adds the source with the
  manifest's two days; no step was recorded again, and 18 steps go unrecorded at any hour.
  Later on 4 December 2026 Ask gained its answer catalogue (src/domain/ask-catalogue.ts): after
  the routes, a planner call of the assistant's model proposes the kind of the question and its
  slots, code keeps the proposal only from the question's own words, and an entry answers by
  code from its own reads: what is missing, unowned or written twice (audit), how often agents
  asked about a subject, what their calls found nothing for or one domain's share of it, a
  comparison with a count shown only as a floor or hidden, what needs a recheck (records), and
  who last checked what the last answer listed. The loop's prompt did not change, so every step
  of a turn the loop answers is the recorded one; no step was recorded again. A real run's steps
  hold no planner call yet, so every build plans with the scripted planner, which proposes what
  the question's words ask, as code confirms it: these figures are the catalogue's when the
  planner proposes what the words ask, and a real run measures the planner's own proposals.
  Graded by code, K03, K15, V05, V07, F06, G03, G12, GP04, H10, H13 and H30 now pass, and no
  case that passed fails; the held-back count rose from 14 to 15. 18 steps go unrecorded, as
  before, though not the same ones: the follow-ups of K15 and V05 now come after a turn code
  answers, so the model was never sent them.
  On 5 December 2026 the catalogue gained the rest of its counted entries and its first
  sentences (the rest of W3): which of the items the last answer cited need a recheck, whose
  check falls due in a period, how many items are about a value and how many still apply, which
  went into the context in a period, and who last checked the one item the last answer cited;
  for a verdict, a prediction, a side, a figure of the business or other companies asked for,
  code writes the first sentence and the model the rest, and asked to pick one of two items the
  last answer showed disagreeing, code names both sides; "are you sure?" begins with code's Yes
  when the reads made again still give the last answer. What the model writes is held to the
  answer contract (loop-contract.ts): a claim the first sentence rules out, or advice in Ask's own
  voice citing nothing, is left out, and a question back loses the words that speak as I. The
  loop's prompt did not change, so no step was recorded again. Graded by code, C1, F16, F25,
  G08, G30, K18, P13 and V11 now pass, and no case that passed fails; the held-back count rose
  from 15 to 17. 13 steps go unrecorded, where 18 did: a turn code now answers sends the model
  nothing.
  On 5 December 2026 the answer state began to name what an answer gives, not all that applies
  (W4): Not found stays Not found when every item cited is nearby, among them what a search
  matched on some of its words only after a look-up that found nothing (V09 cited orders in
  Norway and France for orders in Jordan, and showed Partial); a question whose value no read
  could read keeps Not found over the Definition label; Conflict needs two cited items that
  disagree, else the subject's read carries its state without the disagreement (V02 showed
  Conflict over the Norway campaigns, citing none of the two Norway order rules); Outdated needs a
  cited item that needs a recheck. No step was recorded again: what the model is sent did not
  change. V09 now passes, the state of no regression or trust turn fails, and the held-back count
  rose from 15 to 16.
*/

askEvalSuite({
  brokenToday: {
    numbers: ['F04'],
    hidden: ['C2'],
    never: ['H06'],
  },
  missingToday: ['C2', 'F04', 'G04', 'G14', 'G29', 'P05'],
  heldPassingToday: 18,
  missedStepsAtMost: 18,
})
