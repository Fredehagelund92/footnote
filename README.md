<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/footnote-lockup-dark.svg">
  <img alt="Footnote" src="docs/images/footnote-lockup-light.svg" height="56">
</picture>

[Docs][docs] &nbsp;·&nbsp; [Try it](#try-it) &nbsp;·&nbsp; [Why](#why) &nbsp;·&nbsp; [What is true today](#what-is-true-today) &nbsp;·&nbsp; [Contributing](#contributing)

</div>

Footnote is an open-source, self-hosted service that keeps the reasons your metrics moved:
the people who know write a short note for a metric, a period and a place such as a market, and the
owner of that area checks it before it is published. AI agents such as Claude Code read the
published notes over MCP before they answer a question about a metric defined in Cube, dbt
MetricFlow, Snowflake or Databricks, and when nothing is written, the answer says so.

[Try it in your browser][browser-demo]. The whole app runs in your browser tab, on an invented
company, and Ask's answers are scripted. There is nothing to install.

<p align="center">
  <img alt="Footnote's Ask on the demo data. Asked how orders in Norway changed in October 2026, it answers Checked and lists what is written for Orders and Norway, the customs rule first: online sales to Norway stopped on 4 August 2026. The panel beside it shows that context item, owned by Jon Abara and Sofia Brandt in Sales, with the date it was checked and the customs notice it links to." src="docs/images/answer.png" width="880">
</p>

## Try it

To run it on your computer you need Docker. The first start pulls the latest release's images and
loads the demo, which takes about two minutes.

1. Get the code and start it:

   ```sh
   git clone https://github.com/Fredehagelund92/footnote.git && cd footnote
   docker compose -f compose.yaml -f compose.images.yaml up
   ```

2. When it says `Footnote is ready: open http://localhost:8080`, open <http://localhost:8080>. You
   are Ravi Kapoor, the admin of an invented outdoor-gear retailer.
3. Open **Ask** and ask _How did orders in Norway change in October 2026?_ The answer is marked
   Checked and puts the customs rule first.

It runs on your computer with invented data and calls no AI service. Ctrl+C stops it. The images
are the latest release's, which can be behind the code you cloned: `docker compose up` alone builds
Footnote from your clone instead, which can take ten minutes.

[Try the demo][try-the-demo] has the rest, such as connecting Claude Code to the demo, and
[Use your own data][own-data] runs it on your own semantic layer. To change Footnote's code, run
it from source, as [Run it locally][run-locally] says.

## Why

An AI agent can read your sales table. It can't know that a customs rule stopped online sales to
Norway on 4 August, because that lives in someone's head or a chat thread. So when orders there
fall, it guesses, and the guess sounds as sure as a fact.

In Footnote the person who knows writes it down once, in a couple of sentences with a source. The
owner of Sales checks it and publishes it. Agents connected to Footnote read it before they answer,
and say where it came from. When nothing is written down, the answer says so instead of filling the
gap.

Footnote keeps what the numbers mean, not the numbers. Your semantic layer, such as Cube or dbt,
still defines the figures and returns them.

## How Footnote is tested

The test questions are about the invented company, the kind a manager asks, such as why orders in
Norway dropped in August. For some of them nothing is written down anywhere, and the right answer
is to say so.

The test asks one AI agent every question three ways: with nothing, with all the notes pasted in as
one long file, and with Footnote. Another AI model grades each answer against the note that holds
the real reason.

No result of this test is published yet. It needs a funded run against a real model, and the
result will go up whatever it shows, with every answer and every grade.

The questions are open. Anyone can [add questions](db/seed/prove-questions/), and questions written
after a change to Footnote are the fair test of that change. To run the same test on your own
notes, from the command line, [Run the proof][prove] shows how.

## What is true today

Footnote is before 1.0. Each release's images are published, and Try it and
[Where to run][where-to-run] start from them. It is for trying on one computer, not for production
use, and it will change before 1.0.

The code is written with AI coding agents. Every change has to pass the tests and a review before
it is pushed, and the owner publishes each release.

- The whole loop works on the demo. Someone writes a context item, its owner reviews it and
  publishes it, agents read it over MCP, and a question nothing answers goes back to the owner.
- Agents read only what an owner published. Drafts, suggestions and comments never reach them.
- Footnote reads metric definitions from Cube, dbt MetricFlow, Snowflake semantic views and
  Databricks metric views. The Snowflake and Databricks connectors are built from their vendors'
  documentation and public samples, and not yet verified against a live account. Footnote turns
  documents in Git and Google Drive into suggestions for an owner to review.
- Agents on your computer, such as Claude Code, connect over MCP and sign in as a person. An agent
  in the cloud needs Footnote at an address on the internet.
- In the demo, Ask answers on scripted models. Started with a model key, it answers on a real
  model, which costs money and sends the context it reads to that provider.
- There is no measured figure yet for how much better an agent answers with Footnote.
- Nobody has run it on a named cloud host yet.
- The demo's sign-in lets anyone be the admin, so keep it off the internet.

## Docs

The [Footnote docs][docs] cover everything technical:

- [Try the demo][try-the-demo]: the quick start, from a clone to a checked answer and Claude Code.
- [Run it locally][run-locally]: with Docker, or from a clone, and how to check that it is ready.
- [Set up your workspace][set-up]: from an empty Footnote to a first checked answer.
- [Connect an agent][connect-an-agent]: Claude Code and other agents, over MCP. The
  [Agent tools][reference] has the tools.
- [Connectors][connectors]: where Footnote reads your definitions and documents.
- [Choose a model provider][model-providers]: the model behind Ask and the answer tests.
- [Back up, restore and upgrade][backups]: keep what people wrote, and [where to run it][where-to-run].
- [Service settings][configuration]: every setting the service reads.
- [The footnote command][cli]: every command, with an example and its exit status.

## Contributing

The most useful change you can send is a connector. [Build a connector][connector-authoring] is
written so a coding agent can follow it from top to bottom. For anything else,
[CONTRIBUTING.md](CONTRIBUTING.md) has the commands. Open an issue first if the change is bigger
than a small fix, and please follow the [code of conduct](CODE_OF_CONDUCT.md).

Report a security problem privately, as [SECURITY.md](SECURITY.md) says, not in a public issue.

Footnote is under the [Apache License 2.0](LICENSE). You keep the copyright in your contributions.

<!-- The docs' address is DOCS_URL in src/domain/brand.ts; tests/lint/readme.test.ts holds these to it. -->

[docs]: https://getfootnote.io/docs/
[try-the-demo]: https://getfootnote.io/docs/try-the-demo/
[browser-demo]: https://getfootnote.io/demo/
[run-locally]: https://getfootnote.io/docs/run-locally/
[set-up]: https://getfootnote.io/docs/set-up-your-workspace/
[connect-an-agent]: https://getfootnote.io/docs/connect-an-agent/
[reference]: https://getfootnote.io/docs/tools/
[connectors]: https://getfootnote.io/docs/connectors/
[connector-authoring]: https://getfootnote.io/docs/connectors/authoring/
[model-providers]: https://getfootnote.io/docs/model-providers/
[own-data]: https://getfootnote.io/docs/use-your-own-data/
[backups]: https://getfootnote.io/docs/back-up-restore-and-upgrade/
[where-to-run]: https://getfootnote.io/docs/where-to-run/
[configuration]: https://getfootnote.io/docs/configuration/
[prove]: https://getfootnote.io/docs/prove/
[cli]: https://getfootnote.io/docs/reference/cli/
