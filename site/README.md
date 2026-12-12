# The public site

Footnote's public site, built with [Astro](https://astro.build): the landing page at the root, the docs under `/docs/`, built with [Starlight](https://starlight.astro.build) from the Markdown in `docs/`, where the pages stay, and [the browser demo](#the-browser-demo) at `/demo/`. It is a static site that needs no service: search and fonts are local files, and no page loads anything from another host.

It is its own npm package with its own lockfile, so its packages stay out of the app's tree and out of the images, and a bad upgrade can only break the site. The app's full test suite leaves it alone: the CI job **The site** checks it (`.github/workflows/ci.yml`), and release-please leaves a change that touches only `site/` out of the changelog. The app's own Docs area, at `/docs` in the app, and `npm run docs:build` do not use it, but they say the same ([The app's Docs area](#the-apps-docs-area)).

## Run it

From the repository root, `npm ci` and `npm --prefix site ci` once, then:

```sh
npm run site:build   # the whole site in site/dist, then the checks of its pages and links
npm run site:dev     # the docs alone, at http://localhost:4321/docs/
```

In this folder:

```sh
npm run preview      # site/dist as it is published, at http://localhost:4321/
npm run dev:landing  # the landing page alone
npm run typecheck    # and npm run lint, npm test: the site's own code
npm run test:smoke   # the smoke test, on site/dist: run npm run build first
```

The two parts are two Astro builds of this one package: `astro.landing.config.ts` builds the landing page, the 404 page, `robots.txt` (`lib/robots.ts`: every page may be crawled) and the root sitemap (`lib/sitemap.ts`: `/sitemap-index.xml`, which `robots.txt` names) into `dist`, then `astro.config.ts` builds the docs into `dist/docs`. So each version of the docs is a folder that holds its own pages, styles and search, and an old version never depends on a newer build. Then `scripts/build-demo.ts` builds the browser demo into `dist/demo` with the app's own packages, which is why the build needs the root `npm ci` too.

## The landing page

`landing/pages/index.astro` is the landing page as it was approved, "Ask this page": dark until the reader picks light, set in Inter, on Footnote's dot field, with the vision told one sentence a section. The first screen is the same question asked of Claude twice, without Footnote and with it, and under the two chats the footnote: the note Footnote's reply named, numbered 1 in the reply, with who wrote it, who checked it and the sentence it quotes from its source (`landing/chats.ts`, drawn by `landing/components/Chats.astro`). Below it: when an agent gets a note (the demo's Norway note, with its place, its dates and its check date, and four questions about it, each with whether the note is sent: lit where the question fits, struck where it does not, `landing/scope.ts`, drawn by `landing/components/Scope.astro`), and what an agent is told when nothing is written, a tour of five real screens of the app, what someone said in a Slack thread becoming a note, meaning and not numbers, the demo's metrics and dimensions, each metric with what moves it (its drivers, as the app's Beta tree) and the notes about it (`landing/definitions.ts`), the six answer lines with a window of four questions about the demo, an agent asking Footnote, and how to run it on your own computer. The first screen's main button, Try it in your browser, and the header's Try the demo open [the browser demo](#the-browser-demo), and the line beside them says it runs in your browser on invented data; a build without the demo (`SITE_DEMO=off`) points them at the steps to run it instead (`lib/site.ts`). `landing/page.ts` runs those parts, and `landing/styles/landing.css` holds their look ([the design](#the-design)).

Meaning and not numbers is a question asked by dragging along the Orders line for Norway: the question names the week picked, Footnote's three plain rules (metric, market, dates) say whether the Norway note applies, and the agent's sentence follows. The page shows no figure, only the line, and says each week in words, such as Almost nothing. The weekly series behind the line is invented and made in `landing/meaning.ts`; the note, its writer and its owner are the demo's. The range input over the chart takes a drag, a press and the arrow keys, Home and End, names the week it is on, and a screen reader hears the line in words and each new answer. With motion, the cursor walks once over the stop when the section comes into view, and the chart's own dots light in a ring where the line falls (`ring` in `shared/ground.ts`). With reduced motion it opens on the week of 10 August and waits.

What someone said in a Slack thread becoming a note is a demonstration the page plays, and its caption says so: a Slack thread and, beside it, the note its reply became (`landing/said.ts`, drawn by `landing/components/Said.astro`). The reply carries the note's mark, a dotted leader runs from it to the note's, and the note's source is the message's link, with the way back to the message. Three steps under the window say how it got there: copy the message and its link, paste it into Footnote or hand it to your agent, and the owner checks it. The thread, the Spain story and its people are invented, not the demo's, and the thread is drawn in the page's own look, not Slack's. Footnote has no Slack app and never reads Slack, and the caption says so. The Slack mark is Slack's own file, unchanged, and never moves, as Slack's brand terms ask (`landing/components/Sprite.astro`). It plays once as it scrolls into view; with reduced motion it is there finished, the leader drawn. On a phone it stacks, and the leader is left out.

The two chats sit side by side: on the left with only the demo's invented figures, on the right with Footnote too. Every word in them is from two real runs of Claude Code against the demo, kept in `landing/runs`: the question, the tools each run called, the first line and first note of Footnote's reply, and the two answers, shown cut and never reworded, a cut marked "...". Without Footnote the answer says it can't tell why; with it, it names the customs stop and that the owner of Sales checked it, never the person. The footnote under them is the demo's Norway note as people see it in the app (`landing/demo.ts`), so only it names Maria Lindqvist, who wrote it, and Jon Abara, who checked it. The windows are the site's own on the first screen's dot field. With motion they play once as the page opens, and a button plays them again: the question is typed and sent in both, and each chat runs at its real run's pace, so the one with Footnote finishes first. The Claude mark is drawn by us and moves in stepped frames as it does in Claude's own app (`landing/spark.ts`), a running tool's name shimmers, Footnote's reply unfolds and its line lands, and as the reply names its note, its number lights, the footnote lands with a dotted leader down to it, and a wave runs over the dot field from it; each answer's sentence that matters is marked. With reduced motion all of it is there finished. At 1440 by 900 the footnote ends inside the first screen. On a phone the chats stack, the one without Footnote keeps its question and the sentence that matters, and the footnote follows the chat with Footnote.

The six answer lines come with a window in which an agent answers a question about the demo company with Footnote: four questions from the demo, each with the answer line `get_context` gives it on a fresh install and the note it read, written by a named person and checked by its owner (`landing/demo.ts`, drawn by `landing/components/AskWindow.astro`). It opens on Norway's answer, finished, with a dotted leader from its number to its note. A press on another question, or a typed one, plays its answer: the agent's own guess is struck, the line and the answer arrive, and the leaders run to the notes; plain rules match a typed question, and anything else is told that nothing is written (`landing/ask.ts`).

An agent asking Footnote is the seven tools by what they may do, and two lists, what reads Footnote and what it reads, with no status words: only what is built.

`test/landing.test.ts` holds the page to its sources word for word: the demo's notes, names and metrics to `db/seed` and `docs/design/demo-world.md`, the answer lines to the app's, and the thread's demonstration to the app's own words (the answer line, and the note's sentence copied from the message). The two chats are held to their recorded runs: every word of an answer to the recorded answer, in order, and the pacing to the runs' own times; the reply they show is held to the agent contract, its say line and what was asked to `get_context`'s words, who checked to the role an agent gets, and the tools to the server's. The footnote under them is held to the demo's Norway note and to the note the reply named first, and it is the only part of them that names a person.

A link to a page of the docs names the newest release's page, `/docs/0.1/try-the-demo/`, not the address without a version, which only forwards there and which search engines are told to skip (`lib/site.ts`). A docs page that does not exist stops the build, and so does one that main has and the newest release lacks, once the published site is put together (`scripts/vercel-build.ts`).

`e2e/landing.spec.ts` checks the page on the built site: the first screen's footnote inside 1440 by 900, the four questions by mouse, keyboard and typing, the notes section's note and four questions with their badges, the finished state with reduced motion (no canvas, nothing moving, everything there), axe at WCAG 2.2 AA with each answer, with motion the dotted leaders starting at their numbers once the steps have settled, the meaning section by keys and by a drag across the stop and its walk with motion, the definitions window opening a metric from its list and from a tree, and a dimension on its values, the tour, the Slack thread finished with its leader and its Slack mark, its phone layout and its play with motion, the two chats finished, their phone layout, and their play with motion, Footnote's chat done first, and played again, the release words, and screenshot baselines (the notes section among them, at 1440 and 390, dark). Each platform keeps its own baselines, and one with none skips them: `npm run test:smoke -- e2e/landing.spec.ts --update-snapshots` writes them.

### The release switch

Before the first release the install section said what is true of a checkout: `docker compose up` builds Footnote on the reader's computer and can take ten minutes, and the page said it was not released yet. `released` in `landing/release.ts` is the switch: the file holds both sets of words, and the page renders one, so a build before the release carries none of the release's words. The footer's Releases link follows it too. From the release it says the 0.1.0 words: the first start pulls the published images. It was flipped just before the 0.1.0 release pull request merged, with the README and the docs, so the tag's README and docs say what the release publishes.

### The pictures

The pictures of the app are real captures of the demo: the landing page's tour shows two of its own, in `landing/captures`, and three of the docs', in light and dark. The repository's README has one more, `docs/images/answer.png`: an Ask answer with the panel that says where it comes from, in light. The docs have their own, in `docs/images/docs`, and each hub's picture is cut from them with one label (`npm run capture -- hubs`): each screen a page is about, cropped to that part, in light and dark ([the docs' pictures](../docs/help/README.md#pictures)). To take them all again, serve the web app on its demo data from the repository root (`npx vite build && npx vite preview --port 5517`), then run `npm run capture` here. It writes the WebP files the landing page and the docs read, and the README's PNG. `npm run capture -- landing`, `-- readme` or `-- docs` takes only one set. The demo is the invented company's.

## The browser demo

`/demo/` is the web app on its mock binding, so a reader can try Footnote with nothing to install. The whole app runs in the reader's tab as Ravi Kapoor, the admin of the invented company: Inbox, Ask, Context, Definitions, writing, review and publishing, and View as. Nothing runs behind it, so it costs nothing to serve, and each reader has a private copy that a reload starts again.

It says so on every screen: a bar over the app reads "This demo runs in your browser, on invented data. It resets when you reload, and its answers are scripted.", with a link to running it on your own computer. No agent can connect to a tab, so Connect an agent gives the quick start that runs it with Docker, in place of steps that could not work. Ask answers as the demo with no model does: the turns the service's scripted reader gave on the same data. Its four example questions answer as a local install does, with turns recorded on a newly seeded demo (`tests/web/integration/ask-demo-examples.test.ts`), so each gives the same state and the same items, in the same order and with the install's counts, in the browser and on your computer. It says so where a question is typed: a line over the box reads "No AI is connected in this demo, so Ask answers only its example questions.", an empty chat starts from those four questions, and any other question is answered that only they can be answered here, with the four to press and the way to ask your own (`demoAsk`). A real install never shows these.

`scripts/build-demo.ts` builds it from the repository's root with the app's own Vite, `VITE_BROWSER_DEMO=on` and the site's path as its base (`src/web/api/mock/browser-demo.ts`). That switch makes the mock tell the demo's present as the service seeds it ([the demo world](../docs/design/demo-world.md#14-the-demos-present)): the README's question reads Checked with the customs rule first, the store credit conflict is about the United Kingdom (`src/web/api/mock/data/credit-market.ts`), the world holds the seed's own items that the example answers name (`src/web/api/mock/data/seed-items.json`), and agents found what is written for orders in Spain, so no card or chart says they found nothing. `tests/integration/seed-demo.test.ts` fails when the seed answers an example question differently from the recording. `e2e/demo.spec.ts` checks it in a browser, at 390 and 1440 px, light and dark.

Search engines are asked to leave the demo out, so the landing page and the docs are what a search finds: `vercel.json` sends `X-Robots-Tag: noindex` for everything under `/demo/`, and the demo's page carries the same as a `robots` meta tag (`demoNoindex` in the root `vite.config.ts`, only when `VITE_BROWSER_DEMO=on`). It is a header and not a `Disallow` in `robots.txt`, because a crawler kept out by `robots.txt` never sees the header, and the demo is not in the sitemap. `test/demo-noindex.test.ts` holds this.

## The docs

The site publishes only pages written for the people who read it. `publishedPages` in `lib/pages.ts` is the list: the help pages and What's new, the Reference pages, the pages for running the service, and the connector pages. Every help page has to be on it. Each page's front matter says its group and order, and the sidebar follows them.

The sidebar is concept-led and nested one level, as Linear's is (`src/components/Sidebar.astro`, from `lib/menu.ts`). It opens with Get started, a label over its pages. Then come the app's own places, Ask, Context, Inbox, Definitions, Agents and Settings (docs/help's groups, `docGroups` in `src/domain/docs.ts`, which the app's Docs area draws too), each one row: its hub, the place's own page, which is the first page of its group and named as the place (`hubGroups` in `lib/pages.ts`). A hub's other pages show under it, set in, only while the hub or one of them is read, and the page read is lit. Its second half, Run and extend, holds the pages for people who run and extend the service: Run the service, Configure, Connectors and Reference. It is one collapsed group of collapsed groups, which opens on its own when the reader is on one of its pages (`runAndExtendGroups` in `lib/pages.ts`). A label is never a link. Starlight still works the sidebar out as groups, from each page's front matter, so Previous and Next follow its order; only the top of the list is drawn differently. Each hub and the two labels wear an icon, as the app's sidebar does, from the library the app uses and at its version: the app's own for Inbox, Ask, Context, Definitions, Settings and Agents, and two others for Get started and Run and extend (`lib/menu-icons.ts`). The page rows have none, and an icon is hidden from a screen reader, which meets the name alone. Over each page's title, a breadcrumb of two names where it sits: its hub, as a link, or its group's label, then the page; a hub and What's new have none. A row is a page's title, or its short `sidebar.label` when a page sets one (its title stays the heading and the `<title>`), so a row's name is kept short, mostly one to three words, and no two rows share a name; a page that names no product, in `docs/help`, cannot say Footnote, so the first row of Get started, What it is, is named without it.

The rest of `docs/` stays in the repository, `docs/contributing` among it, which holds what the published pages leave out: requirement ids, design reasons and source paths. A page that is not on the list is out of the sidebar, the search, `llms.txt`, `llms-full.txt` and the sitemap, and a published page that links to it opens it on GitHub. A group with no published page is left out of the sidebar, the docs' home and `llms.txt`.

### Ready for readers

`lib/reader-ready.ts` reads the Markdown of every published page in `npm run build`, so CI runs it too. A page fails when it holds:

- a requirement id: `FR-`, `NFR-`, `CON-` or `R-` and a number;
- a path to a repository file, such as `src/domain/words.ts`;
- dated history, such as a day of a month, or "since 0.1.0" or "v0.1". What's new is the one page exempt from this rule, because dated change is its job;
- a paragraph over 70 words, or more than four pieces of code in one paragraph.

It reads what a reader sees, so the address of a link does not count, but the words of a link do.

To publish a page, make it pass, then add it to `publishedPages`. Its group shows up on its own. A page that must name a source file does so through a link, whose address does not count. A command runs through an `npm run` script, not a path.

### Pictures and tabs

A picture is written as Markdown, named by its light file in `docs/images/docs`, and `lib/remark-footnote-docs.ts` draws it as a figure with its dark file beside it: the reader's theme shows one. A screen is drawn no wider than it was on screen, as it was taken at twice the pixels.

A `###` or `####` heading that asks a question, ending with a question mark, is drawn with what follows it as a question that opens to its answer (`lib/remark-footnote-docs.ts`), as a FAQ does. The heading stays a heading, so the page keeps its headings and addresses, and a link to one opens it. The app's Docs area shows the same words as plain sections.

A page outside `docs/help` can hold tabs, for real alternatives such as each agent's own steps: its `###` sections between `<!-- tabs -->` and `<!-- /tabs -->` become one tab each, named by its heading (`src/components/Tabs.astro`). The arrow keys, Home and End move between them. Without the script every section shows under its name, as it does on GitHub. The help pages hold no tabs, because the app's Docs area draws them too.

### Links

Pages keep the relative links that work on GitHub, and the build resolves them (`lib/links.ts`):

- a link to another page of the site opens on the site;
- a link to any other file of the repository, a page that is not published among them, opens on GitHub at the build's reference, so a release's pages open the files of that release;
- a link to a screen of the app keeps its words without a link, because the site knows no instance of the app. The `open:` button of a help page is left out for the same reason;
- a link to a file that does not exist stops the build.

After the build, `scripts/check-site.ts` reads the built pages, the landing page among them. It fails on a link or a heading that goes nowhere, on anything loaded from another host, on a `<title>` tag that reached a page's body, on a missing landing page, 404 page or `robots.txt`, on a missing `/sitemap-index.xml` when the build has an address, on a page missing from the docs or from `llms.txt`, and on a page that is an island: its own words, not the sidebar or the footer, link to no other page of the docs, or no other page's words link to it.

### For agents

Each version of the docs has its own `llms.txt` and `llms-full.txt` (`lib/llms.ts`), written by the functions that write the app's (`src/domain/docs.ts`), over every page of the docs. `/docs/llms.txt` is the newest release's.

Beside each page's title, **Copy as Markdown** copies the page as `llms-full.txt` gives it, for a reader who hands it to an agent. The Markdown is in the page, so copying asks no host for anything. Under each page, Edit page opens its Markdown on GitHub, on `main`, whichever version is read.

### The app's Docs area

The app carries the help pages and What's new in its own Docs area, drawn by its own components (`src/web/pages/docs.tsx`), so a team reads them without leaving the app or the network. It is built from the same Markdown in `docs/help` and the same pictures in `docs/images/docs` when the app is built, never from a copy, so each build of the app shows the pages of its own commit. Each of its pages opens with the release it describes, `Version 0.1`, as the version switcher here names its folders, and **Read the latest on the web**, the same page at `DOCS_URL` (`src/domain/brand.ts`), which opens the newest release.

`scripts/check-app-docs.ts` holds the two to the same words. It reads the app's docs as `npm run docs:build` writes them to `dist/docs`, with the app's components, and this site as `npm run build` writes it at the root of a host, and fails when:

- a page is in one and not the other: the app's are those its `llms.txt` lists, the site's those from `docs/help`;
- a page's title, its headings and their ids, its words, its pictures (their words and files) or its links to other pages differ;
- a picture's file is missing from either build, or a link of the app's goes to a page or a heading it does not have. `scripts/check-site.ts` checks the site's own links.

The app's own lists ([includes](../docs/help/README.md#includes-the-apps-own-lists)) are left out of the words, since the app draws each from its source and the site draws its Markdown, which the docs check holds to that source. Both mark them with `data-include`, and the app marks a page's lead and body with `data-docs`. CI runs the check in **The site**, after both builds. To run it yourself, from the repository root:

```sh
npm run docs:build && npm run site:build && npm --prefix site run check:app-docs
```

### Due for a check

Every published page says in its front matter the day someone last checked it against the app, `reviewed`. `lib/reviewed.ts` names each page checked more than 90 days ago as a warning, on the run's summary in CI, when the site is built. Such a page fails the build only when it names what the app no longer has, as far as a cheap read can tell: a setting, `FOOTNOTE_` and a name, that no code reads any more, or a link to a screen the app's router does not have. Tools are not read, as the pages also name Ask's own steps, which look like tools. A help page that links to a screen that is gone fails the docs check at any age.

To clear a warning, read the page against the app, mend what moved, and set `reviewed` to that day.

## The design

The whole site is in one design, the landing page's as it was approved: the landing page, every page of the docs and the 404 page.

- `shared/tokens.css` holds its palette, in light and dark: one near-black ramp in dark and its paper twin in light, hairlines, and the app's blue as the one accent. It has no highlighter yellow;
- `shared/fonts.css` holds its fonts: Inter for everything the site says, with its optical sizes, and JetBrains Mono for code;
- `shared/chrome.css` is the header, the buttons and the footer on every page, and `shared/Brand.astro`, `shared/ThemeToggle.astro` and `shared/SiteFooter.astro` are the logo, the theme button and the footer they draw. The landing page and the 404 page share one header (`landing/components/Header.astro`) and one reset (`landing/styles/base.css`); the docs draw Starlight's header in the same look, with the logo, a hairline and Docs, the search box, GitHub, the theme and Try the demo;
- `landing/styles/landing.css` holds the landing page's own parts, and `landing/styles/not-found.css` the 404 page's: the landing page's closing screen, for an address that leads nowhere;
- `src/styles/theme.css` maps the tokens to Starlight's names and sets a page of the docs as the landing page sets its words: its headings and the dimmer line under a title, links on a hairline, a table as rows parted by hairlines, a note as a card a step lighter than the ground, and a page's footnotes as the accent's numbers. A code block is the landing page's terminal, a card on a hairline in the reader's theme (`astro.config.ts`), and a command shows no window around it. A table stands in a box that scrolls sideways when the table is wider than the page (`lib/remark-footnote-docs.ts`). The docs' diagrams are drawn in the same colours (`docs/images/docs`).

The theme is one for the whole site (`shared/theme.ts`), and the pick holds from the landing page to the docs and back. Without a pick every page opens dark, as the design was approved. `e2e/smoke.spec.ts` checks that the three kinds of page share the ground, the font, the logo and the button.

The ground is the dot field, 28 px apart. The landing page draws it on its first and last screens, in its stylesheet, and its first screen answers the pointer: `field` in `shared/ground.ts` draws a leader from the pointer to the window, a wave that runs out from the note when it lands or changes, and marks that land now and then and point at the window. The 404 page has the field across its window (`shared/ground.css`), and now and then a footnote mark lands on a dot beside the page's words, the dots around it light up in a ring, and a dotted leader runs toward the words (`ground` in the same file). Either draws only while something moves, rests while the tab is hidden, and is never made with reduced motion, so the still dots stay. The docs have no ground, so a page of the docs is calm to read: `e2e/docs-home.spec.ts` checks that and keeps screenshot baselines of the docs' home, as the landing page's spec does.

The header stays at the top of every page, blurred over the page, on a hairline.

## Settings

All are read when the site is built:

| Setting                 | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SITE_URL`              | Where the landing page is served, such as `https://footnote.example`. Every address of the site follows it: the path under the host, canonical addresses, the sitemap, the structured data that names the site to search engines and whole addresses in `llms.txt`. Empty: the root of any host, with no canonical addresses and no structured data. On Vercel it is the project's production address, or a preview's own, unless the project sets it |
| `DOCS_VERSION`          | The docs' folder in this build: `MAJOR.MINOR`, or `next`, which search engines are told to skip. Empty: the docs alone at `/docs/`                                                                                                                                                                                                                                                                                                                    |
| `DOCS_REF`              | The Git reference repository links open at, `main` by default                                                                                                                                                                                                                                                                                                                                                                                         |
| `DOCS_RELEASES`         | The folders of the releases whose docs the site carries beside this build, such as `0.1,0.2`. The docs of `next` say on every page that they follow main, ahead of any release, only once there is one. Empty: no banner                                                                                                                                                                                                                              |
| `FOOTNOTE_PRODUCT_NAME` | The product name in the docs' titles. A renamed build shows it in place of the logo                                                                                                                                                                                                                                                                                                                                                                   |
| `SITE_DEMO`             | `off` leaves [the browser demo](#the-browser-demo) out, as Vercel's build does for a release's docs. Empty or `on`: the build holds it, and needs the app's packages                                                                                                                                                                                                                                                                                  |

## Publishing on Vercel

The site is served by Vercel, from this repository, at https://getfootnote.io. `vercel.json` here sets it up for a project whose root directory is `site`: the Astro preset, `npm ci`, the build `scripts/vercel-build.ts` into `dist`, the ignored build step `scripts/vercel-ignore.ts`, the browser demo's address: any path under `/demo/` that is no file opens its page, so a reload keeps the screen the reader was on, and a permanent redirect from the project's old addresses, `getfootnote.vercel.app` and `footnote-six-gray.vercel.app`, to the same path on `getfootnote.io`. Vercel builds production from `main` and a preview for each pull request. How a maintainer connects the project is in [Releasing Footnote](../docs/releasing.md#the-site).

Every deployment builds the whole site:

1. this commit: the landing page, the browser demo as `/demo/`, built with the app's packages, which the build installs first, and its docs as `/docs/next/`, which search engines are told to skip. Its pages say they follow main only once a release has docs of its own (`DOCS_RELEASES`);
2. the docs of each release, the newest patch of each minor, as `/docs/MAJOR.MINOR/`. Each is built again from its own tag, with that tag's pages, code and lockfile and `SITE_DEMO=off`, so a release's docs stay as they were at its tag, while every folder takes the deployment's address. A tag from before the site has no `site/` folder and adds nothing;
3. `scripts/collect.ts` puts them together: `/docs/` opens the newest release, and so does every page named without a version. `/docs/versions.json` lists the folders for the switcher in the header, and `/docs/releases.json` the release tags the build looked at. `/sitemap-index.xml` names the landing page's sitemap and the newest release's docs sitemap, so a search engine finds both.

So a change to the docs in a pull request shows in that preview's `/docs/next/`, and in production's once it merges, and a release's docs show from its tag on. The ignored build step skips a push that changed nothing the site reads (`site/`, `docs/`, and the app's sources and packages, which the browser demo is built from). It still builds a redeploy, and a push made after a release that the live site has not looked at yet (`lib/vercel.ts`).

To build as Vercel does, run `node scripts/vercel-build.ts` here. It needs the network, for the release tags and their packages.

## A team without internet access

Either way, nothing in the browser needs a service.

1. **Download once.** Each GitHub Release has `footnote-docs-<version>.tar.gz`, the site with that release's docs, built to be served at the root of a host. Carry it in with the images, unpack it, and serve the folder with any static server.
2. **Build it yourself.** At the release tag, run `npm ci` and `npm --prefix site ci`, then `npm run site:build`, and copy `site/dist` to a static server. The build needs no network. The install needs an npm mirror that holds the platform packages of `pagefind` and `sharp`, and the app's own. With `SITE_DEMO=off` the site needs only its own packages and leaves the browser demo out.
