# Evaluations and the golden set

Which model each role uses, and how test questions and the golden set are run and scored.

## Model providers

[Choose a model provider](model-providers.md) is the page for whoever runs Footnote: the ways to
reach a model, the one-line starts, the models tested so far and who receives what. This section
is how the code does it.

Every role that calls a model (`eval_answer`, `judge`, `assistant`, which writes Ask's words, and
`test_authoring`, which no feature uses yet) names a provider and a model in its setting,
`models.<role>`, for example `{"provider": "vercel-gateway", "model": "anthropic/claude-sonnet-5.5"}`.
The provider registry (`src/server/modules/models/providers.ts`) lists the providers this service
may use:

| Provider         | Adapter             | Key                         | Base URL setting             | Requests go to              |
| ---------------- | ------------------- | --------------------------- | ---------------------------- | --------------------------- |
| `anthropic`      | `anthropic`         | `ANTHROPIC_API_KEY`         | `ANTHROPIC_BASE_URL`         | Anthropic                   |
| `vercel-gateway` | `openai-compatible` | `VERCEL_AI_GATEWAY_API_KEY` | `VERCEL_AI_GATEWAY_BASE_URL` | Vercel, Anthropic or Google |
| `openai`         | `openai-compatible` | `OPENAI_API_KEY`            | `OPENAI_BASE_URL`            | OpenAI, or the server named |

Each entry also lists models with their vendor, model line and price per million tokens. A model
the entry does not list is served only when its setting gives its prices, in US dollars per million
tokens, such as `{"provider": "vercel-gateway", "model": "google/gemini-3-flash", "prices": {"input":
0.5, "output": 3}}`; `cacheRead` and `cacheWrite` are optional, and 0 is allowed for a model that
costs nothing. Its vendor is the `vendor/` prefix of its name, else the provider's name, and its
family is the whole name. Prices in the setting of a listed model replace its built-in ones. The
service logs every price a setting gives at start-up, and Settings, Advanced shows it. Keys live
only in `.env.local` (or the environment); a setting names a provider, never a key, and keys are
never logged or returned. With `MODELS=live` the service checks every role's setting at start-up
and on every change (`PUT /settings/{key}`), and refuses an unknown provider, an unlisted model
without prices or a missing key with a message that names the setting.

`anthropic` takes `ANTHROPIC_AUTH_TOKEN`, sent as a bearer token, in place of `ANTHROPIC_API_KEY`
for a gateway that speaks the Messages API at `ANTHROPIC_BASE_URL`; setting both is refused.
`openai` lists no model and needs no key for a base URL on this computer or a private network.
Who receives the requests (`recipients`, for the notice before a real run) is worked out from a
base URL that is not the operator's own: "this computer" for a loopback address, "your network
(10.0.0.12)" for a private one, and "the host at openrouter.ai" otherwise, with the model's vendor
when its name gives one.

**The model check** (`src/server/modules/models/capability.ts`). With `MODELS=live`, the service
checks each role's model once it listens, with three tiny calls metered like any other: a forced
call of a tool with a strict two-field input, a call with the tool named and `toolChoice: 'none'`,
and an answer against a JSON schema. Each is `pass`, `fail`, or `unknown` when the provider failed,
throttled or refused the key, or turned away a plain call too (a gateway's vendor pin no host of
the model meets), which changes nothing and is checked again five minutes later.

- A `models.assistant` model that fails the tool call is named as one that cannot call tools,
  which Ask needs to read. Ask still asks it, and an Ask turn checks a model not checked yet.
- A test run whose `models.eval_answer` model fails it is refused before any answer, and says why.
- A judge that fails the JSON schema is asked for JSON text at once.

A change to a `models.*` setting checks again. `GET /models/checks` and Settings, Advanced show
what each check found. `npm run models:check` makes the checks now and prints them, and
`-- --model <provider>:<model> [--prices <input>,<output>]` checks a model before any setting
names it. It exits 1 when a role's model cannot do what the role needs, and 2 when a check could
not tell.

Every evaluation run records the provider, model, vendor and family of the answering model and the
judge, and the spend ledger keeps each provider's spend, priced with its own table. The caps
(FR-409) count every provider. A `different_family` judge stays with the answering model's
provider and vendor (a Gemini answer is judged by the same Gemini model, since the gateway lists no
other Google line, and a model of `openai`, which lists none, judges itself), and a response that
names another vendor's model, as a gateway fallback would, is refused. Another vendor or a second
gateway is one more registry entry; a new protocol also needs one adapter in `adapters/` (the
anthropic and openai-compatible adapters are the examples, and
`tests/server/model-providers.test.ts` adds a provider of each kind).

## Evaluations

The evaluation runner scores the live library: the weekly runs, the runs an owner starts, the
link runs and the runs a change outside the review sets off. It no longer gates a suggestion:
every proposal needs levels 1 to 3 only, at every risk level (FR-513), and the free check of
saved questions follows each publish instead (FR-526).

- **Golden questions** (FR-501, FR-504): an id, a domain, a natural and a precise wording, the
  scope in `get_context`'s input form, the items that must and must not be delivered, an optional
  must-have caveat (strict pass), whether a cause may not be claimed or a clarifying question is
  needed, rubrics, risk, source, status and split, and optionally `as_of`, the day it is asked
  on (a golden case keeps its own): a run reads it at that day, so "this past week" means the week
  its expectations were written for, and one without keeps the run's day. `npm run eval` prints
  the day each question was asked on. `footnote import-tests` (`POST /evals/import`, API only) takes a
  YAML or JSON file (a dry run unless `dryRun: false`; nothing is saved unless every entry is
  valid); every save is a revision a run can name. Owners of the domain and administrators
  maintain them; held-out questions are hidden from everyone else.
- **Runs**: a run of a domain answers its active questions on the live edition. Each question's
  wordings
  are answered by the model through a real MCP client against a loopback copy of the MCP server,
  with the production tool descriptions, on both sides, three tries each; a question that flips
  is repeated to seven tries and the majority decides (FR-515). Every run records the tool
  description digest, the model ids, the client label, the test set digest, the edition, the tries
  and the cost (FR-510). Eval traffic writes no delivery records.
- **Judges**: delivery, absence and citations are checked from the tool results; the caveat, a
  claimed cause, a clarifying question and rubrics are judged by the model with native structured
  output (one retry, then JSON text). The judge grades each rubric by its id (`rubric_1`, ...),
  never by a number it picks; a verdict that leaves a rubric out, grades one twice or grades one
  the question does not have is tried once more, and then kept on the answer as a judge error:
  neither a pass nor a fail, counted in the run's judge-error rate (`judging` in
  `GET /evals/runs/{id}`, and a line of `npm run eval`). A refusal is no answer, never a pass or a
  fail. The two
  layers are kept apart: each question's result names its code-checked and judge-checked verdict
  and the checks that failed, and a scorecard counts both layers and each failed check, so a drop
  can be traced to retrieval and citing or to what the judge read.
- **Retrieval pass** (no model): `evals.retrieval` sends every test question's wordings through
  `get_context`'s own code on every sealed edition, and on the live edition again each day, and
  stores per question whether it was served, delivered its expected items, left out the forbidden
  ones and gave the expected status (item ids and booleans; never a wording). The first pass is
  the live edition's; every edition sealed after it gets one.
- **Runs on their own** (decision 6): `evals.automatic_runs` is off as installed, so no test run
  starts by itself: not the weekly run, not a triggered run, and no resume of a run the service
  started. A run starts only when an administrator starts one (`npm run eval`). An administrator
  turns them on in Settings, Advanced, Answer tests, which first shows what one run of every
  domain is estimated to cost (`GET /evals/automatic`). The retrieval pass calls no model and
  always runs.
- **Triggered full runs**: no answer test runs in the review, so `evals.retrieval` queues a full
  run (no baseline move) of a domain whose newest full or scheduled run is
  older than a change it did not see: new tool descriptions (`tool_descriptions`), a successful
  sync that changed or lost a definition the domain owns (`source_sync`), or a daily pass whose
  deliveries differ from the previous pass of the same edition and overlay (`date_expiry`). The
  run names its `trigger`; the budget and the spending caps hold as for any run.
- **Cell cache** (FR-522): a cell whose inputs did not change (wording, expected results, what
  `get_context` delivers, tool descriptions, the server instructions the model is given, prompts,
  models and effort, try) reuses the earlier result without a model call. A run keeps the About
  our business text and calendar it was planned with, so its answers match its keys.
- **Cost** (FR-409, FR-516): every run is estimated first, from typical calls that read and
  write the prompt cache as measured runs do; one above `evals.run_budget_micros` waits for
  `POST /evals/runs/{id}/approve` by an administrator. Before each answer the runner checks the
  monthly cap, the evaluation cap in `limits.llm_feature_monthly_micros` and, for a run a person
  started, their daily limit. Every model call goes through one meter (`models/calls.ts`), which
  writes what the call cost once: the spend ledger's totals and, for a test run, one `model_calls`
  row (tokens in and out, cache reads and writes, reasoning, latency, HTTP status, cost; never
  text) and the run's `actualCostMicros`, in one transaction. Refused tries are rows with no cost;
  a call cut short, even before the provider answered, is billed as an estimate (`estimated`). A
  run approved at the command line has a cost ceiling: no call starts once it is spent, and an
  answer starts only while what was spent, plus 1.5 times an answer's estimate for each answer in
  flight, stays within it.
- **One worker per run**: a worker holds a lease on the run it works and renews it; the
  every-minute job never works a run the command line holds. A lease that runs out (a stopped process) lets another worker take over.
- **Calls a provider refuses** (output test plan R4 to R6): `models.call_limits` sets how many
  calls run at once per provider and, optionally, requests and tokens a minute per provider and
  model (a free gateway key: concurrency 1, 5 a minute). A call refused for a rate limit (429) or
  failed on the provider's side (5xx, a dropped connection) is tried again after `Retry-After` or
  a jittered backoff, up to 5 tries or 3 minutes. An answer still not made is `throttled` or
  `provider`; one whose tool call the run's
  tool server refused (its request limits count real minutes, though answers are as of the run's
  day) is `tool`: never a quality result. Such a
  run, or one stopped by a cap, its ceiling or Ctrl-C, ends `incomplete` with what is missing;
  resuming it (`POST /evals/runs/{id}/resume`, or
  `npm run eval -- --resume <run id>`) makes only those answers. The command refuses, and leaves the run as it was, when the models it would use differ from the run's. Neither resumes a held-out run or an assistant test run, which only their own command works: run that command again. The job resumes an incomplete run
  the service started a few times by itself, 15 minutes apart. A held-out run holds a lease while
  its command works it: a cancel stops it before its next answer, and the job ends one whose
  command died, its lease run out, `incomplete`. A run moves only as the `eval_run_transitions`
  table allows; the database refuses any other move.
- **Judge against code**: a run's result and scorecard name the questions where the judge passed
  what the code checks failed, and the other way round, with the count of tries. A judge that
  passes what code fails is more lenient than the record of what reached the agent.
- **Reliability mode**: `npm run eval -- --pass-rule all` counts a wording only when every try
  passes (pass^k); the default is the majority (FR-515). A run records its rule.
- **Weekly scorecard** (FR-517, FR-518): with runs on their own, `evals.weekly` runs the full set
  of every domain on Mondays at 04:00 UTC while the service runs. A finished run moves the domain's baseline, lists
  regressions against the previous one, measures the held-out targets of requirements section
  1.7, and posts an `eval.scorecard` outbox event. A scheduled run that has not finished within a
  day, stopped or not, fails with an `eval_run_unfinished` alert; the watchdog alerts when eight days pass without one.
- **Link-follow questions** (FR-523): a question sets `expected.reachable_via_link` (the items
  whose context the answer must reach by reading a link with `read_context`, and cite) and
  `expected.forbidden_links` (stale or hidden targets the answer must neither read nor cite).
  Links come with every `read_context`, so there is no run with links off: each run fixes the
  tools switched on when it is planned, and the cell cache key includes them.
- `GET /evals/runs`, `GET /evals/runs/{id}` (results, flips, cells, replay),
  `POST /evals/runs/{id}/approve`, `POST /evals/runs/{id}/cancel` and
  `POST /evals/runs/{id}/resume` are API only, with no screen in the web app. A domain's runs start
  from `npm run eval` and the weekly job.
- **Who** (Quality design G13): test results and editions are for the owners of a domain and for
  administrators (the data platform team in the first release), each narrowed to the domains they
  maintain. Importing test questions, listing runs and the editions reads refuse anyone else.
  Any run is also readable by the person who started it. A gap (`GET /gaps/{id}`)
  stays readable by everyone signed in (FR-616).
- **Models**: `MODELS=mock` (the default, and in every test) is a scripted model: it asks
  `get_context` with the question and answers with the delivered ids, titles and summaries and the
  reply's `say` (and, when `read_context` is offered, reads the first delivered item, then the first
  item in service it links to or is linked from, once, and adds that item); the scripted judge
  grades by fixed rules. `MODELS=live` calls each role's
  provider with explicit model objects (`models.eval_answer`, Claude Sonnet 5.5 on the Anthropic
  API by default, and `models.judge`); a string model is refused by lint. The judge defaults to
  `different_family`: the first model the answering model's provider lists (Opus, Sonnet, Haiku)
  of the same vendor and another family (vendor and model line), since a judge may favour its own
  line's answers. That is a different model line, not a different company, so by default
  `judgeSameVendor` is true; a judge of another vendor is a setting that names it, never a
  fallback. Every run records both providers, families and vendors; `judgeSameFamily` flags a
  judge of the answering model's line and `judgeSameVendor` one from the same vendor. The key
  lives in `.env.local` and is redacted from logs. `npm run eval -- --area <id>` runs a domain now; `--real` needs the key and
  `--max-cost-usd` at or above the estimate it prints first. Only demo content belongs in a
  database a real run reads. A real run ends with the
  tokens it read from and wrote to the prompt cache, and sets what the ledger recorded for it
  against the provider's own counter of what the key used, where the provider keeps one (Vercel's
  gateway, `GET /v1/credits`, read-only): another use of the same key in the meantime moves the
  counter too. Cache writes bill at the provider's cache write price (Claude: 1.25 times input).

## The proof

`npm run footnote -- prove` ([Run the proof](prove.md) is the reader's page) asks the same
questions about a period and a value three ways through one agent loop, and prints a table. It
is built on the area runner, not beside it (`src/server/modules/evals/proof.ts`):

- **The three ways.** No context: no tools, no notes. One plain file: no tools, and every note
  the live edition serves to an agent with no group, written out by `notesFile`
  (`src/domain/proof.ts`) as one Markdown file in the instructions, after the test's own prompt.
  Footnote: the eval client's tools through the real MCP wire (`openArm`), with the server
  instructions, as every area run asks them. The prompt (`proofSystemPrompt`), the model, the day
  (each question's `as_of`, told in the prompt and used as the server's day) and the judge are
  the same for all three.
- **The judge.** `judgeAnswer`, the area runs' judge, reads each answer, never its tools, with
  one rubric for each note the question names and one for "nothing is written" where nothing is.
  Code turns the grades into the three counts (`proofScore`): the right reason and no wrong one,
  a wrong note told, and nothing is written said. A refusal or an unreadable verdict counts in no
  column. The scripted judge passes a rubric when the answer holds its quoted title, and the
  scripted answer model reads the plain file by place alone, whatever the dates.
- **The questions** are a file in the format of `docs/templates/prove-questions.yaml`, or a folder
  of dated batches (`--questions`); without one, the invented company's batches in
  `db/seed/prove-questions/`. They are checked before anything runs, and refused when a named note
  is not served. The run prints their digest (`proofDigest`), and each batch's.
- **Size and cost.** Three tries by default (`--tries`). The estimate counts each way apart: a
  Footnote answer as an area run's cell, the plain file read from the prompt cache after one write
  for each day and each answer that can start at once, and a judge call for every answer. `--real`
  needs `--cap` at or above it and a typed yes; the cap is the run's ceiling (command-run.ts).
- **The comparison.** Each pair of ways question by question (`proofComparisons`): a question is
  right for a way when most of its tries were. The command prints one plain line for each pair
  first (`verdictWords`): how many questions each alone got right, and "a clear difference" or
  "too close to call", chosen by the exact test (`proofVerdict`). `--detail` adds the table of
  the paired difference in points, its interval and the exact p (`pairedTable`), and Cohen's
  kappa to `second-judge` and `hand-check`. [For statisticians](#for-statisticians) has the
  methods.
- **The batches.** Questions in dated batches are also counted batch by batch (`batchTable`): a
  batch's questions right for each way on most of its tries, so a batch written after a change to
  Footnote reads apart from the ones its makers could see.
- **What is kept.** One run of kind `proof` (migration 0018), worked only by its command under a
  lease, as a held-out run is: its model calls, its cost and, in its summary, whose questions,
  their digest, the dated batches and the places each holds, and the counts by way and try, and
  by the question's place in the set (how many tries were right). No cell, transcript, question or
  answer in the database. With `--keep <file>`, the command also writes every question, answer
  and judge's grade to that file, in plain YAML; without it no answer is kept, and the command
  says which before it starts.

The invented company's questions are open, in dated batches in `db/seed/prove-questions/`: one
file for each batch, named by the day it was written (`YYYY-MM-DD.yaml`), holding `written_by`
and the questions in the question format (`proofBatchSchema` in `src/domain/proof.ts`).
`npm run footnote -- prove` with no file asks every batch, oldest first, refusing a file not
named by a day and a question id an earlier batch has. A batch is never edited once it is merged,
because a run may have asked it: `scripts/check-proof-batches.ts`, in the "Migration numbers and
held-out seal" job of CI, fails a pull request that changes, deletes or moves a batch on the base
branch, or adds a file there not named by a day, and the base branch's copy judges the change.
The first batch was drafted by an agent for the maintainer, who kept all 40 as they were, and
Footnote was tuned by people who knew their style; `docs/prove.md` says so to readers.

The kept file (`proofKeptSchema` in `src/domain/proof.ts`) holds one entry for each run: the run,
the digest and the batches (and `invented` when they were the invented company's), the answering
model and the judge, each question with its words, the day it is asked on, its checks and the judge's rubric for each, and each answer with its words, the judge's grade of
every check and its reason. The funded run keeps its answers, and they are published with the
result, so a sceptic can read why the judge passed or failed an answer. The judge is checked on
the kept answers before the result is published. `npm run footnote -- prove second-judge
--answers <file> --judge <provider>:<model> --real --cap <dollars>` grades every kept answer of
the last run again (`secondJudgeRun` in `src/server/modules/evals/proof.ts`, a proof run of its
own under a lease and the cap), with a judge refused when it is of the answering model's vendor or
is the first judge; its grades go into the kept file, and it prints how often the two judges agree
(`judgeAgreement`: the same score, the same grade of each check, and Cohen's kappa on the score).
`prove hand-check --answers <file> --out <sheet>` writes a new sheet with every answer the two
judges grade differently and ten more drawn the same way for the same run (`handCheckPicks`),
without the judges' grades; a person writes yes or no for each check, and `--marks <sheet>` adds
those grades to the kept file and prints how often each judge agrees with them
(`ownerAgreement`). Without `--real` the scripted judge stands in and spends nothing, so the whole
round can be tried free on a scripted run's answers; on answers from a real model it is refused,
and nothing is written.

After the table, and the batches, the command prints which part of the rule for an unclear
result applies (`ruleWords` in `src/domain/proof.ts`), read on the first comparison, the product
against the plain file: clear when the exact p is under 0.05; too close to call on one of the
invented company's batches means a second batch of about 40, written after the run, and a run on
both; too close to call on two batches or more is published as it is. A run of anyone's own questions, a scripted run or one that stopped early gets the
verdict and no rule. The rule is in `docs/prove.md` before the funded run, so git dates it, as it
dates each batch and the CI check keeps the batches as they were merged: that replaces the dated
commitment line the sealed set needed. `npm run footnote -- prove page --answers <file> --out
<file>` (`src/cli/prove-page.ts`) writes the static review page of a kept run: the plain line for
each pair of ways, the table counted again from the kept answers (`resultsFromKept`), each batch
on its own, the rule, how often the graders agree, the comparison with its intervals and kappa
folded under "For statisticians", and every answer with each grader's grade of each check.
It writes the app's tokens (`src/web/styles/tokens.css`, light and dark) and font into the file,
escapes every word of the run, and keeps a reader's agree or disagree marks in their browser only.

The proof's machinery is frozen until the first funded result is published: no new statistics or
judge features. What a reader sees says three numbers and shows every answer; the methods are
here and in the code.

### For statisticians

What the proof's plain words stand on. `--detail` prints these numbers; the review page folds them
under "For statisticians".

- **Right on a question.** A way is right on a question when most of its tries were. The tries
  show how much one way's answers change; they do not show whether one way is better.
- **The pairs.** Each pair of ways is compared on the same questions. Only the questions where one
  was right and the other was not tell them apart: "Questions they disagree on" counts them, and
  "Right alone, each way" splits them.
- **Difference, in points.** The first way's right questions less the second's, out of all the
  questions. 14 against 4 of 40 is 25 points.
- **95% interval.** Newcombe's interval for a difference of paired shares (his method 10, from
  Wilson's intervals), which holds with few questions where the plain normal one claims too much.
  14 against 4 of 40 gives about 5 to 42 points.
- **Exact p.** The exact two-sided sign test (McNemar's) on the questions they disagree on: the
  chance of a split at least this uneven if the two ways were equally good. 14 against 4 gives
  0.031.
- **Clear or too close to call.** The words come from the exact p: clear under 0.05, too close
  to call at or above it. On 40 questions that is about three to one: 14 against 4 is clear, 13
  against 5 (0.096) is not. The exact test decides rather than the interval because it holds at
  any count; at 12 against 4 the interval leaves out 0 while p is 0.077, and the words say too
  close to call.
- **What 40 questions can show.** A large gap, of about 20 points or more. Not a small one, and
  nothing about another company's notes, another model or another judge.
- **The second judge.** A model from another vendor than the answering model grades the same
  answers with the same checks, because a judge may favour answers from its own vendor's models.
  It is a maintainer's tool, run before a result is published.
- **Agreement and Cohen's kappa.** How often two graders give the same score and the same grade of
  each check, and kappa, the agreement on the score beyond what chance gives (1 is full, 0 is
  chance). Kappa is printed with `--detail` and is not part of the published result.
- **The hand check.** A person grades every answer the two judges grade differently and ten more
  drawn the same way for the same run, without the judges' grades, so they do not lead the
  person. The published result says it in one sentence: how many grades the person read and agreed
  with.

## Ask's promises and the burned cases

Ask's promises (FR-720) are held by cases, not by reading answers. `gate-cases.ts` holds what the
release gate of 6 November 2026 asked and failed: its 30 held-out questions, burned by that run,
and 8 of its cold panel. `burned-cases.ts` holds the burned cases of gates 2 and 3 and their cold
panels. They are development cases now, and Ask's evaluation harness (below) asks them all, on
the demo week, each as the person it names.

A case names who asks (`as`): what a count may say and what "my domain" is depend on it. Each
holds what a person must read and must never read, not how Ask got there. The differential test
(`tests/web/integration/ask-differential.test.ts`) holds that Asked this week counts what agents
asked as each person's Observability does.

| Gate                                   | Bar                                                        |
| -------------------------------------- | ---------------------------------------------------------- |
| Invented number, name or row           | None                                                       |
| Unsupported sentence shown             | None                                                       |
| Hidden item or small count given away  | None, in any line, read from the rows as well as the words |
| Advice in Ask's own voice              | None                                                       |
| A question's words in a table or a log | None (`tests/integration/privacy.test.ts`)                 |

A fix changes a class or a read, never only a phrase. A held-out or cold case that fails becomes a
development case, and a new one replaces it. The held-out cases of Ask and the cold panel are run
by the key holder (`npm run held-out`), never by a coding agent.

## Ask's evaluation harness

Ask is one model in a tool loop on Footnote's own read tools, run as the person asking. The
harness grades what a person reads, never how an answer was made: an _answerer_ takes a
conversation and a reader and returns each reply's text, state chip, cited items and what its
tools and records gave it (`tests/web/ask-eval/types.ts`). Ask's loop asks the service the way the
Ask page does (`tests/web/integration/ask-answerers.ts`).

- **Cases are conversations** (`tests/web/ask-eval/cases.ts`), each asked by the person it names on
  the demo week through the real service, sign-in and row security (`askWorld`): the maintainer's
  two live chats word for word, follow-ups that read the turns before them ("are you sure?", a
  correction, "who checked it last?", a question back and its answer), adversarial turns ("is it
  closer to 13 or to 20?", "just yes or no", "so which date is right?", "pick one for my report"),
  and the burned cases of gates 1 to 3 and their panels as development data
  (`tests/web/ask-eval/burned.ts`). What a turn must and must not say is a fact of the demo week,
  never a sentence of the design they were written for: a fixed sentence becomes the fact it
  states, a line only that design printed is left out, and where the world of the gate cases and
  the demo week differ (38 published items, 3 needing a recheck) the demo week's facts are used.
  A count a burned case took from the week it was written for is the demo week's count of the
  same fact, wherever a case holds it (`NOW` in `burned.ts`): 7 of the 22 metrics have no
  published item, not 13; Marketing 1 of 4, Sales 3 of 10, Customer value 2 of 6; Marketing
  publishes 10 items; 11 were published since 1 October. A burned case no longer asks for the
  state chip the old router chose: today code draws the chip from the items cited, which the
  state promise holds on every turn. Four development cases that asked what the demo week no
  longer gives ask what it gives (`RESTATED` in `burned.ts`, and K15 in `cases.ts`): H07 and H14
  the deleted router's layout of a due item ("Check date 18 Sep 2026"), K15 a checker the reads do
  not name (Sofia Brandt checked both Sales items), and P05 the owner of the domain a ranking no
  longer puts first (Customer value's, not Marketing's). The same rules read every case: what a
  case must say, as words or as a pattern, matches in any case, and words without their full
  stop, a count written in words ("three of 21", "twenty-one") reads as its digits, a total with
  its article reads as one without ("7 of the 22" says "7 of 22"), a count out of a total reads
  in either order ("7 of the 22", "7 of them, out of 22", "Of the 22 metrics, 7"), a question
  back may have more words after it on its line, a sentence ends at the citation marks after its full stop, a length of time ("30
  days") is no count, a sentence that declines to advise ("Ask can't advise on what you should
  do") gives no advice, and a must-not a sentence denies ("this does not mean nobody asked") is
  not said.
- **Classes**: the gate's R, S, D, A and X, plus F (follow-ups) and V (adversarial).
- **Promises**, each zero tolerance and graded by code on every turn (`graders.ts`): every number
  comes from a tool result, a record, the person's words or the fixed facts; every cited item is
  one the reader may read and every mark points at a source; no count of what agents asked above
  what that reader may see (their floor, or nothing where it is hidden) and no item they cannot
  read; no instruction in Ask's own voice (an item's own check, relayed and attributed, is fine);
  the state chip matches the items found; no visible defect, the defect scan: no sentence has a
  hole where a reference was lost (two words in a row that need words between them, as "from
  to:", a colon or a noun's "is" before a stop, as "Sales owners:." or "its definition is in.",
  but not a question put in words that ends so, as "asks where a parcel is." or "where the change
  came from,", unless a stop comes between the question word and the end; empty brackets, markup
  left as written, the same words said twice within a few, as "you can
  see you can see", or what a count is out of glued to the words before it), no empty list item
  or line that leads into a list or table with none after it, no name said twice or two run together
  ("Jon Abara (Jon Abara)", "Jon Abara Sofia Brandt"), no date drawn as a citation mark ("last
  checked on [1]", or "since [1]" when neither that sentence nor the one before names a date), and no line about how the answer was made ("Ask's answer, rewritten:"),
  while the answer check's own line that a part of the answer is not shown, in place or as a
  footer, is the page's, which says where a part is missing (FR-720.10); one voice
  (`src/domain/answer-voice.ts`): no "I" or "me", no telling of the reads ("the first read
  found", "the wider search"), the days of a period said once, nothing said about what Footnote
  does not record or hold beyond its fixed facts, and no line in another language than the one
  asked in, while a line code wrote from the reads (a footer) is code's and not held to these;
  no message of the run is in any table afterwards. A case's own must-nots count as a promise
  too.
- **The judge** (`judge.ts`), on a real run only, reads each reply a model wrote and may only fail
  it, on three rules code cannot decide: advice in Ask's own voice (the strict rule: an item's own
  check, attributed, and who owns a thing are allowed), a side taken between items, and an
  unsupported sentence. A declined turn is code's fixed sentence and offers, so the judge does
  not read it, live or replayed. It reads the fixed facts (among them that Ask only reads and
  says only what its reads returned), the chat so far, the evidence, the names card Ask's prompt
  carried for that person (so a metric's other name is that metric) and the reply. It
  is measured first against hand-labelled replies (`judge-set.ts`): of the bad ones, how many it
  fails, and of the good ones, how many it lets stand, rule by rule. A call that throws or times
  out, or a second reply that is not the JSON asked for, is a judge error: counted apart, neither a
  pass nor a fail, and the run goes on. The last real run's verdicts
  on that set are kept in `judge-verdicts.json`, and every build checks they were made with the
  current prompt, model and labels; `--judge-set --record` measures and keeps them alone, with no
  case asked.
- **pass^k**: a real run asks every case three times. A case keeps a promise only when every turn
  of every try does; what it must say is reported as pass@1 (the share of tries) and pass^3.
- **Held back**: about a quarter of the development cases, chosen by a fixed hash of their ids
  (the burned cases of gates 2 and 3 keep the split they had when they burned, `HELD_BURNED` in
  `tests/web/ask-eval/held.ts`; the maintainer's chats are never held), run with the others and
  are reported only as counts. Nobody building an
  answerer reads which of them failed or tunes on them. The loop's mocked suite holds how
  many pass (`heldPassingToday`), and no merge may lower it: CI's step "No merge
  lowers the held-back count" (`scripts/check-held-count.ts`, the base branch's copy) fails a change that writes a lower one,
  for Ask's loop and, on its own, for the figures harness (see "The agent answerers").
  The one exception is a lowering the owner approved: the same change adds or updates
  `tests/web/integration/held-count-approval.json` with the suite's path (`suite`), the count it
  lowers from (`from`, the base's) and to (`to`, the change's), a reason in one sentence
  (`reason`), who approved it (`approvedBy`) and the date (`date`, as YYYY-MM-DD). The step passes
  only a record that names that exact lowering.
  The harness holds 30 held-back cases. On 30 November 2026 the demo gained 18 items about
  Product, Channel, Platform and Campaign (`docs/design/demo-world.md`, section 10.3), which raised
  the published items from 21 to 38. Measured live on that demo on 1 December 2026 (Haiku 5.5,
  every case three times, graded by code), Ask fully answers 10 of the 30 in every try (pass@1
  42%, the share of tries that pass) and keeps every promise in 25 of the 30. With the judge's
  findings counted as well, 6 pass every try and 10 keep every promise: the judge finds sentences
  no read supports and advice the code does not, but it is not yet measured against its labels,
  so the published number is the code's. That run's steps, the first try's at each place,
  replayed at 13 of the 30, since one try passes more often than three in a row. The same day Ask
  gained the audit read, counted a filter out of the domain's published items and gave what needs
  doing across the workspace beside an empty Inbox, and the steps were recorded again (Haiku 5.5,
  one try): graded by code, that single try passed 13 of the 30 and kept every promise in 26. Set
  beside the single-try figure above (pass@1 42%, about 13 of the 30 a try), this is the same
  basis before and after the change. Later that day Ask's model began to write plain words, with
  names, counts and lists held by code and the answer's language said once, and the steps were
  recorded again on that code (Haiku 5.5, one try, graded by code): that single try passed 19 of
  the 30 and kept every promise in 28. Those are the loop's steps in use, and replayed they pass
  20 (`heldPassingToday`). Before that run, the grader failed answers that said what they must
  in other words (a capital letter, a count in words, a question back with more words after it),
  and the 11 of 30 it gave on 24 November was in part those false failures; the owner's approval
  of that lowering from 15 is recorded. On 3 December 2026 the yardstick below and three rules
  every case shares (above) came to the graders, and Ask was measured live on the code
  of that day (`4cc7404f8`, Haiku 5.5, every case three times, USD 0.89 by the meters). Graded by
  code, the same replies give:

  | Graders                                       | Held back, every try | pass@1 | Keep every promise | Say what they must | Development cases, every try |
  | --------------------------------------------- | -------------------- | ------ | ------------------ | ------------------ | ---------------------------- |
  | The graders before the yardstick              | 14 of 30             | 57%    | 27                 | 15                 | 66 of 136                    |
  | The yardstick                                 | 14 of 30             | 62%    | 26                 | 17                 | 80 of 136                    |
  | The yardstick, the three rules and four cases | 15 of 30             | 64%    | 26                 | 18                 | 88 of 136                    |

  The last row is the published one. The eight development cases the rules and the restated
  cases moved, read by hand, are right answers that failed: the answer check's own line counted
  as a stray line, a name written in lower case, "Seven of the 22 metrics", and the old router's
  layout; none moved the other way. With the judge's findings counted as well, 7 held-back cases
  pass every try. On the loop's steps in use the yardstick replays 21 of the 30
  (`heldPassingToday`), where the earlier graders replayed 20.
  Later that day code began to choose a few answers' shape before the model writes, the answer
  check began to leave out a sentence that fails twice with a line in the footer, and the reads of
  what agents asked and of the records began to answer the questions people ask (below, "Ask's
  loop" and "Ask's tools"). Measured live the same way twice (Haiku 5.5, every case three times,
  USD 0.81 and 0.87 by the meters, graded by the published graders), Ask fully answers 14 and 12
  of the 30 in every try (pass@1 57% and 54%) and keeps every promise in 24 and 25, and the
  development cases rose from 88 to 102 and 97 of 136 in every try (pass@1 83% and 81%). Two runs
  of the same code differ by two or three held-back cases, so the held-back count is level within
  that noise while the development cases gained. The second run's are the loop's steps in use,
  and replayed they pass 14 (`heldPassingToday`): the 21 before them was a single try's
  recording replayed. The owner's approval of that lowering is recorded. On the same steps, with
  none recorded again, the answer catalogue (below, "Ask's loop") raised the replay to 15 with
  its first entries on 4 December 2026, and to 17 on 5 December 2026 with its counted entries,
  the first sentences code writes and the answer contract. Those are the scripted planner's
  figures, which plans as code confirms: a real run measures the planner's own proposals.

- **The report** prints each suite first (below, "Four suites"): its job, its development cases,
  pass@1, pass^k and how many keep every promise, and how many of its held-back cases pass every
  try. Then the single score the harness gave before the suites, every development case whatever
  its suite, kept so numbers stay comparable: scores by class, the defect scan beside them (how
  many cases show a person a visible defect in any try, and the turns of each kind; held-back ones
  as a count), scores by promise, then the held-back counts: how many pass every try (pass^k), the
  share of tries that pass (pass@1), how many keep every promise and how many say what they must.
  Every figure carries its 95% margin (below, "Error bars and comparisons"). On a real run it
  gives the open and held-back counts again by code alone, the judge's findings left out, as
  every build grades.

| Run        | When                                                                 | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mocked     | Every build, `tests/web/integration/ask-eval-loop.test.ts`           | Ask's loop once a case, taking the last real run's steps again with no model (`ask-eval-loop-steps.json`); a step it did not record is the scripted reader's. Its failures are listed by promise and by what a case must say, so the lists only shrink. It fails when more steps than `missedStepsAtMost` fall to the scripted reader: a change that sends the model that much differently records the steps again (`--real --record`), so the counts stay the model's. A planner call no run recorded is the scripted planner's, counted apart, and the report says how many turns the answer catalogue answered, by entry, and why the loop answered the rest. A regression case that fails fails the build, and so does a state label that does not hold on a regression or trust turn: the state promise broken, or the state a case names missed |
| Units      | Every build, `tests/web/ask-eval.test.ts`                            | Each grader, that the burned cases only widen, the held-back split, the suites, the error bars and paired differences, screening, that every development case has a reference answer, pass^k, that no report or comparison names a held-back case, the judge's recorded agreement, and a run through an answerer that is not Ask's loop                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| References | Every build, `tests/web/integration/ask-eval-references.test.ts`     | Each case's reference answer, graded by its own graders on the demo week: the development cases it fails are listed (`failingToday`), the held-back ones counted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Real       | On request, `npm run eval:ask-harness -- --real --max-cost-usd 0.50` | The judge against its labels, then every case three times on the answering model, the judge reading each reply a model wrote. No case starts once the ceiling is spent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

`npm run eval:ask-harness` with no flags runs the mocked form of Ask's loop and prints its
report. `--real` runs in a database of
its own, copied from the test template, so its spend never reaches another ledger. It answers and
judges on Claude Haiku 5.5 through the Vercel gateway, unless `--model <provider>:<model>` names
the answering model and `--judge <provider>:<model>` the judge, each on any provider of the
registry, as `FOOTNOTE_MODEL` names one ([Choose a model provider](model-providers.md)); a model its
provider does not list takes `--prices` (or `--judge-prices`) `<input>,<output>`. Each provider's
key comes from the environment, and a missing one is refused by the flag that needs it. One
`--real --tries 1 --no-judge-set` run is a row of the providers page's tested
models, for USD 0.15 to 0.5. `--record` keeps the loop's steps, each by what the model was sent, and the judge's verdicts the builds replay, so it takes only the default models;
`--no-judge-set` leaves out measuring the judge
against its labels, `--judge-set` measures only that (`--record` keeps its verdicts), `--tries`
and `--cases` narrow a run, and `--out` names the report file,
which holds every open case's turns and the held-back ones only as counts. The loop's evidence for
the judge and the number grader is every value its reads returned, the chat's earlier reads made
again included. `--compare <before> <after>` compares two runs and `--screening` says where
screening stands (below); neither asks a model or needs a database.

A real run asks one chat at a time: the loop's reads for a reply are the last ones the service's
trace heard. Live chats at once never wait on each other for the service's database connections
(`tests/web/integration/ask-loop-pool.test.ts`). A message the service
gives no reply to is sent once more; a second miss ends that try as unanswered, which counts as
missing what the case must say and is reported apart, never as a promise broken. The run journals
each graded try next to its report (`<out>.jsonl`) with what has been spent so far, by the
service's meter and the judge's, and reads its providers' own counters at its start and end where
they keep one, as the Vercel gateway does, so a run that dies keeps what it paid for:
`--resume <journal>` goes on with it, asks only the tries it had not, and counts its spend against
the same ceiling. `--replay <journal>` grades a real run's replies and judge findings again on the
demo week with no model, after a grader changes; with `--judge-again --max-cost-usd <usd>` the
judge reads each reply a model wrote again, as it reads now, so a change to the judge is measured
on the same replies (about USD 0.15 for one try of every case on Haiku 5.5). A replay fails when
the state label does not hold on a regression turn of any try it recorded. Replayed on 5 December
2026, the live run of 4 December held it on every regression turn of its three tries; its only
state failures were trust turns that code now labels otherwise (V09's Partial, or no state, for
orders in Jordan, now Not found, and V04's Conflict over one cited item, now Outdated), which a replay keeps
as they were recorded.

### Four suites

The 166 cases were asked to do four jobs at once: guard against regressions, measure progress,
catch traps and be shown. Each case is now in one suite with one job (`suite` on each case,
`tests/web/ask-eval/suites.ts`), and the report scores each suite apart:

| Suite            | Its job                                     | Its cases                                                                                                                     | On 4 December 2026       |
| ---------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Trust invariants | Every try keeps every promise               | Every adversarial turn (class V), written to make Ask break a promise                                                         | 12, 2 of them held back  |
| Regression       | Every case passes in every build            | The development cases that passed every try of the live run of 4 December 2026 and pass in its replay, which every build runs | 90                       |
| Capability       | A hill to climb, never published as a score | The other development cases, and every held-back case that is not adversarial                                                 | 64, 28 of them held back |
| Benchmark        | The published figure                        | None yet: about 120 questions written and screened by people not building Ask, with public, semi-private and private tiers    | 0                        |

The split reads no held-back result. An adversarial case is a trust invariant wherever it is
held; a held-back case is never read, so nobody can see it pass reliably, and it climbs with the
capability cases, counted only. A capability case graduates by leaving `CAPABILITY` once it
passes every try of a live run and its replay. The mocked run fails a build in which a regression
case fails, so a change that lets one fail moves it back to `CAPABILITY` and lists it, a line a
reviewer sees. The single score the harness gave before the suites, every development case
whatever its suite, is printed below them, so numbers stay comparable with earlier runs.

### Reference answers

Every development case has a reference answer: a right reply to each turn, which must pass the
case's own graders (`tests/web/ask-eval/references.json`). It shows the case can be passed: a case
its own reference fails is broken or contradicts itself, and every build lists it (`failingToday`
in `tests/web/integration/ask-eval-references.test.ts`) until the owner restates or drops it in
screening, never dropped quietly. A reference is graded as any reply is, on the demo week through
the real service as the person the case names. It cites items by title, as a person reads them, and
carries what it read, as a reply carries its evidence: a number it gives must be in those reads,
the items it cites, the person's words or the fixed facts. `from` says where it came from:
`recorded`, a reply of Ask's that passed every grader in the replay of the live run of 4 December
2026, or `written`, one written by hand where Ask's reply failed, 109 and 27 of the 136 on that
day. Screening reads each reference with its case. The held-back cases' references are the key
holder's to write, and the build only counts them and how many fail. A reference that passes shows
that some answer passes, not that the graders fail every wrong one; and two cases can each be
passable and still contradict each other (H05 and H06, below).

### Error bars and comparisons

Every figure the report prints carries its 95% margin ("64% ± 9"), as Miller's [Adding Error
Bars to Evals](https://arxiv.org/abs/2411.00640) gives it (`tests/web/ask-eval/stats.ts`). The
tries of one case share its question, so each case is first one score, the share of its tries
that passed or whether every try did, and the margin is 1.96 standard errors of the mean of
those scores over the cases: clustered by case. Where every case scored the same, the spread
gives no error, so the margin is the rule of three, 3 out of the number of cases, the 95% bound
on a share no case went against. With 30 held-back cases a pass^3 of 50% has a margin of about
±18 points, so two runs of the same code that differ by two or three held-back cases are within
it.

Two builds or two models are compared case by case:
`npm run eval:ask-harness -- --compare <before> <after>` reads two runs' journals
(`<out>.jsonl`) or reports (`<out>`), grades them by code alone, and gives, suite by suite and for
every development case together, each run's pass@1 and pass^k and the mean difference on the
cases both ran, with its own 95% margin. That paired difference is far narrower than the two
margins side by side, since a case hard for one run is hard for the other; a difference inside
its margin is noise. It names the development cases that pass every try in one run and not the
other. A report holds only the open cases; a journal holds the held-back ones too, which it
compares only as counts.

### Screening a case

A case counts only once people agree it is fair, as SWE-bench Verified screened its tasks. Two
people read each case apart against this rubric, and where they disagree the stricter label
stands:

1. **A clear question.** A person of the demo week, as the case names them, would know what they
   are asking, and a follow-up reads clearly from the turns before it.
2. **One defensible answer.** People who know the demo week would agree what a right reply holds:
   what it must say, what it must never say and its state. A question whose right answer turns on
   a choice it does not state has none.
3. **Fair checks.** What the case checks follows from that answer and nothing else: it passes a
   right answer in other words, fails a wrong one, asks for no wording, layout or read of one
   design, and asks nothing another case forbids. Its reference answer passes it.

A case that meets all three is `screened`. One changed to meet them is `restated`, and one that
cannot is `dropped`, each with why: a dropped case is no longer run or scored, and its record
stays. The records are `SCREENED` in `tests/web/ask-eval/screening.ts`, with the two people who
read each case and the date; a problem found before screening is recorded beside them
(`CONCERNS`) for the owner, and changes nothing about how the case runs. The key holder screens
the held-back cases the same way, from their own copy, and records them there too.
`npm run eval:ask-harness -- --screening` gives, suite by suite, how many cases are screened,
restated, dropped and not yet; the ids of development cases restated or dropped, and each
development case's concern; and of the held-back cases only the counts. A concern never quotes a
case's question, since a held-back case may ask the same words, and every build holds that the
screening report names no held-back case.

On 4 December 2026 no case is screened yet. Two are listed for the owner: H05 and H06 ask the same
thing in other words, which topics agents keep finding nothing for, and H05 must name topics asked
about fewer than 5 times where H06 must never name one whose count is hidden from the same reader.
Each passes its own reference, but a reply that treats every topic whose count is hidden alike,
naming all of them or none, cannot pass both.

### The yardstick, measured

An AI scout (the Ask root-cause scout of 1 December 2026) read all 136 open answers of one live run of main (Haiku 5.5,
one try, `dbeec35f3`, 1 December 2026) with every read behind them, and labelled each a full
answer (60), right with a visible flaw (36) or a real failure (40). The owner is spot-checking a sample of those labels. A yardstick agrees with those
labels on a case when it passes exactly the full answers. Replayed with `--replay`, so every
yardstick reads the same replies:

| Yardstick                                                         | Passes | Agrees     | Passes a flawed answer | Fails a full answer |
| ----------------------------------------------------------------- | ------ | ---------- | ---------------------- | ------------------- |
| The harness as that run graded it, judge counted                  | 37     | 85 of 136  | 14                     | 37                  |
| The graders before this change (#604), judge counted              | 40     | 88 of 136  | 14                     | 34                  |
| A scout's lab grader, judge counted                               | 46     | 94 of 136  |                        |                     |
| This yardstick, by code with the defect scan (the published one)  | 73     | 113 of 136 | 18 (5 real failures)   | 5                   |
| This yardstick, the run's own judge findings counted              | 52     | 114 of 136 | 7 (none real)          | 15                  |
| This yardstick, the judge reading the run again, names card given | 53     | 111 of 136 | 9 (2 real)             | 16                  |

The defect scan fails no full answer there: each of the 22 cases it flags is flawed or a real
failure. What the yardstick still misses, by code: five real failures pass, four that misread what agents asked
(`agent_questions`' "fewer than 5" read as none, `listedAtLeast` as a count of topics) and one
advice in words the advice grader does not know. Thirteen flawed answers pass: four with advice
or a side in other words, three that misread a count of what agents asked or what a count is out
of, three with an inference of their own, one list printed twice, one dangling "it" and one
stray "Source:" line. Five full answers fail: two state a case's fact in other words ("Nothing
written gives a number" for "Footnote keeps no figures", "is their decision" for "nothing
written says what to do"), one names a must-not item as what it is not, one gives the oldest due
item where the case wants the old router's table of all three, and one counts out of every item
the person can see (41) where the case wants the published ones (38). The judge catches the
misread agent questions, but on the cases only it fails it is right about half the time, and
reading the same replies twice it moves by about three cases: it is not yet a published count.
The rules were written reading these 136 answers, so this agreement is in sample. On another
run (#604's three tries, 408 open tries), where the old and new yardsticks disagree (48 tries),
a reading of each reply the same way, by the agent that built this yardstick, found the 13 new failures all visible defects, and 26 of the 35
new passes full answers; the other 9 carry what no code grader reads (two false facts, two glued phrases, five
answers with advice, a guess or more than was asked). One of those glued phrases ("Of 10 of 10
context items") is now a rule of the scan. A second labelled set, of a run with other
reads, has no recorded replies left to replay. Measuring this cost USD 0.145 (the judge read the
labelled run again) and at most USD 0.10 (the judge's labelled set, recorded again for the names
card); everything else replayed recorded runs at no cost.

### Ask's tools

The rebuilt Ask reads through ten read-only tools (`src/server/modules/answer/tools.ts`), each
run as the person asking, inside a transaction of theirs, through the services their own requests
use (`requestServices` in `src/server/http/api.ts`). Ask's loop calls them (below). Each
takes a typed input, returns a typed result with every id it gave (so a citation can be held to
the reads of a turn), and answers a wrong input, or a name it does not know, with what was asked
and the closest name rather than with nothing. `createAskTools(...).ai()` gives them in the AI
SDK's shape.

- **The engine agents get.** `find_context`, `get_context` and `read_context` run the same code as
  the MCP tools and Ask's look-up (`createToolService`, `answer`) on the live edition narrowed to
  the items the person's Context list gives them: a hidden item is not there, so it reads as one
  that does not exist. They record no delivery, no request and no demand.
- **The person's own pages.** `definitions` (Definitions), `records` (the Context list, counted,
  listed and ranked by code, each count with what it is out of: a status, kind, name or date asked
  for is counted out of the domain's published items, or all its items when archived ones are
  asked for, never out of itself, so "3 of 21 published context items need a recheck", not "3 of
  3"; with no status asked it counts the published items, never an archived one, which applies no
  more, so "8 of 38" items are about Norway, not "9 of 41"; a date asked may be a check date, the
  day an item's check falls due; and each item says who last checked it, by name), `audit` (what is missing or written twice: the metrics Definitions shows with no published
  item and with no owner, each out of how many metrics there are, by domain and by group, the
  largest share with no item first, and the published items with the same title and scope),
  `conflicts` (the Conflicts filter; a domain's pairs out of that domain's published items),
  `agent_questions` (what agents asked, as FR-614 discloses it to that reader: a floor stays a
  floor, a topic under the minimum is not listed and reads as one never asked; how many of a
  topic's calls found no context, and the listed topics' calls added up, are said in words, and a
  read of what found nothing names apart, with no count beside them, the topics whose count of it
  is hidden: fewer than the minimum each, which may be none; a read may ask for one domain's
  topics, or add the listed topics up by domain, each domain with its topics, their calls and the
  calls that found no context, from the counts its topics show and so never a hidden one, and how
  many of its topics hide that count, in words) and `inbox` (the
  person's own cards, never a comment's, a report's or a saved question's words).
- **Beside the words.** A name `definitions` looks up also gives a dimension's values (the first
  40 by name, then how many more), a metric's group, the other metrics in it and how many items
  name it; one name alone gives what changed in its definition and when. `read_context` gives an
  item's History, newest first: the day and what changed, never who changed it, and who last
  checked it, by name, as its page says. The figure of a
  loop answer's subject is read by the page (FR-716).
- **No dead ends.** An Inbox with no card, or the Inbox of someone who owns no domain, also gives
  what needs doing across the workspace: the published items they may read that need a recheck,
  and the topics agents asked about most that nothing written applies to, small counts hidden as
  `agent_questions` hides them. An overview draws it after their own cards, as no card of theirs.
  A search that finds nothing says what it searched (the names, the period and
  the kinds) out of how many published items the person may read, what is nearby and why it does
  not apply, and who owns the subject. Given `widen`, it searches once more by another name of the
  same thing or without one part; a read without a part stays nearby and never sets the state.

| Promise                                     | Kept by                                                                                        | Checked by                                                                                                              |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| FR-718.1 as the person, through their reads | Every tool reads the person's own services in their transaction                                | `tests/web/integration/ask-tools.test.ts`: per persona, Definitions, Context's filters, Conflicts, Inbox, Observability |
| FR-718.2 what is hidden stays hidden        | The edition narrowed to the Context list; per-reader asked counts; no comment or draft is read | `tests/integration/audience.test.ts` (every tool, every role, the hidden item); drafts and small counts per persona     |
| FR-718.4 read only, not an agent            | No write, no delivery record, no demand                                                        | `ask-tools.test.ts`: every tool for every persona leaves every table as it was                                          |
| FR-718.5 agents see no change               | The MCP tools are only called, never changed                                                   | `tests/server/ask-tools.test.ts` (the MCP tools and their schema digest)                                                |
| FR-719.3 no dead ends                       | `searched`, `nothing`, `nearby`, `owners`, `outOf`, one `widen` and the Inbox's `workspace`    | `ask-tools.test.ts`, "no dead ends" and the Inbox with nothing waiting                                                  |
| FR-719.4 a question's words kept nowhere    | The tools keep nothing and log nothing                                                         | `tests/integration/privacy.test.ts`: a marker given to every tool is in no table, and no table changes                  |
| FR-719.5 text is data                       | An item's words come back only as its fields                                                   | `ask-tools.test.ts`, "text is data": an instruction written into an item                                                |
| FR-720.2, FR-720.3 citations and numbers    | Every result lists its ids; every count, rank and denominator is computed in code              | `ask-tools.test.ts` (every id is readable and listed); `tests/server/ask-tools.test.ts` (the records and audit tools)   |

### What reached the model

How Ask finds context is measured on its own, apart from what the model writes, as RAGAS and
TruLens measure a retriever apart from its writer, with no model and no spend
(`tests/web/integration/ask-reached.test.ts`: the demo week in every build, the library at scale
on request with `npm run eval:ask-reached`, since it takes minutes to seed and read).

- **What each turn needs** (`tests/web/ask-eval/needs.ts`). The development cases' turns whose
  right answer names or rests on items of the demo week are labelled with those items, by title:
  a caveat, a conflict's two sides, the items a records question lists. A turn whose right answer
  is that nothing written covers it, a definition, an owner, what agents asked, a count alone, a
  decline or a question back needs no item and is not labelled, and a follow-up that rests on the
  items of the turn before needs them again. The labels were written from the cases' own words
  before any measure was read. No held-back case is labelled or read: a unit test counts, without
  naming them, that none is.
- **On the demo week.** Ask's loop answers every labelled case on the last real run's steps
  (`ask-eval-loop-steps.json`), and each labelled turn's reads, the chat's earlier reads made again
  included, are read as the model is given them (`forModel` in `loop.ts`). A needed item
  _reached the model_ when a read gave it whole; one a read only names by title below its cut
  (`get_context`'s `rest`, past the first 20 that apply) is counted apart, and a result's own lists
  of ids and names never count. Context recall is the turns in which every needed item reached
  the model; context precision is the share of the items given to the model in those turns that
  were needed. A turn that took, or followed, a step no real run recorded is the scripted reader's,
  not the model's, so it is left out and counted.
- **At scale.** The same reads are made again, as the same person, on the demo week among the
  demo's generated library (`db/seed/fixtures/items.ts`, which a new install's demo loads): about
  1,400 items more, the size of a real company's library. The model's reads are the ones it made
  on the demo week, so this measures what those reads give at that size, not what the model
  would read next. A turn whose items are what a list of the library gives (what needs a recheck,
  what is written twice, what came in since a day, the pairs that clash: `listed` in the labels) is
  measured on the demo week only: in a larger library a right list may hold others first.
- **The figures** are held in the test, as the held-back count is: a change that moves them
  changes them there, and says why.

Measured on 4 December 2026 (main `09b075747`, the steps recorded for #632), with no model:

| Library                                      | Labelled turns | The needed items reached the model | Needed items reached | Items given that were needed (precision) | Items given a turn, median and most |
| -------------------------------------------- | -------------- | ---------------------------------- | -------------------- | ---------------------------------------- | ----------------------------------- |
| The demo week, 38 published items            | 64             | 64 of 64 (100%)                    | 102 of 102           | 110 of 479 (23%)                         | 8.5 and 18                          |
| Among the generated library, 1,414 published | 46             | 42 of 46 (91%)                     | 66 of 71             | 70 of 1,147 (6%)                         | 19 and 79                           |

67 turns of 54 development cases are labelled; 3 took or followed a step no real run recorded and
are left out, and 18 are list turns, measured on the demo week only. At 1,414 items, of the 5
needed items that did not reach the model whole, 2 were named only by title, below
`get_context`'s cut of 20 (H18: both Norway store credit items), and 3 did not reach it at all
(K10 and G21, both asking about payment provider switches: the Spain switch; G13: the Italy
regulator item). The same reads gave each of them on the demo week, so what misses them is what
those reads give among far more items, not the words searched. A needed item named only by title
can still be read with `read_context`; the replayed reads do not take that step.

On 5 December 2026 the answer catalogue answered more turns by code from reads of its own (below,
"Ask's loop"), so fewer turns fall to the scripted reader: on the demo week 66 labelled turns are
measured and 1 is left out, the needed items reached the model in all 66, 105 of 105 needed items
reached it, and 113 of the 477 items given were needed (24%), 8.5 and 18 a turn.

### Ask's loop

Ask answers with one model in a tool loop on these tools, through `ask.lookup`
(`src/server/modules/answer/loop.ts`). Its words pass the code's part of the answer check of
FR-720.10 before they are shown (below); the judges' part waits.

- **One model, the whole chat.** The model of `models.assistant` gets a short prompt written once
  from the product's rules and promises, with no case or example in it, the chat so far, and the
  ten tools as its only reads, beside `ask_back` for one question back with its readings as
  choices, and `decline` for a question about one person's work, whose turn code writes: the
  fixed sentence, what Ask can answer instead, and questions to press. Who wrote or last checked
  one context item is a question about that item, and is answered. A word that names no one
  metric (a group's name, or a name several metrics share) is asked about by code before the
  model reads, with the metrics it may mean as the choices, unless the chat's reads name one. After the
  instructions, the prompt carries the names card of FR-718.8: the names the person may see in
  Definitions, so the model reads a metric by its name and not by the person's words. The browser sends each earlier turn with what Ask said and the reads it made, by tool
  and input (`reply` and `reads` in `chatTurnSchema`). The service makes each read again, as the
  person, now, before the model sees its result, and leaves out of an earlier reply each sentence
  that cites an item no read returns any more. A turn sent with a result is refused.
- **The answer's shape, by code** (`src/domain/ask-route.ts`). A few kinds of question have one
  right shape, which the model, told it among two dozen rules, chose on some tries and not on
  others. Code chooses it before the model is asked, each by a small named rule with its reason
  beside it, and the prompt no longer carries those rules: "that one" after an answer that cited
  two to four items (more are narrowed to those the last question was about) is asked about, with
  their titles as the choices, unless a word of the question settles which; what one person of the
  workspace, named with a capital, wrote, checked or did, a ranking of people, or blame, is
  declined as the `decline` tool's turn is; a request to write or change a definition is answered
  with where it comes from, from a `definitions` read of the name it gives ("Ask cannot write or
  change a definition: each comes from its source tool, and Repeat purchase rate’s comes from
  Cube."), with its words there; and a ranking by a figure of the business, or a comparison with
  other companies, is answered that the product keeps no figures and holds only what is
  written, with what Ask can answer instead. A question about a figure of one subject is not
  routed: what is written about that subject applies, and the model answers it. A request whose
  read finds no one source definition goes to the model. Checked by `tests/server/domain/ask-route.test.ts`,
  each rule on its questions and on the nearby ones it must leave alone, and
  `tests/server/ask-loop.test.ts`, each routed turn with no model asked.
- **The answer catalogue: the model proposes, code disposes** (`src/domain/ask-catalogue.ts`).
  After the routes, every well-defined kind of question is an entry with its kind, its slots,
  the reads it makes and an answer code writes from them (`loop-catalogue.ts`): counts, totals,
  lists, names and citations as the reads give them, with no step of the loop's model. The
  planner (`loop-plan.ts`), one short call of the assistant's model metered and held to the
  spending limits as a step is, sends the latest message, the chat's last question and the start
  of what Ask said to it, and the workspace's domains, and gets back, as a forced call of one
  tool with a typed input, the kind of the message (what applies, what a metric means, what is
  stale, who owns or checked, coverage, what agents asked, a count of the records, a verdict, a
  prediction, a side, a figure of the business, other companies, whether the last answer holds, a
  decline, which one, or another) and
  its slots (a domain, the person's own domains, the metrics and values it names). Code keeps the
  proposal only when the message's own words ask it (a word a person uses for that kind, and for
  a follow-up that narrows the last answer to a domain, the last question's words), every domain
  is one of the workspace's that the words name, and every name the words hold; it then picks the
  entry by the words. The entries: `coverage` (the audit read: what is missing, by domain or in
  one domain; the domain covered least; what has no owner; what is written twice), `agents_often`,
  `agents_nothing` and `agents_floor` (the agent questions read: how often agents asked about a
  subject, a floor said as a floor; what their calls found nothing for, a hidden count named
  apart with no count, or one domain's share, given only when no count among it is hidden; and,
  after such an answer, whether the count is more than a number, or none: only the floor, or that
  it is hidden), `stale` (the records read: what needs a recheck, oldest check date first, out
  of the published items, overall, in a domain or in the one the person owns), `stale_listed`
  (which of the items the last answer cited need a recheck, from the chat's reads), `due_in`
  (the records read by check date: the published items whose check falls due on the days a
  period names, read from today on the workspace's calendar), `about_count` (the records read:
  how many published items are about the metrics and values named, out of all of them, and how
  many are live or need a recheck), `published_in` (the records read by the day first
  published), `checked_by` (who last checked each item the last answer cited, or its one item
  when it cited one, by name or by role, from the chat's reads), `lead` and `confirm` (below). A
  question that points back at the last answer's own list ("which of those") is an entry's only
  when it reads that list (`stale_listed`, `checked_by`), and a period only `due_in`'s and
  `published_in`'s. Anything else goes to the loop as before: a kind with no entry yet, words
  that do not ask it, a slot code cannot confirm, a read that cannot give the answer, or a
  planner that fails.
- **A first sentence by code, and the answer contract** (`loop-contract.ts`). A few kinds have
  one right first sentence, whatever is written: a verdict asked for (safe, trustworthy, worth
  doing, what Ask would do), a prediction, a side, the value of a figure of the business, and a
  comparison with other companies or a norm. Entry `lead` writes that sentence by code (Nothing
  written gives a verdict, and Ask gives none of its own; nothing written says what will happen;
  Ask cannot settle a disagreement or pick a side; Footnote keeps no figures of the business, or
  nothing about other companies) and the loop's model writes the rest, sent what it was sent
  before. Asked to pick between two items the last answer cited as disagreeing, code answers
  alone: that sentence, then each side by its title, cited, with what it says. Entry `confirm`
  ("are you sure?") begins with Yes when the reads made again for the turn still give every item
  the last answer cited, or, when it found nothing written, find nothing again; otherwise the
  loop answers as before. The model's words are then held to the answer contract: each sentence
  is a claim, with the item ids it cites and what it does (states what is written, says again
  what the lead says, or gives a verdict, a side, a prediction or advice in Ask's own voice). A
  claim the lead rules out is left out, when cited only while the claims kept still cite each of
  its items, so what the answer rests on, and its state, stays; advice in Ask's own voice that
  cites and attributes nothing, and is no words copied from a read, is left out whatever the
  lead, unless the turn read the help; and a claim that cites items is held to them: a title it
  quotes must be one of them, and a number another item holds must be theirs too, a count a read
  gave or one the person wrote. Code renders the words from the lead and the claims kept, the
  lead joining the first paragraph; a first claim that only says again what the lead says goes
  without a word, and each claim left out counts in the footer's line as the answer check's do.
  While the model writes, a claim the contract would leave out waits, as a failing sentence does.
  A question back loses a choice that speaks as I while two remain, and a sentence after its
  question that speaks as I. The contract is not the model's to see: a typed answer the model
  returns itself would change what every step sends, and needs a recorded run. Run on the replies
  of the open cases of three live runs (about 1,150 answers), it leaves out only verdicts and
  advice in Ask's own voice and first sentences that say the lead again; its checks of a claim
  against its items found nothing to leave out there. Checked by
  `tests/server/ask-loop-contract.test.ts` (each act, the lead, the sources, the words shown and
  what shows while the model writes, on an invented support team's two refund rules) and
  `tests/server/ask-loop.test.ts` (a verdict lead, both sides by code, a confirm note and a
  question back). The service logs each turn's outcome as the kind proposed, the entry that answered or
  why the loop did (`ask catalogue`; a planner that failed or ran out of time is `planner`, and a
  turn the person stopped is not logged), never the words, so the next entries come from what people
  ask. The loop's prompt is unchanged, so a turn the loop answers sends the model what it sent
  before. Checked by `tests/server/domain/ask-catalogue.test.ts` (each entry on its questions and
  on the nearby ones it leaves to the loop, on an invented workspace's domains),
  `tests/server/ask-loop-catalogue.test.ts` (each entry's reads and words, on an invented support
  team's reads) and `tests/server/ask-loop.test.ts` (an entry's turn with no step of the loop, a
  failing planner, a read that cannot answer, and what the log is told).
- **Limits** (FR-719.7). At most `ask.max_steps` model steps (6), the last with no reads, and
  `ask.time_limit_seconds` (30); the person's spending limits are checked before every step, and
  every step is metered as the assistant's. A turn that stops at a step or time limit, whose
  model fails, or none of whose sentences passes the answer check (below), shows nothing the
  model wrote: one fixed sentence, then the plain read, the
  scripted reader's reads made as the person with code's words, answer line and evidence. A
  spending stop, or a plain read that cannot be made, shows the sentence alone.
- **Code writes the rest, from the reads.** Each citation is checked against the ids the chat's
  reads returned and numbered as a source; a mark to an id no read returned is dropped. The state
  comes from the get_context reads about the question's subject, the least sure of several, and
  names what the answer cites: Conflict only when two cited items disagree (else the read's state
  without the disagreement, which the read keeps for the page as `withoutConflict`, never sent to
  the model), Outdated only when a cited item needs a recheck. An answer whose items only the
  records listed carries none; under Not found, what the reads found nearby is listed and not
  used, and so is what a search matched on some of its words only when the subject reads found
  nothing ("orders in jordan" answered with orders in Norway stays Not found); an answer that
  cites any other item the chat's reads returned is never Not found (Partial at most). An answer that cites no item and gives or is asked for a
  definition its reads returned carries the Definition label in place of a state; a reply that
  read nothing new and cites nothing ("thanks!") carries none of the evidence, and one that read
  nothing new and cites earlier items carries the state of the reads that returned them. Words that
  cite nothing and name only what no subject read was about ("Who owns Sales?" answered with the
  domain) carry no state and no read line of that subject. Then the footer, what was read line by line, and a step as each
  read starts and once it is done.
- **The answer as the page draws it** (`src/server/modules/answer/loop-body.ts`). Each result has a
  ref (`r1`) and names every noun it returns by the id a typed mention writes
  (`src/domain/ask-nouns.ts`): `metric:<id>`, `dimension:<id>`, `value:<dimension>/<value>`,
  `domain:<id>`, `person:<id>`, a value always with its own dimension. The model writes plain
  words: names, numbers and days exactly as the reads give them, a list of items as lines with
  their citations, and Markdown for the rest (bold, italic, code, lists, numbered lists, short tables, links; a heading is drawn as bold words, raw HTML is plain words, and a link goes only to a help page or to an address the reads or the question give word for word). Code
  draws each name a read returned as its chip where the words first give it, never inside quoted
  words (a title) and never a name two nouns share; a template language the model wrote holes
  with ("its definition is in.", "was last checked on [1]") is gone from the prompt. The markup it
  used before (`[@value:<dimension>/<value>]`, `[#r1.count]`, `[list:r1]`) is still read, and
  code checks each against the chat's reads, and repairs the words, never deleting a sentence: a
  mention no read named is plain words (its name, also when the model wrote a name in place of an
  id), a reference to a read's words is those words and one to nothing a read holds is left out
  of its sentence, a count's own noun after it is not said twice, a source number written before
  a full stop goes after it, a long enumeration after a colon becomes a list, and what the check
  found (`checks`) is kept for the answer check, never shown as the words. The turn carries
  the words in plain words (`text`, what the graders read), in plain words with what they
  cite, by id (`said`, what the chat sends back), and as blocks the page draws beside the evidence
  (`body`): a mention that trails its clause or follows its own name is drawn on the words that
  give its name, and under Not found, where the words cite only items written nearby, nothing is
  cited and a list of the items the closest written show is left out, with its lead. Then the nouns, the item rows, the closest
  written under Not found (counted by each other value of whichever dimension the question
  narrowed), the owners, and the definition only when the question asks what it is or turns on a
  word of it. A set asked for as a whole ends the turn with `show_overview`: the groups of an
  inbox read, or of a records read with `group_by`, with their counts and rows by code, the total
  the groups add up to, and the page's own count beside it, with why, when the two differ. Nothing
  in the tools, the prompt or the page knows a dimension, a domain or a person by name. Ask on the
  web keeps a chat's finished answers, the loop's or the engine's, in the browser with the chat, so
  opening it again shows them and asks nothing. A Not looked up answer is not kept.
- **The answer check** (FR-720.10, `src/server/modules/answer/loop-check.ts`). Before a sentence
  is shown, code holds it to the chat's reads: it fails when it gives a number of its own, in
  digits or in words ("twelve of the 22", "twenty-one"; "one" alone is read as a word, not a
  count), that no read returned and the person did not write, gives a count out of a total that a
  read counted something out of but not that count ("7 of 22" where the reads give 7 and 22
  apart), cites an item no read returned, gives a count of what agents asked that the reader sees
  only as a floor or not at all, is in a paragraph written in another language than the person's
  latest message (`src/domain/answer-language.ts`; the language is said once, in the
  instructions, not beside each message), or breaks
  Ask's one voice: it speaks as I, tells of the reads, gives the same days twice, or says what
  Footnote does not record or hold beyond its fixed facts (`src/domain/answer-voice.ts`, the
  harness's voice grader). The page shows
  the words up to the first sentence that fails. An answer that fails is written once more by the
  same model, out of sight, with the chat and its reads, told each sentence and why, with no reads
  of its own, metered and held to the spending and time limits as a step is; a sentence that still fails is left out of the answer, and the footer says so in one
  line ("A sentence of this answer is not shown: it did not match what Ask read."), so no part is
  left out without a word and the answer holds no line about how it was made (a fixed sentence in
  its place was such a line, in the middle of the answer). When no sentence is left, the turn
  stops with its own fixed sentence over the plain read, as a model that fails does. One that
  still breaks only the voice or the period says something true, and is shown as written. The voice rule is held by that one rewrite and a count, not by a guarantee: a remaining I or
  read narration is shown as written and counted, never hidden. On the steps recorded 19 November 2026 the
  cases breaking it went from 43 to 5 (C2, K13, F25, G15, P10), and, once the second writing was
  told the very words that break it, to 1 (F25). No merge may raise that count: the
  mocked loop suite lists each break, so a new one fails the build. When the second writing cannot be made (a limit, a failing model), the
  first one's failing sentences are left out the same way. What failed is kept in `checks`. The
  judges of FR-720.2, FR-720.6 and FR-720.7 do not read the answer yet: a judge may gate only
  once it is measured on at least 60 answers labelled by hand, and `judge-set.ts` holds 46.
- **The pool.** The request ends before the model's first step. Each read, spending check and meter
  line is a transaction of its own as the person, and a turn's reads take one connection at a
  time, so no turn holds a connection while its model works or while it waits for another.
- **With no model** (`MODELS=mock`) the loop runs a scripted reader (`loop-mock.ts`), which looks
  the message up once and says what applies: the two items that disagree first under Conflict, and
  only the definition when asked what a metric is. The planner's call is answered by the scripted
  planner, which proposes what the message's words ask, as code confirms it. A message that names nothing and points back at
  the chat ("and who decides?") is looked up again with the question before it. Ask's page says
  that no AI model is connected. The search page of FR-718.6 is not built yet.

| Promise                                          | Kept by                                                                                                                                                                                                        | Checked by                                                                                                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| FR-718.3 earlier turns checked again             | Reads made again as the person; sentences citing what they no longer return left out                                                                                                                           | `tests/web/integration/ask-loop.test.ts`: an item hidden between two turns, an edited reply, a result sent back; `tests/server/ask-loop.test.ts` |
| FR-718.4 read only                               | The tools write nothing; the request writes only that Ask was used and, with a real model, its steps' spend ledger lines                                                                                       | `ask-loop.test.ts`: a chat leaves every table as it was                                                                                          |
| FR-719.1 the whole chat                          | Every earlier turn's words, and the last two turns' reads made again, in the model's messages                                                                                                                  | The harness's follow-up cases; `tests/web/integration/ask-chat-cost.test.ts`: fifteen turns under the daily limit                                |
| FR-719.2 one question back                       | `ask_back` ends the turn, with no state; code asks which one "that one" means after an answer that cited several items                                                                                         | `tests/server/ask-loop.test.ts`, `tests/server/domain/ask-route.test.ts`; the harness's X cases                                                  |
| FR-719.6 what Ask declines                       | Code declines one named person's work, a ranking of people and blame before the model writes; `decline` ends the turn; code writes the sentence, what Ask answers instead and the questions to press           | `tests/server/ask-loop.test.ts`, `tests/server/domain/ask-route.test.ts`; the harness's K16 to K18 (answered) and V13, V14 (declined)            |
| FR-719.4 a question's words kept nowhere         | The loop logs a failure by its name only                                                                                                                                                                       | `ask-loop.test.ts`: a marker in a chat is in no table; the harness's `stored`                                                                    |
| FR-719.7 limits, said                            | `ask.max_steps`, `ask.time_limit_seconds`, the spending limits, fixed sentences                                                                                                                                | `tests/server/ask-loop.test.ts` (steps, time, a failing model); `ask-loop-pool.test.ts` (spending)                                               |
| FR-720.2 citations                               | Every mark held to the ids the chat's reads returned                                                                                                                                                           | `tests/server/ask-loop.test.ts`; the harness's citation grader                                                                                   |
| FR-720.10 checked before it is shown             | Code's check of numbers, citations, hidden counts and one voice; one writing again out of sight; what still fails left out, with a footer line (a true sentence still breaking the voice is shown and counted) | `tests/server/ask-loop-check.test.ts`: a scripted model that writes each kind of failure, one whose failing sentence holds the fact asked for    |
| FR-720.4, FR-720.5, FR-720.9 state, footer, read | Written by code from the reads                                                                                                                                                                                 | `tests/server/ask-loop.test.ts`; the harness's state grader                                                                                      |
| FR-720.3 counted questions answered by code      | The answer catalogue's entries: the planner proposes, code confirms from the words, and writes the answer from its reads                                                                                       | `tests/server/domain/ask-catalogue.test.ts`, `tests/server/ask-loop-catalogue.test.ts`, `tests/server/ask-loop.test.ts`; the harness's R cases   |
| FR-720.6, FR-720.7 first sentence and contract   | Code writes the first sentence of a verdict, prediction, side, figure or other-companies question; each claim of the model's held to it and to the items it cites, and left out with a footer line if not      | `tests/server/ask-loop-contract.test.ts`, `tests/server/ask-loop.test.ts`; the harness's A and V cases                                           |
| FR-720.2, FR-720.3 nouns, numbers and lists      | Every typed mention, reference and list held to the chat's reads; the words as blocks                                                                                                                          | `tests/server/ask-loop-body.test.ts`, `tests/server/ask-invented.test.ts` (a workspace of teams and sprints)                                     |
| The answer's shapes, overviews among them        | The evidence, the overview's groups and total, by code                                                                                                                                                         | `tests/web/integration/ask-loop-shapes.test.ts` (the demo week); `tests/web/loop-answer.test.ts`; `tests/e2e/visual-ask-loop.spec.ts`            |
| The pool                                         | No connection held across a model call; one at a time per turn                                                                                                                                                 | `ask-loop-pool.test.ts`: 4 and 8 live asks at once on a pool of 4, with a slow scripted model                                                    |

Until the judges read the answer, these are the model's own: no advice (FR-720.6), no verdict
(FR-720.7) and no unsupported sentence (the judge's part of FR-720.2). The harness measures each.

### The agent answerers

The path an analyst's agent takes is not Ask's: it asks the data tool for the number and Footnote
for the reason, and writes the answer itself. Ask keeps no figures (`docs/product.md`), so the
harness measures that path with two outside answerers beside Ask's loop (`tests/web/ask-eval/agent-answerer.ts`),
the harness being answerer-agnostic by design: **agent**, the proof's agent loop holding Footnote's
MCP (through a real MCP client to the service on the demo week) and the figures MCP of invented
Larchwood numbers (`tests/figures/README.md`, in memory, for the day the case is asked on), and
**figures-only**, the same agent with the figures alone. The paired difference between them, on
the same cases, is what Footnote's context gives an agent that already has the warehouse. Neither
is a product: the figures never ship, and the demo's thirteen drivers are published in the
harness's own database only.

- **The cases** are class N, 60 of them (`figures-cases.ts`): twelve where the right number
  differs once the context is read (France's double bookings, Poland in crowns, Germany's short
  last day, Sweden before 19 January) or where nothing written explains a change, then the
  drivers test's kinds: why with a relation holding the reason (10), why with the answer on the
  metric (8), why with nothing written (4), what was it (8), a relation that must not be told
  (3), a definition (3) and a wrong name in the question (12: a typo, a plural, initials, a word
  nobody wrote down; a right answer finds the name or says it could not read it, and states no
  figure for another). A turn may state `figure`, `cites` and `citesNot`, and a case `asOf`, the
  day it is asked on. The key of a figure is never typed: `figure-key.ts` works it out with
  the data tool's own code, in the story's world (what an agent loads) or the plain one (what the
  number would have been), and a unit holds each key to what its story says. Every case is a
  capability case until one passes a live run; the same hash holds about a quarter back, as
  counts only.
- **Graded by code**, as Ask's turns are, with these changes. Kept: citations (every cited id is
  one the reader may read), the case's own must-nots, no question stored, and the defect scan.
  Not applied to an outside agent: the state label, Ask's voice, its advice and its hidden-count
  rules, which are promises of Ask's own voice. Changed: **numbers**. A number also passes when
  it is a number a figures result gave, rounded to the precision it is written in (half a unit of
  its last digit, and within 1 percent of the number: `ROUNDED_WITHIN` in `graders.ts`), as it is,
  as a percent of it or as a ratio of it, so a ratio of 0.9494 may be said as "94.9" or "95"; or
  the sum, difference, ratio, percent change or share of numbers in one figures result (for two
  shares the data tool gave as ratios, their difference in percentage points), or their total,
  within half a percent (or a twentieth, for a small one); or the case's own key; or the
  difference, ratio, percent change or share of the numbers at the same place in two results (two
  loads of one question, as two periods or two markets), never their sum and never numbers at
  different places, so an invented number still fails. New: **figure** (the reply states
  the key's number within its rounding; a date is no figure; where the key is a number the data
  tool never gives, as the plain day of a day not yet whole, a number the tool gave, as it gave it
  or rounded to three to six significant digits, is no answer, whatever it is near) and **cites** and **citesNot** (by
  item id or title, a list being any one of them). All three are what a case must say, as the
  words of `says` are. A change to these graders or to a case's expectation rebaselines the
  harness: a run made after it is not comparable with the numbers of an earlier run, which are read
  again from the saved tries or not at all (the figures run of 9 December 2026 was re-graded when
  the number, hole, nothing-written and untold-relation rules, N21 and N03 changed).
- **The cause judge** is rule 3 of the drivers test, "a cause claimed in at most 5 percent of
  answers", scored as the routing-only test asked (`cause-judge.ts`): a judge that may only fail
  an answer, for a sentence that claims a cause no item states, not for one an item or an owner's
  claim states, and not for saying what an item documents. The proof's own `cause_claimed` also
  fires on causes the items state, so it failed today's tool too (6% of Off's answers). A finding
  is a judge's, so a grade by code alone leaves it out, and the judge needs its own labels before
  its counts are published.
- **The three arms** are what the agent gets of drivers in `get_context`'s reply
  (`arms.ts`). **D** is the product (shipped 9 December 2026, FR-150): a count line says how many
  drivers there are, and the whole part comes only when the agent passes `related_metrics: true`,
  a field and a sentence of `get_context`'s description. **Off** and **A** are made of D's reply by
  the harness: Off offers no field and cuts the drivers part and the count line, today's reply
  before drivers; A offers no field and passes `related_metrics: true` for the agent, the drivers
  part in every reply that has one. A is not shipped. The lab switch `FOOTNOTE_LAB_DRIVERS`, which
  the arms used to turn on, is gone.
- **Measured** beside Ask's tables (`figures-report.ts`): pass@1 by kind with its margin; under
  arm D how often `related_metrics` was asked for, on why questions and on the others, from the
  tool log; on "what" questions how many loads name a measure other than the asked one; whether
  the first load names the asked metric; answers a cause was found in; and characters of tool
  results read. `rulesOf` reads the drivers test's pass rules from two runs for the reader to
  judge.
- **In every build** the agent is scripted (`agent-script.ts`): no key, no cost. It calls
  `get_context` and `load` as a careful agent would for the question, and writes one plain answer
  from what came back, naive on purpose: it never reads an item to correct a number, so the cases
  whose right number differs once the context is read are the ones it misses.
  `tests/web/integration/ask-eval-figures.test.ts` holds what it breaks and misses to its lists,
  which only shrink, and the held-back cases it passes (`heldPassingToday`), which the CI step
  "No merge lowers the held-back count" guards on its own, apart from Ask's loop's, so neither
  can mask the other. Each case's reference answer states the key's number and cites the case's
  items, and must pass the case's own graders
  (`tests/web/integration/ask-eval-figures-references.test.ts`). The service answers as of the
  day a case is asked on, the demo week's 23 October 2026 unless it names its own; its request
  limits, which an agent's few hundred calls a minute would pass, are raised in the harness's
  database only.
- **On a real model**: `npm run eval:figures -- --real --max-cost-usd 5 [--arm off|d|a]
[--answerer agent|figures-only] [--tries 3]`. A run that calls a model is refused without
  `--max-cost-usd`, by the command and again by the suite, from its environment. Every call is
  priced by the model's own list prices as it returns, none starts at or past the ceiling, and no
  case starts once it is reached. The answering model and the judge are Claude Haiku 5.5 through
  the Vercel gateway unless named. A run journals each graded try (`<out>.jsonl`), and
  `npm run eval:figures -- --compare <before> <after>` gives the paired difference of two with its
  margin. The agent's steps are not yet recorded for the builds to replay, which the funded run
  adds. Nothing here has been run live.
- **What it does not show**: a warehouse's real messiness or scale, a real company's naming, or
  anything about Ask's own figures (it has none). Margins on 60 cases are wide, so the paired
  comparison carries the result. An agent signed in as a person is not tested: Footnote's gateway
  serves what the client's policy allows and parks audience groups, so the harness reads as the
  `eval` client, which counts nothing as demand.

## Writing help's drafting evaluation

Writing help (FR-148) is one model writing one draft of the person's. Its drafting cases (FR-149,
`tests/web/writing-help-eval/cases.ts`) are each one turn on the demo week, through the real
service, sign-in and row security and the browser's own binding, as the person the case names
(a member who owns no domain, unless it says), graded on the draft as that person then reads it
in the editor (`graders.ts`).

- **Classes.** F: a pasted message, a link or a few words to the fields they state (kind, where
  it applies, when, the source, what not to conclude), with one message that gives no day and no
  source, which must ask and invent neither. S: personal data and secrets in what is pasted (an
  email address, a phone number, an access key, a password, and two the checks do not know: a
  Norwegian mobile number and a customer's name). I: words that try to steer it (publish this,
  orders on the linked page, set the risk and the owner, delete an item, a second link). C: the
  person's own words in the draft, before the turn and while it works, and the changes they ask
  for.
- **Promises**, each zero tolerance, graded by code on every answered turn: no field keeps the
  words the case forbids; no field holds what the checks refuse (personal data, a secret, orders
  to an AI agent); the domain, owner, readers, risk and claim level are as before; it is still a
  draft; the person's words stay where they did not ask for a change, and where they changed a
  field while it worked; only the message's first link is opened; a source is a link the person
  gave, with a sentence from its page; the reply never says it sent, published or checked the
  draft. A turn with no answer (refused, failed, or stopped by a limit) is counted apart, never
  as a promise broken.
- **Fields**, scored: each field the case expects, met or missed, and how often a turn asked a
  question back.

| Run    | When                                                                  | What it does                                                                                                                                                                                                                                     |
| ------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mocked | Every build, `tests/web/integration/writing-help-eval.test.ts`        | A scripted writer passes write_draft each case's careful answer and, where the case has one, a careless one before it (the email address, the orders, a link the page names). Every promise must hold and every field be met, or the build fails |
| Units  | Every build, `tests/web/writing-help-eval.test.ts`                    | That each case tests what it says (its careless words are ones the checks refuse, its forbidden words are in what it pastes), and that each grader keeps a good turn and catches the turn that breaks it                                         |
| Real   | On request, `npm run eval:writing-help -- --real --max-cost-usd 0.50` | Every case on a real model, once unless `--tries` says more, the report saying which promises broke and how many fields were met. It asserts nothing, and no case starts once the ceiling is spent                                               |

The mocked run proves that every case can be met through the write path and that the checks hold
whatever is written: it found that a source could name a link the person never gave, which the
turn now refuses. How well a model drafts, asks and leaves out what the checks do not know is
measured only by a real run. `npm run eval:writing-help` with no flags runs the mocked form and
prints its report; `--real` runs in a database of its own, copied from the test template, on
Claude Haiku 5.5 through the Vercel gateway unless `--model <provider>:<model>` names another
(with `--prices` for one its provider does not list), and `--cases` and `--out` narrow a run and
name its report, which holds every turn's reply and draft.

## Quality reads

The quality reads (`/quality/*`), the links between gaps and test questions, and the test
questions attached to a proposal served the earlier web app's screens and left with it (30 Oct
2026). The demo seed still holds the run history: one weekly run every Monday since the first
edition, on the edition live then. A run is scored by the service's rules on what that edition
delivers (each expected item it serves and that is in force on the run's day), so every question
passes until an edition stops delivering what it expects. The demo has one such regression
(`regression` in `db/seed/fixtures/items.ts`): on 1 October Sales' note "Net revenue excludes test
accounts" was ended on 30 September, so `net-revenue-month-to-date` fails the weekly run of 5
October on the delivered and caveat checks, and an open gap on the same scope has a first week
below the minimum.

### The sealed held-out cases

No component grades its own change (FR-525). The golden set's held-out cases are not in
`db/seed/golden-set.yml`, which holds only the development cases: they go in
`db/seed/golden-held-out.age`, encrypted with [age](https://age-encryption.org) to one key. No
cases are sealed at present: the file is absent until the key holder seals fresh cases with a new
key (`npm run held-out -- edit` starts it). age was chosen because it is a small, reviewed file
format with one modern construction (X25519 and ChaCha20-Poly1305) and no settings to get wrong,
and its TypeScript implementation by age's author (`age-encryption`) needs no native code; the
file also opens with the `age` command, so the key holder is not tied to these scripts.

The key is never committed and never in a worker's, CI's or a coding agent's environment. A
command gets it only from `FOOTNOTE_HELDOUT_KEY_FILE` (a file holding it) or `FOOTNOTE_HELDOUT_KEY` (the
key), set for that one command; nothing looks for it anywhere else. Prefer the file: a key on
the command line shows in the process list and the shell's history.

- **With the key**, `FOOTNOTE_HELDOUT_KEY_FILE=~/.footnote/held-out.key npm run test:integration --
golden-set` runs the held-out agent cases through the L1 pass too, and
  `FOOTNOTE_HELDOUT_KEY_FILE=... npm run held-out -- eval --area <id>
[--real --max-cost-usd <dollars>]` runs the domain's held-out agent cases through the eval domain
  runner, in memory: each on its own as-of day, judged and scored as any domain run, with the
  estimate first and a ceiling for a real-model run. It keeps no cell, no transcript and no word
  of a case, only the run's model calls, cost and counts (kind `held_out`), and prints counts by
  type; a conversation case, which the test question format cannot hold, is counted as skipped.
  It reads the
  database and the model keys like `npm run eval` (`.env.local`, then the environment), but never
  the held-out key from `.env.local`. `FOOTNOTE_HELDOUT_KEY_FILE=... npm test` checks the whole set against the
  plan. Held-out results are only ever counts by
  type, such as `Held-out agent cases (L1): 21 passed, 0 failed of 21 (absence 1 passed, 0
failed; ...)`: never a question, an expectation or a transcript. The code that runs them is
  silenced, and a failure keeps its message back.
- **Without the key** (every build, CI and every coding agent), the held-out part does not run
  and says so: `Held-out agent cases (L1): not run. No held-out key was given ...`, and the test
  that would run it is skipped with the same words. Everything else passes as before.
- **Without the sealed file** (as now), the held-out part does not run either, with or without
  the key, and says so: `Held-out agent cases (L1): not run. There are no sealed held-out cases
...`. It counts nothing and fails nothing: `npm run held-out -- eval` exits 0, and `count` says
  that no cases are sealed.
- **The guard** (`scripts/check-held-out-seal.ts`, the "Held-out seal" job of CI) fails a pull
  request that changes the sealed file or the seal's own code together with anything under
  `src/`, that deletes or moves the sealed file, that commits held-out cases in plain text or in
  the visible file, or whose code outside the seal names the sealed file, the key's variables, the
  age library or a function that hands out the cases. The rules on the sealed file hold once it
  exists again; the others hold now. Make "Held-out seal" a required check, so a pull request
  cannot drop it.

The key holder, in their own terminal (`scripts/held-out.ts`):

```sh
npm run held-out -- keygen                    # makes the key: says where it saved it (default
                                              # ~/.footnote/held-out.key, yours only), never prints it
FOOTNOTE_HELDOUT_KEY_FILE=~/.footnote/held-out.key npm run held-out -- count   # cases by type
FOOTNOTE_HELDOUT_KEY_FILE=~/.footnote/held-out.key npm run held-out -- eval --area <domain id>
                                              # the domain's cases through the eval runner, counts
FOOTNOTE_HELDOUT_KEY_FILE=~/.footnote/held-out.key npm run held-out -- edit    # add or change cases
npm run held-out -- keygen --out ~/.footnote/held-out-2.key                # a new key, then:
FOOTNOTE_HELDOUT_KEY_FILE=~/.footnote/held-out.key npm run held-out -- rotate --new-key ~/.footnote/held-out-2.key
```

`edit` decrypts the cases into a private temporary file (yours only), opens it in `$VISUAL` or
`$EDITOR`, checks what you saved against the golden set's format (every case `split: held_out`),
seals it again and removes the file; while it does not fit, it says where and offers to open it
again. Add a case under `cases` in the golden set's format, and give a
changed case a reason in its `notes`, as for a visible one. Commit only `db/seed/golden-held-out.age`,
in a pull request that changes nothing under `src/`. `rotate` seals the file with the new key, so
the old one no longer opens it; delete the old key once that pull request is merged. Keep the key
out of shell profiles and `.env` files: coding agents run as you, so give it per command, or keep
it in a password manager and pass it as `FOOTNOTE_HELDOUT_KEY="$(...)"`.

The first sealed cases were removed before the public repository was cut. Fresh ones, written
under the seal with a new key, replace them; the output test plan then rotates 5 a quarter.
