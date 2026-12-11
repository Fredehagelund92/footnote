// The browser demo (site/README.md, "The browser demo"): the web app on this mock binding, built
// with VITE_BROWSER_DEMO=on and published under the public site at /demo/. It runs in the
// visitor's tab on the invented company, with nothing behind it, so it says so on every screen
// (demo-bar.ts), and where the app would connect an agent it says how to run Footnote on your
// computer instead. Every other build leaves it out: the switch is a constant Vite writes in, so
// what only it uses is dropped there.

import { DOCS_URL, REPOSITORY_URL } from '@domain/brand'

/** Whether this build is the browser demo. (The golden specs load the mock's data under Node, where there is no import.meta.env.) */
export const browserDemo =
  (import.meta.env ? (import.meta.env.VITE_BROWSER_DEMO as string | undefined) : undefined) === 'on'

/** The quick start in the docs: the demo on your own computer, with Docker, and an agent connected. */
const tryTheDemo = `${DOCS_URL}/try-the-demo/`

/** What the bar over every screen says, and where it leads. */
export const demoBar = {
  label: 'About this demo',
  lead: 'This demo runs in your browser, on invented data.',
  rest: 'It resets when you reload, and its answers are scripted.',
  link: 'Run it on your computer',
  href: tryTheDemo,
} as const

/** What Connect an agent says in its place: nothing here for an agent to reach, and the way to one. */
export const onYourComputer = {
  line: 'This demo runs in your browser, so no agent can connect to it. To connect one, run it on your computer with Docker:',
  /** The quick start, as the README's Try it gives it. */
  commands: [`git clone ${REPOSITORY_URL}.git && cd footnote`, 'docker compose up'],
  link: 'How to run it and connect Claude Code',
} as const

/**
 * What Ask says in the demo, where no model reads a question: the line over the box, the four
 * questions it starts from (each with a turn recorded on the demo's world, ask-live.ts), and its
 * answer to a question it holds no turn for, which offers those four again.
 */
export const demoAsk = {
  notice: 'No AI is connected in this demo, so Ask answers only its example questions.',
  questions: [
    'How did orders in Norway change in October 2026?',
    'Do United Kingdom orders include gift-card money?',
    'Why did Norway returns drop at the end of April?',
    'How did orders in Spain change in October 2026?',
  ],
  other: [
    'Here Ask can answer only the example questions below: no model is connected to read a new one.',
    'To ask your own questions, run it on your computer and connect your own model.',
  ],
} as const
