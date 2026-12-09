# The documentation

These Markdown files are the documentation of the web app (`src/web`). The same files make the app's Docs area, at `/docs`, the static docs site that `npm run docs:build` writes to `dist/docs`, with its search and its index for agents, `llms.txt`, and the help pages of the public docs ([the site](../../site/README.md#the-docs)). A page changes in the same pull request as the screen, word or tool it describes.

## The pages

Groups follow the app's own places: Get started, then Ask, Context, Inbox, Definitions, Agents and Settings. A place's first page is its hub: named as the place, it opens in one line of 20 words or fewer, then its picture, an Overview of two or three sentences, what the place holds, and a line and a Read more link for each other page of its group. The public site draws the hub as one row with its pages under it, and adds its own pages ([the site](../../site/README.md#the-docs)).

| Page                                                  | Group          |
| ----------------------------------------------------- | -------------- |
| [What it is](what-it-is.md)                           | Get started    |
| [Set up your workspace](set-up-your-workspace.md)     | Get started    |
| [Ask](ask-a-question.md)                              | Ask            |
| [Answer lines](answer-lines.md)                       | Ask            |
| [Chats and privacy](privacy.md)                       | Ask            |
| [Context](context.md)                                 | Context        |
| [Write context](write-context.md)                     | Context        |
| [Write with your agent](write-with-your-agent.md)     | Context        |
| [Writing help](writing-help.md)                       | Context        |
| [Domains and owners](domains-and-owners.md)           | Context        |
| [Inbox](inbox.md)                                     | Inbox          |
| [Review a suggestion](review-a-suggestion.md)         | Inbox          |
| [Publish without review](publish-without-review.md)   | Inbox          |
| [Nothing written yet](when-nothing-is-written-yet.md) | Inbox          |
| [Rechecks](keep-context-up-to-date.md)                | Inbox          |
| [Decide a conflict](decide-a-conflict.md)             | Inbox          |
| [Definitions](definitions.md)                         | Definitions    |
| [Synonyms](synonyms.md)                               | Definitions    |
| [Families and variants](metric-variants.md)           | Definitions    |
| [Agents](agents.md)                                   | Agents         |
| [Connect an agent](connect-an-agent.md)               | Agents         |
| [Agent tools](tools.md)                               | Agents         |
| [Settings](settings.md)                               | Settings       |
| [Integrations](integrations.md)                       | Settings       |
| [Observability](see-what-agents-asked.md)             | Settings       |
| [General](general.md)                                 | Settings       |
| [What's new](changelog.md)                            | (its own page) |

## How a page is made

A page is one file named by its slug, which is also its address: `privacy.md` opens at `/docs/privacy`. It starts with front matter:

```yaml
---
title: Connect an agent # at most 40 characters
line: One prompt for Claude, Cursor or another agent, and what approving does. # at most 120
group: Agents # Get started | Ask | Context | Inbox | Definitions | Agents | Settings
order: 2 # its place in the group
minutes: 3 # reading time: its words divided by 200, rounded up
reviewed: 2026-10-27 # the day someone last checked it against the app
open: # the screen the page is about, opened from beside its title
  label: Open Agents and access
  href: /settings/agents
does: # optional: the quick actions a ## section explains, by the section's anchor
  paste-the-prompt: connect_agent
---
```

The title comes from the front matter, so the body has no `#` heading. The body opens with one paragraph, the lead, shown under the title. Sections are `##` headings, which the page's "On this page" list shows, and `###` below them.

Every page about a screen has `open:`, and says early where to start: the screen to open and the control to choose there, such as "Open **Context** and choose **Write context**". The few pages about no one screen, such as What it is, have none, and the docs check lists them.

`does:` names, for a `##` section that explains how to do something, the quick action it explains, one of `src/domain/actions.ts`, or a list of them, such as `families: [pick_usual_variant, family_meaning]`. Ask's help read gives them with each part it finds: when an answer says how to do it, Ask offers a button that opens that screen, or says who does it to someone who may not. The check fails when a key is no `##` heading of the page, or a value is no action.

The docs draw only what the pages use, and refuse the rest when the app is built:

- Paragraphs, lists, tables, **bold**, _italics_ and `code`. A numbered list shows as steps.
- A note: a quote whose first words are its title in bold, with a full stop: `> **Disconnecting.** Disconnect an agent from Connected agents.` A page boxes one note where it says who can do something, such as `> **Owners of the domain only.**`.
- A question a reader asks, as a `###` heading that ends with a question mark, under a `##` section such as When an answer is wrong. The docs site draws each as a question that opens to its answer, as a FAQ does; the heading and its address stay, and a link to it opens it.
- A how-to that starts with numbered steps of four to eight words each, such as `1. Open **Context**.`, with what to know about them in the paragraph after.
- A code block that says what it is: ` ```text title="The prompt, exactly as the app shows it" `.
- Links to another page, as `write-context.md` or `write-context.md#the-four-kinds`; to a screen of the app, as `/settings/agents`; or to a web address, as `https://...`. A link to a page or a heading that does not exist fails the build.

- A picture of a screen or a diagram, alone in its paragraph, named by its light file in `docs/images/docs`, with words that say what it shows: `![The Inbox card for an item needing a recheck, with Still true at its foot.](../images/docs/inbox-due-light.webp)`. The file beside it with `-dark` in place of `-light` is the same picture in dark, and the Docs area and the docs site each show the one of the reader's theme.

No HTML, other than an include.

## Pictures

A picture shows the screen a page is about, so a reader knows it when they see it. Each hub, and Answer lines, has one under its opening: the part of a screen that matters, cut from the docs' own pictures, with one label in the site's blue (`hub-ask-light.webp` and the like), which `npm run capture -- hubs` in `site/` draws again. Screens are WebP files taken from the demo's invented company, never from real data, by `npm run capture -- docs` in `site/` ([the site](../../site/README.md#the-pictures)), which takes each in light and in dark. Take them again when the screen they show changes. A diagram is an SVG file, drawn by hand in the site's colours, one for each theme, with its words as real text.

The docs check fails when a picture's file, or its dark one, is not there, and when a file in `docs/images/docs` is no page's picture.

## Includes: the app's own lists

Where a page shows one of the app's own lists, it names it with an include, so a change in the app changes the page:

```markdown
<!-- include answer-lines -->

| The line | What it means | What you do |
| ...

<!-- /include -->
```

The Docs area and the docs site draw the list from its source in the app. What stands between the two markers is the same list as Markdown, for GitHub and for agents (`llms-full.txt`). Never edit it by hand: `npm run docs:sync` writes it, and the docs check fails when it is not current.

| Include              | What it shows                              | Its source                    |
| -------------------- | ------------------------------------------ | ----------------------------- |
| `setup-steps`        | The setup checklist's four steps           | `src/web/lib/setup.ts`        |
| `prompt`             | The prompt that connects an agent          | `src/web/lib/agent-prompt.ts` |
| `checks`             | What to check when nothing signs in        | `src/web/lib/agents.ts`       |
| `kinds`              | The four kinds of context, with their hint | `src/web/model/items.ts`      |
| `word: Context item` | One of the ten words, with its sentence    | `src/web/lib/help-content.ts` |
| `answer-lines`       | The six answer lines                       | `src/web/lib/help-content.ts` |
| `words`              | The ten words                              | `src/web/lib/help-content.ts` |
| `tools`              | The five agent tools                       | `src/web/lib/agents.ts`       |

Help in the app (`/help`) shows the same answer lines and words, from the same lists.

## What's new

`changelog.md` lists the changes people notice, newest first. Each change is a `##` heading in plain words, then its day on a line of its own (`2026-10-23`), then a sentence or two on what changed.

Each release has one entry, written by hand before its release pull request merges. Its heading starts with the version, such as `## 0.2.0` or `## 0.1.0, the first release`, its day is the release's, and it says in three to six plain lines what the release brings. That entry is also the release's notes on GitHub ([Releasing Footnote](../releasing.md#the-version-number-and-the-changelog)). The full list of changes is `CHANGELOG.md`, which release-please makes from the commits.

## Writing rules

The words follow [Copy](../design/copy.md), the same rules as the screens:

1. Lead with the answer. One idea per sentence, in plain words, for readers whose first language is not English: no idioms, no contractions in labels.
2. One word per thing, the screen's word, from the glossary (`src/domain/words.ts`): "context item", "owner", "suggestion", "domain", "agent".
3. Bold is only for the words of a screen, exactly as the screen writes them: **Copy prompt**. The docs check fails when a bold phrase has no row in `tests/e2e/docs-controls.ts`, and that row's browser check fails when the control is not drawn on its screen.
4. Never name the product in a sentence: write "it", "agents" or "your workspace". Commands and addresses keep their names.
5. Never promise what is not built, and never write "soon".
6. Plain hyphens, never an em dash, and British spelling.
7. Write for the reader, as the public site requires of every page it publishes ([the site](../../site/README.md#ready-for-readers)): no requirement ids, no paths to repository files, no dated history outside What's new, no paragraph over 70 words and no paragraph that is mostly code. Its build fails on any of them.

## The docs check

`tests/web/docs.test.ts` runs with the unit tests and fails when:

- a page cannot be read: front matter missing a field or with a value outside the lists above, a `#` heading, no lead, a note without its title, a code block without its title, a picture without its words, its file or its dark file, or HTML
- a page or What's new is missing, or a page is not one of the twenty-six the test lists
- a page has no `open:` and is not one of the pages about no one screen that the test lists, or a `does:` names no `##` heading of its page or no action
- a link points at a page, a heading or a screen that does not exist
- an include's Markdown is not the app's list as it is now (`npm run docs:sync` mends it)
- a bold phrase has no row in `tests/e2e/docs-controls.ts` (the page, the screen and how it is drawn); `docs-controls.spec.ts` then opens each screen and fails when the control is not there
- a page uses a word the glossary retires, names the product, has an em dash or says "soon"
- `llms.txt` misses a page, or the search does not find a page by its words

## The app's Docs area and the public docs

Both read these files and their pictures when they are built, never a copy, so neither can fall behind the commit it was built from. The Docs area has the app's theme control and keeps the same choice as the rest of the app; each picture shows its file for that theme. Each of its pages opens with the release it describes and **Read the latest on the web**, the same page in the public docs, which have the newest release.

Two checks keep them the same, both in the CI job **The site** ([the site](../../site/README.md#the-apps-docs-area)):

- `npm --prefix site run check:app-docs`, after `npm run docs:build` and `npm run site:build`, fails when the two differ in their pages, a page's title, headings, words, pictures or links, when a picture's file is missing from either, or when a link of the app's goes nowhere.
- `npm run site:build` names each page whose `reviewed` day is more than 90 days old, as a warning, and fails for such a page when it names a setting no code reads or links to a screen the app no longer has ([the pages to recheck](../../site/README.md#due-for-a-check)).

## Build and preview the docs site

```sh
npm run docs:build     # the site in dist/docs: one HTML file per page, llms.txt and llms-full.txt
npm run docs:preview   # serves dist/docs at http://localhost:4176/docs/
```

On the site, each place is one row of the menu, its hub, with the icon of its place in the app and its other pages under it while one of them is read ([the menu](../../site/README.md#the-docs)). Every page is drawn ahead of time, so it reads with no script; the script adds the search (Command and K) and the copy buttons. Two settings, when it is built:

- `DOCS_BASE`: the path it is served under, `/docs` by default. `DOCS_BASE=` serves it at the root of its own host.
- `VITE_DOCS_APP_URL`: where the app is, for the links to its screens, when the site is hosted apart from it (`https://context.example.com`). By default the links stay on the site's own host, as when it is served beside the app.

`FOOTNOTE_PRODUCT_NAME` and `FOOTNOTE_SUPPORT_EMAIL` work as for the app ([Service settings](../configuration.md#the-product)). Any static host serves the result; a page is `privacy.html` for the address `/docs/privacy`, which GitHub Pages, Netlify and `vite preview` find by themselves (nginx: `try_files $uri $uri.html =404`).
