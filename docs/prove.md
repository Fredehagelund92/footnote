---
title: Run the proof
line: One command asks the same questions three ways and says, in plain words, which way got more right.
group: Reference
order: 2
reviewed: 2026-12-01
---

The proof measures how much better an agent answers with Footnote, on the invented company or on your own context. One command asks the same questions three ways, through the same agent:

- **No context**: the question, and nothing else.
- **One plain file**: every published note in one long Markdown file, as a coding agent reads a notes file in your repository.
- **Footnote**: Footnote's tools, with the instructions every connected agent gets.

The model, the prompt and the day are the same for all three. A judge, another AI model, reads each answer and checks whether it gives the reason in the note that holds the real one, or, where nothing is written, whether it says so.

## Run it

Run it where Footnote runs, on its database. Without `--real` a scripted model answers: nothing is sent or spent, and the result only shows that the command works.

```sh
npm run footnote -- prove                                                # the invented company's questions
npm run footnote -- prove --questions mine.yaml --real --cap 5           # your questions, at most USD 5
npm run footnote -- prove --questions mine.yaml --real --cap 5 --keep answers.yaml
```

A real run uses the [test runs' model settings](model-providers.md). Before any call it says what it will cost and who receives the questions and notes, and waits for a yes.

## Read the result

First, one line for each pair of ways:

```
Footnote alone was right on 14 questions, one plain file alone on 4: a clear difference.
Footnote alone was right on 17 questions, no context alone on 1: a clear difference.
One plain file alone was right on 12 questions, no context alone on 6: too close to call.
```

Only the questions where one way was right and the other was not tell two ways apart, so those are counted. **A clear difference** means the split is too uneven to be luck. **Too close to call** means these questions cannot tell the two apart. On 40 questions one way must win about three times as often: 14 against 4 is clear, 13 against 5 is not.

Then a table of each way's right answers out of all the questions: the right reason, a note given that had ended or was about another place, and "nothing is written" said where that is true. Dated batches are also counted one by one. Last come the model, the judge and what it spent.

`--detail` adds the numbers behind the words. [For statisticians](evaluations.md#for-statisticians) explains them.

## Write your own questions

Copy the [question template](templates/prove-questions.yaml). Each question has an id, the day it is asked on, the question, the notes that give the right reason, and the notes an answer must not give. A question with no right reason is one where nothing is written.

Ask about periods where you know the answer, mix in some where nothing is written, and write them all before your first run. A question changed until one way wins proves nothing.

## The invented company's questions

They are open, in [dated batches](../db/seed/prove-questions/) anyone can read, run and add to. The result at the top of the README will be theirs, whatever it shows.

The first batch of 40 was drafted by an agent from the demo's notes. Footnote was tuned by people who knew their style, so it may favour Footnote. A batch written after a change is the fair test of that change.

If the first result is too close to call, a second batch of about 40 is written and the proof runs on both. That rule was set before the first run.

To add a batch, add one file to the batches folder by pull request, named by the day you write it, and run it with the scripted model first. A merged batch is never edited.

## Check the judge

`--keep` writes every answer and the judge's grade of it to a file. `npm run footnote -- prove page --answers <file> --out proof.html` turns that into one page with every question, answer and grade, where you can mark whether you agree with the judge. The first funded run is published with that page.

Before publishing, a person grades some answers by hand (`prove hand-check`), and a judge from another vendor can grade them all again (`prove second-judge`).

## What it keeps and sends

The database keeps the run's cost and counts, and no question, answer or note. A real run sends the questions and the published notes to the model provider you chose, and to no one else.
