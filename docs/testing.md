# Tests

What each test suite covers and how to run it. `npm run check` runs what CI runs, except the browser tests.

`npm test` runs the service's tests without a database. `npm run test:integration` runs the
tests that need PostgreSQL 18, against `TEST_DATABASE_URL` (default
`postgres://localhost:5432/postgres`, a superuser); CI runs them against a PostgreSQL 18 container.

## Tests

- **Unit (Vitest).** The web app's own units in `tests/web`: the mock binding against the
  `FootnoteApi` conformance suite (`tests/web/conformance/footnote-api.ts`), the http binding's mapping of
  the service's answers, the router, the theme bootstrap and the rules in `lib`. The pure domain
  in `tests/server/domain`.
- **Service (Vitest).** Configuration, health checks, request logs without headers or query
  strings, the API's sign-in, validation and typed errors, the generated API files, job and
  connector status rules, the operations endpoints, and the real entry point started with Node.
  `tests/integration` adds a real PostgreSQL 18, runs the conformance suite through the http
  binding (`tests/web/integration`), and runs the job runner under the API role: schedules, retries and the failure alert,
  retention, partitions and the watchdog.
- **Security suite (Vitest, PostgreSQL).** Generated from the contract, so a new operation is
  covered without a new test: `authorization.test.ts` sends every API operation, the operations
  endpoints, `/metrics` and MCP as every role, and checks that a refusal is 401 or 403 and changes
  nothing, that every state-changing request needs an allowed Origin and the session's CSRF token,
  and that the trace-level log of it all holds no credential and no person. `injection.test.ts`
  puts SQL, wildcards and control characters into every parameter of every reading operation and
  every MCP tool. `small-counts.test.ts` checks that a topic asked about fewer than five times
  shows on no surface a reader can reach. The anonymity canary (`canary.test.ts`) also searches a
  real `pg_dump` and `/metrics`. Prompt injection with the mock model is in
  `tests/server/evals/models.test.ts`; rate limits in the MCP conformance
  tests and, for the web API, `tests/server/rate-limit.test.ts` and
  `tests/integration/rate-limit.test.ts`. Scanning is in
  [Security](security.md#what-is-scanned) and the restore drill in
  [Back up, restore and upgrade](back-up-restore-and-upgrade.md#the-restore-drill).
- **Docs check (Vitest).** `tests/web/docs.test.ts` reads every page of the web app's documentation in
  `docs/help` (`docs/help/README.md`, "The docs check"): the fourteen Help pages and What's new, their
  links, the app's own lists they include, and every bold control, which must have a row in
  `tests/e2e/docs-controls.ts`; `tests/e2e/docs-controls.spec.ts` draws each row's screen
  in the browser and finds the control on it. `npm run docs:sync` mends an include that is out of date.
- **The public site (Vitest, the build and a smoke test).** `site/test` tests the site's own code.
  Its build fails on a published page that is not ready for readers, then reads the built pages,
  the landing page among them, and fails on a link or heading that goes nowhere.
  `site/e2e/smoke.spec.ts` opens the landing page and the docs at 390 and 1440 px, light and dark,
  and fails on a console error, a request to another host, a page that scrolls sideways or a
  serious axe finding, and checks that the landing page, the docs and the 404 page are set in one
  design ([the site](../site/README.md)). `site/e2e/landing.spec.ts` opens the landing
  page's four questions by mouse, keyboard and typing, and checks the finished state with reduced
  motion, axe at WCAG 2.2 AA, the dotted leaders starting at their numbers with motion, the
  definitions window (a metric opened from its list and from the tree of what moves another, and a
  dimension on its values) and the tour, the Slack thread section's finished state, its phone layout and its
  play with motion, the meaning section's question following a drag along the line, the two chats that open the
  page (with and without Footnote, the footnote under the second) finished, stacked on a phone and played as the page opens with a replay, the notes section (the Norway note and four questions, each ending in Sent, Not sent or Sent and marked Outdated) finished, stacked on a phone and played one row after another, the install
  words before the release, and screenshots. `site/e2e/docs-home.spec.ts` opens
  the docs' home and a page of the docs and checks they have no dot ground and no canvas, and that
  a table keeps the width of the page, with screenshots in light and dark at 390 and 1440 px. The app's `npm test` leaves the site out;
  CI runs it in its own job.
- **Module boundaries (Vitest).** `tests/lint/boundaries.test.ts` lints a fixture tree that breaks
  each boundary and expects each break to be reported.
- **Guard rails (Vitest).** `tests/lint/web-guard-rails.test.ts` and `tests/lint/guard-rails.test.ts`
  lint deliberately wrong components and CSS and expect each rule to report them with a clear
  message; `tests/lint/web-class-rules.test.ts` runs the class rules against samples. If you
  loosen a rule, these fail first.
- **Golden job specs (Playwright).** `tests/e2e`: the job specs J1 to J41 (`j<n>-<name>.spec.ts`), the
  motion journey again under reduced motion, on a production build with the mock binding
  (`npm run test:e2e`), and those whose screens are wired in http mode against the service
  (`npm run test:e2e:golden-http`). An agent's consent page runs a real OAuth round trip in http
  mode, and `calls.spec.ts` holds the calls one Inbox load makes.
- **axe (Playwright).** WCAG 2.2 AA through axe on every place of the app, at 390 and 1440 wide,
  in light and dark (`tests/e2e/axe.spec.ts`).
- **Screenshot baselines (Playwright).** The Inbox pane at 1440 and 390 wide, light and dark, for a
  suggestion, a conflict, a Nothing written yet draft and a card with no answers to compare
  (`tests/e2e/visual-inbox-pane.spec.ts`), and Observability's Overview as it opens, narrowed to
  Not found and at its topics (`tests/e2e/visual-overview.spec.ts`), mock build only. Each platform
  keeps its own baselines;
  where one has none yet the check skips and says so, and `--update-snapshots` on that platform
  writes them for review in a pull request.
- **The demo install (Playwright).** `tests/e2e-seed` signs in on what `docker compose up` gives a
  new install and checks that every main screen draws on its data, with no call refused
  (`npm run test:e2e:seed`). Its 1,500 items are also where a long list's cost shows, which the
  mock's 25 hide: Context must draw its first rows within 500 ms of a click, hold no task over
  200 ms in the five seconds after, and read no second `/library` (`context-rows.spec.ts`).
- **An own manifest to a Checked answer (Playwright).** `tests/e2e-own` starts from an empty
  database with no demo: it connects an invented dbt project through the app, publishes the names its
  read made, publishes a context item about one of its metrics, and gets Checked from `get_context`
  and from Ask (`npm run test:e2e:own`, on a database `npm run db:migrate` prepared with
  `SEED_DEMO=off`). It is the one journey that does not start from seeded names.
