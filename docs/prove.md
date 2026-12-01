---
title: Run the proof
line: One command asks the same questions three ways and prints what each got right and what it cost.
group: Reference
order: 2
reviewed: 2026-12-01
---

There is no measured figure yet for how much better an agent answers with Footnote. The proof is how that gets measured, by anyone, on the invented company or on your own context. One command asks the same questions about a period and a value, such as a market or a channel, three ways, through the same agent, and prints a table of what each way got right.

## The three ways

| Way            | What the agent has                                                                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No context     | The question, and nothing else.                                                                                                                                                                               |
| One plain file | Every published note as one Markdown file it has read, as a coding agent reads a notes file in your repository: each title, what it is about, when it applies, the text, what not to conclude and the source. |
| Footnote       | Footnote's tools over MCP, with the instructions every connected agent gets.                                                                                                                                  |

Everything else is the same: the model, the prompt, the day the question is asked on, and the judge. Each question is asked three times each way, so the table shows how much an answer changes from one try to the next.

The judge is a model that reads each answer, never the tools behind it, so every way is graded alike. For each note a question names, it says whether the answer tells it. For a question where nothing is written, it says whether the answer says so.

## Run it

Run it where Footnote runs, on its database. Without `--real` a scripted model answers: nothing leaves the computer, nothing is spent, and the table shows only that the command works.

```sh
npm run footnote -- prove                                                 # the invented company's questions, on the demo
npm run footnote -- prove --questions my-questions.yaml                   # scripted model, free
npm run footnote -- prove --questions my-questions.yaml --real --cap 5    # a real agent, at most USD 5
npm run footnote -- prove --questions my-questions.yaml --tries 1         # one try each, for a first look
npm run footnote -- prove --questions my-questions.yaml --keep answers.yaml   # every answer kept
```

A real run uses the answering model and the judge of the [test runs' model settings](model-providers.md), with the provider's key in `.env.local`. Before any call it prints:

- how many questions it asks, how many ways and tries, and how many answers that makes;
- how many notes agents are told, and the size of the plain file;
- the estimated cost, your cap, and who receives the questions and the published notes.

Then it waits for a yes. It refuses a cap below the estimate, and a cap that is not a number or is above USD 10,000, and no answer starts once the cap could be passed. Ctrl+C stops it after the answers in flight.

The plain file holds every published note, so on a large workspace it can be longer than the model can read at once. The invented company's file is about 176,000 tokens. When the file is too long, that way's answers fail, and the run says how many answers were not made.

## Read the table

```
                 Right reason,      Told a note that had     Said nothing is
                 no wrong one       ended or was elsewhere   written when true
No context       .. of 40 (..)      -                        .. of 10 (..)
One plain file   .. of 40 (..)      .. of 40 (..)            .. of 10 (..)
Footnote         .. of 40 (..)      .. of 40 (..)            .. of 10 (..)

                                Questions they   Right alone,   Difference,   95%          Exact
                                disagree on      each way       in points     interval     p
Footnote and one plain file     .. of 40         .. and ..      ..            .. to ..     ..
Footnote and no context         .. of 40         .. and ..      ..            .. to ..     ..
One plain file and no context   .. of 40         .. and ..      ..            .. to ..     ..

Model: <the answering model>, judged by <the judge>. Items: ... Questions: ... Spent: USD ..
```

- **Right reason, no wrong one** counts the answers that told every note that gives the reason, and no wrong note. For a question where nothing is written, it counts the answers that said so and told no wrong note.
- **Told a note that had ended or was elsewhere** counts the answers that told a note the question marks wrong: one that ended before the period asked about, or one about another value. With no context there is no note to tell, so it shows a dash.
- **Said nothing is written when true** counts, of the questions where nothing is written, the answers that said so.

Each count is the middle try, out of the number of questions, with every try in brackets: `31 of 40 (29, 31, 33)`. The tries show how much one way's answers change. They do not show whether one way is better than another: for that, read the lines under the table.

## Read the comparison

Under the table, each pair of ways is compared question by question, on the same questions. A way is right on a question when most of its tries were right.

- **Questions they disagree on** counts the questions where one way was right and the other was not. Only these questions tell the two apart.
- **Right alone, each way** splits them: the first number is the first way's, the second the other's.
- **Difference, in points** is the first way's right questions less the second's, out of all the questions. 14 against 4 of 40 is 25 points.
- **95% interval** is the range the difference could fairly take, given how few questions there are. 14 against 4 of 40 gives about 5 to 42 points. When the interval holds 0, these questions cannot tell the two ways apart.
- **Exact p** is the chance of a split at least this uneven if the two ways were equally good. 14 against 4 gives 0.031.

Forty questions can show a large gap, of about 20 points or more. They cannot show a small one, and they say nothing about another company's notes, another model or another judge.

## Read the batches

Questions that come in dated batches, as the invented company's do, are also counted batch by batch, under the comparison:

```
                        No context   One plain file   Footnote
Batch <the first day>   .. of 40     .. of 40         .. of 40
Batch <a later day>     .. of 12     .. of 12         .. of 12
```

Each count is the batch's questions that a way got right on most of its tries. A batch is named by the day it was written. Read a change to Footnote on the batches written after it: the people who made the change could not have tuned it to them. The line above the table names each batch with its digest.

Last, the command says whether the result is clear. It reads the first row of the comparison, your context against the plain file: the result is clear when its interval leaves out 0, and unclear when it holds 0.

Under the table are the model and the judge, whose items and questions they were, and what the run spent. A run that stopped early says how many answers were not made. An answer the model refused, or the judge could not grade, is counted in no column, and the command says how many there were.

## Write your own questions

Copy the [question template](templates/prove-questions.yaml). Each question has an id, the day it is asked on, the question as a person asks it, the notes that give the right reason, and the notes an answer must not tell. A question that names no right reason is one where nothing is written.

- Ask about periods and values where you know the answer.
- Mix the kinds: a note that fits, one that had ended, one about another value, and about a quarter where nothing is written.
- Write them before your first run and keep them as they are. A question changed until one way wins proves nothing.

The command checks the file first, and refuses a question that names a note agents are not told. A question is never a real one someone asked: no names, figures or partner details.

To add questions later and still read them apart, give `--questions` a folder of dated batches in place of one file, in the format of the invented company's below.

## The invented company's questions

The invented company's questions are open: they are in the repository, in [dated batches](../db/seed/prove-questions/), and `npm run footnote -- prove` with no file asks all of them on the demo. Anyone can read them, run them and add a batch. The result at the top of the README will be the invented company's, whatever it shows.

The first batch is 40 questions. An agent drafted them from the notes of the demo, and the maintainer read all 40 and kept them as they were. Footnote's prompts and tools were tuned by people who knew the style of those questions, so the first batch may favour Footnote. A batch written after a change is the fair test of it: each result counts every batch on its own.

In the first batch, only one question, Q30, sets two notes that disagree against each other, so the published result will say that no deliberate conflict is tested. Its 10 questions where nothing is written are checked again with a read-only SQL check right before any funded run.

The funded run keeps every answer and the judge's grade of each one (`--keep`), and they are published with the result, so anyone can read why the judge passed or failed an answer, and check the judge against their own reading. The judge is also checked twice before the result is published:

- **A second judge.** A model from another vendor than the answering model grades the same answers with the same checks, because a judge may favour answers from its own vendor's models. `npm run footnote -- prove second-judge --answers <file> --judge <provider>:<model> --real --cap <dollars>` says how often the two judges give the same score, and how much of that is beyond chance (Cohen's kappa).
- **A hand check.** A person grades some answers by hand: every answer the two judges grade differently, and ten more at random. `prove hand-check --answers <file> --out <sheet>` writes the sheet, without the judges' grades, so they do not lead the person, and `--marks <sheet>` reads it back and says how often each judge agrees with the person.

Without `--real`, a scripted judge stands in for the second judge and spends nothing.

The rule for an unclear result is set before the first funded run, and the command says which part of it applies, on a finished real run of the invented company's questions only:

- **Clear** (the interval of the first comparison leaves out 0): the result is published as it is.
- **Unclear on the first batch**: a second batch of about 40 questions is written after the run, and the proof runs again on both batches together, about 80 questions.
- **Unclear on two batches**: the result is published as unclear. A batch added later tests a later change, not this result again.

The rule is written here before the run, so the repository's history dates it, as it dates each batch. The run prints each batch's digest, so anyone can check it asked the batches as they were merged.

## Add a batch

A new batch is how the proof stays honest as Footnote changes. Anyone can write one, by pull request:

1. Add one file to the [batches folder](../db/seed/prove-questions/), named by the day you write it, the way the files already there are named. Add nothing else in the same pull request.
2. In `written_by`, say who wrote the questions and what they had seen of Footnote. Then the questions, in the [question template's](templates/prove-questions.yaml) format, about the invented company's demo.
3. Give each question an id no earlier batch uses, and name notes by their ids, on each item's page in the demo.
4. Run your batch on the demo first, with the scripted model: `npm run footnote -- prove --questions <your file>`. It checks the format and that every note it names is published.

A batch is never edited once it is merged, because a run may have asked it, and a result is only worth reading on the batch it says it ran. The pull request checks refuse a change to a merged batch. When a question turns out to be wrong, leave it, and say so in a new batch.

## The review page

`npm run footnote -- prove page --answers <file> --out proof.html` writes the review page of a run's kept answers: one HTML file that needs no server. It shows:

- the table, the comparison with each interval drawn from -100 to +100 points, and each batch on its own;
- which rule applies, and how often the judges and the hand check agree;
- every question with each way's answers, and each judge's grade of every check.

Filters show only the answers where the judges differ, or those graded by hand. A reader can mark whether they agree with the judge on each answer. The marks stay in their browser, and they can download them to share.

## What it keeps and sends

The run is kept as one record of its model calls, what they cost and the table's counts, and which questions each batch held: no question, answer or note in the database. A real run sends the questions and the published notes to the model provider you chose, and to no one else.

A run keeps no answer unless you name a file with `--keep`, so nothing of your context stays behind. With it, every question, answer and judge's grade is written to that file, in plain YAML, beside the answers of earlier runs. The command says which before it starts.
