import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { chromium, type Page } from '@playwright/test'
import sharp from 'sharp'

/*
  Takes the pictures of the app again, from a running web build on the demo data: the landing
  page's, into landing/captures, the README's, into docs/images, and the docs' pictures of screens,
  into docs/images/docs (site/README.md, "The pictures"). In the repository's root:
  `npx vite build && npx vite preview --port 5517`; then here:

    npm run capture                      # or BASE=http://localhost:5517 npm run capture
    npm run capture -- landing           # only the landing page's; `-- readme` or `-- docs` the same
    npm run capture -- hubs              # only the hubs' pictures, from the docs' pictures as they are
    npm run capture -- demo              # Try the demo's strip, from the demo itself (below)

  The landing page's are taken in English, in light and dark, at 1280 x 800 and twice the pixels,
  with motion reduced; its tour shows three of the docs' beside them. The README's is one wide
  picture in light, as GitHub shows a README on white. The docs' are wide, in light and dark, each
  cropped to the part of the screen its page is about. The web build's demo is the invented
  company's. The pictures of the six hubs, and of Answer lines, are made from the docs' pictures
  after them: each cut to the part that matters, with one label pointing at one thing, in the site's
  blue. They need no running app, and their cuts are in source pixels, so look at them again after
  taking the docs' pictures.

  Try the demo's strip is taken only when named, from the demo as `docker compose up` serves it
  (DEMO_BASE, http://localhost:8080 by default), because Ask's two questions to try and their
  answers come from the service: the two questions, the Norway answer, and the one nobody wrote
  about, stacked with a numbered line over each, in light and dark.
*/

const base = process.env.BASE ?? 'http://localhost:5517'
const out = join(import.meta.dirname, '../landing/captures')
mkdirSync(out, { recursive: true })
const readmePicture = join(import.meta.dirname, '../../docs/images/answer.png')
const docsOut = join(import.meta.dirname, '../../docs/images/docs')
const only = process.argv[2]
if (only && !['landing', 'readme', 'docs', 'hubs', 'demo'].includes(only))
  throw new Error(
    `Take "landing", "readme", "docs", "hubs", "demo" or, with nothing named, all but "demo": not "${only}".`,
  )
const takes = (set: string) => (!only && set !== 'demo') || only === set

type Shot = {
  name: string
  path: string
  ready: (page: Page) => Promise<unknown>
  prepare?: (page: Page) => Promise<unknown>
  /** The part of the screen to keep. */
  clip: (page: Page) => Promise<{ x: number; y: number; width: number; height: number }>
}

const shots: Shot[] = [
  {
    name: 'item',
    path: '/context/itm_norway_stop',
    ready: (page) =>
      page.getByText('Parcels from webshops outside Norway', { exact: false }).waitFor(),
    prepare: async (page) => {
      const fold = page.getByRole('button', { name: 'Fold the panel' })
      if (await fold.isVisible().catch(() => false)) await fold.click()
    },
    // The item's sheet: from just left of its title to the folded panel's rail.
    clip: async (page) => {
      const box = (await page.getByRole('heading', { level: 1 }).first().boundingBox())!
      const x = Math.max(0, Math.round(box.x - 72))
      return { x, y: 48, width: 1280 - 48 - x, height: 752 }
    },
  },
  {
    name: 'observability',
    path: '/observability',
    ready: (page) => page.getByRole('heading', { level: 1 }).waitFor(),
    // The page without the app's sidebar.
    clip: async (page) => {
      const box = (await page.locator('main').first().boundingBox())!
      return { x: Math.round(box.x), y: 0, width: Math.round(1280 - box.x), height: 800 }
    },
  },
]

type Box = { x: number; y: number; width: number; height: number }

/** A part of the screen, with some room around it, kept inside the 1280 x 800 screen. */
async function around(page: Page, selector: string, room = 24): Promise<Box> {
  const box = (await page.locator(selector).first().boundingBox())!
  const x = Math.max(0, Math.round(box.x - room))
  const y = Math.max(0, Math.round(box.y - room))
  return {
    x,
    y,
    width: Math.min(1280, Math.round(box.x + box.width + room)) - x,
    height: Math.min(800, Math.round(box.y + box.height + room)) - y,
  }
}

/** The page under its header, without the app's sidebar. */
async function underHeader(page: Page): Promise<Box> {
  const box = (await page.locator('main').first().boundingBox())!
  return { x: Math.round(box.x), y: 48, width: Math.round(1280 - box.x), height: 752 }
}

/** The pictures of the docs' pages (docs/help/README.md, "Pictures"), each named for its page. */
const docsShots: Shot[] = [
  {
    name: 'setup',
    path: '/inbox?demo=setup',
    ready: (p) => p.getByText('Publish your names').waitFor(),
    clip: (p) => around(p, '[data-slot="card"]'),
  },
  {
    name: 'names',
    path: '/inbox?demo=names',
    ready: (p) => p.locator('#inbox-detail section').first().waitFor(),
    clip: (p) => around(p, '#inbox-detail', 0),
  },
  {
    name: 'ask-answer',
    path: '/ask?example=grounded',
    ready: (p) => p.getByText('Read as').waitFor(),
    prepare: (p) => p.getByRole('button', { name: 'Hide history' }).click(),
    // From under the header to just below the answer's buttons, without the box to ask in.
    clip: async (p) => {
      const box = await around(p, '[aria-label="Questions and answers"]')
      return until(p, { ...box, y: 48, height: 752 }, '[aria-label="Ask again"]', 'end')
    },
  },
  {
    name: 'item',
    path: '/context/itm_norway_stop',
    ready: (p) => p.getByText('Parcels from webshops outside Norway', { exact: false }).waitFor(),
    clip: underHeader,
  },
  {
    name: 'editor',
    path: '/context/new',
    // Write context opens on the empty form with writing help beside it: the picture is the form.
    ready: (p) => p.locator('[aria-label="Properties"]').waitFor(),
    prepare: async (p) => {
      const dock = p.getByRole('region', { name: 'Writing help' })
      await dock.getByRole('button', { name: 'Close the panel' }).click()
      await dock.waitFor({ state: 'detached' })
    },
    clip: underHeader,
  },
  {
    name: 'review',
    path: '/inbox/sug-ines/review',
    ready: (p) => p.locator('[aria-label="The source"]').waitFor(),
    clip: underHeader,
  },
  {
    name: 'inbox',
    path: '/inbox?card=sug-ines',
    ready: (p) => p.locator('#inbox-detail section').first().waitFor(),
    clip: (p) => around(p, '#inbox', 0),
  },
  {
    name: 'compare',
    path: '/context/conflicts/itm_france_switch_12.itm_france_switch_21',
    ready: (p) => p.getByRole('button', { name: 'Keep both' }).waitFor(),
    // The two items side by side, down to what can be done with each.
    clip: async (p) => until(p, await underHeader(p), 'button:has-text("Keep this one")', 'end', 8),
  },
  {
    name: 'agents',
    path: '/settings/agents',
    ready: (p) => p.getByRole('radiogroup', { name: 'Your AI' }).waitFor(),
    // The choice of agent, Claude's steps and the line that waits for the agent, above the technical terms.
    clip: async (p) =>
      until(p, await underHeader(p), 'p:has-text("In technical terms")', 'start', 12),
  },
  {
    name: 'approve',
    path: '/connect/approve?request=demo-agent-sign-in-waiting-for-your-answer0',
    ready: (p) => p.getByRole('button', { name: 'Allow', exact: true }).waitFor(),
    // The card with the logo above it.
    clip: async (p) => {
      const box = await around(p, '[data-slot="card"]', 32)
      return { ...box, y: 24, height: box.y + box.height - 24 }
    },
  },
  {
    name: 'integrations',
    path: '/settings/integrations',
    ready: (p) => p.getByRole('heading', { level: 1 }).waitFor(),
    // Connected and Available, above the last row's card.
    clip: async (p) =>
      until(
        p,
        await underHeader(p),
        '[data-slot="page-scroll"] >> text=Request an integration',
        'start',
        64,
      ),
  },
  {
    name: 'observability',
    path: '/observability',
    ready: (p) => p.getByRole('heading', { name: 'Questions per day' }).waitFor(),
    clip: underHeader,
  },
  {
    name: 'inbox-due',
    path: '/inbox?card=check-returns',
    ready: (p) => p.getByRole('button', { name: /^Still true/ }).waitFor(),
    clip: (p) => around(p, '#inbox-detail', 0),
  },
  {
    name: 'inbox-nothing-written',
    path: '/inbox?card=gap-spain',
    ready: (p) => p.getByText('After you publish', { exact: true }).first().waitFor(),
    clip: (p) => around(p, '#inbox-detail', 0),
  },
]

/** A part of the screen cut off where something on it ends, or just above where it starts. */
async function until(page: Page, box: Box, selector: string, at: 'end' | 'start', room = 24) {
  const mark = (await page.locator(selector).filter({ visible: true }).first().boundingBox())!
  const y = at === 'end' ? mark.y + mark.height + room : mark.y - room
  return { ...box, height: Math.round(Math.min(800, y) - box.y) }
}

/** The docs' pictures: wide, in light and dark, at most 1440 pixels across. */
async function takeDocsPictures() {
  mkdirSync(docsOut, { recursive: true })
  for (const colorScheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      locale: 'en-GB',
      timezoneId: 'Europe/London',
      colorScheme,
      reducedMotion: 'reduce',
    })
    for (const shot of docsShots) {
      const page = await context.newPage()
      await page.goto(base + shot.path)
      await shot.ready(page)
      await shot.prepare?.(page)
      await page.mouse.move(0, 799)
      await page.waitForTimeout(1200)
      const png = await page.screenshot({ clip: await shot.clip(page) })
      const name = `${shot.name}-${colorScheme}.webp`
      await sharp(png)
        .resize({ width: 1440, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(join(docsOut, name))
      console.log('took', name)
      await page.close()
    }
    await context.close()
  }
}

/** A point on a docs picture, in its pixels: twice the screen's. */
type Point = { x: number; y: number }
type Part = Point & { width: number; height: number }

type HubPicture = {
  name: string
  /** The docs' picture it is cut from, by its name. */
  from: string
  /** The part to keep, in the picture's pixels. */
  cut: { x: number; y: number; width: number; height: number }
  /** The one label: its words, where the middle of its left edge sits, and the part it marks. */
  label: { words: string; at: Point; marks: Part }
}

/** The pictures under the opening of each hub (docs/help/README.md, "Pictures"), and of Answer lines. */
const hubPictures: HubPicture[] = [
  {
    name: 'hub-ask',
    from: 'ask-answer',
    cut: { x: 0, y: 0, width: 1440, height: 720 },
    label: {
      words: 'Where the answer comes from',
      at: { x: 900, y: 655 },
      marks: { x: 44, y: 620, width: 790, height: 72 },
    },
  },
  {
    name: 'answer-lines',
    from: 'ask-answer',
    cut: { x: 0, y: 250, width: 1200, height: 360 },
    label: {
      words: 'The answer line',
      at: { x: 300, y: 303 },
      marks: { x: 44, y: 276, width: 196, height: 56 },
    },
  },
  {
    name: 'hub-context',
    from: 'item',
    cut: { x: 0, y: 0, width: 1440, height: 1000 },
    label: {
      words: 'Who checked it, and when',
      at: { x: 1030, y: 929 },
      marks: { x: 104, y: 906, width: 566, height: 46 },
    },
  },
  {
    name: 'hub-inbox',
    from: 'inbox',
    cut: { x: 606, y: 0, width: 834, height: 940 },
    label: {
      words: 'A suggestion waiting for you',
      at: { x: 900, y: 118 },
      marks: { x: 644, y: 96, width: 222, height: 44 },
    },
  },
  {
    name: 'hub-definitions',
    from: 'ask-answer',
    cut: { x: 0, y: 610, width: 1440, height: 230 },
    label: {
      words: 'A metric, in the words of the tool that defines it',
      at: { x: 560, y: 743 },
      marks: { x: 70, y: 714, width: 402, height: 60 },
    },
  },
  {
    name: 'hub-agents',
    from: 'agents',
    cut: { x: 0, y: 0, width: 1440, height: 560 },
    label: {
      words: 'Choose your agent, then follow its steps',
      at: { x: 780, y: 161 },
      marks: { x: 56, y: 136, width: 662, height: 52 },
    },
  },
  {
    name: 'hub-settings',
    from: 'integrations',
    cut: { x: 0, y: 0, width: 1440, height: 510 },
    label: {
      words: 'When each tool was last read',
      at: { x: 860, y: 289 },
      marks: { x: 948, y: 350, width: 268, height: 44 },
    },
  },
]

/** The site's blue, and the words on it, in each theme (shared/tokens.css). */
const labelColours = {
  light: { blue: '#2c5dbd', words: '#ffffff', ring: 'rgba(44, 93, 189, 0.06)' },
  dark: { blue: '#7aa2f0', words: '#08090a', ring: 'rgba(122, 162, 240, 0.08)' },
}

const inter = createRequire(import.meta.url).resolve(
  '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
)

/**
 * Each hub's picture: its cut of a docs' picture, drawn at its screen size with the label over it
 * in Inter, and a hairline from the label to a box round the part it marks, taken at twice the
 * pixels again, so it is as sharp as the picture it comes from.
 */
async function drawHubPictures() {
  const font = readFileSync(inter).toString('base64')
  for (const theme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ deviceScaleFactor: 2 })
    const page = await context.newPage()
    const colours = labelColours[theme]
    for (const hub of hubPictures) {
      const { cut, label } = hub
      const part = await sharp(join(docsOut, `${hub.from}-${theme}.webp`))
        .extract({ left: cut.x, top: cut.y, width: cut.width, height: cut.height })
        .png()
        .toBuffer()
      const at = { x: (label.at.x - cut.x) / 2, y: (label.at.y - cut.y) / 2 }
      const marks = {
        x: (label.marks.x - cut.x) / 2,
        y: (label.marks.y - cut.y) / 2,
        width: label.marks.width / 2,
        height: label.marks.height / 2,
      }
      await page.setViewportSize({ width: cut.width / 2, height: cut.height / 2 })
      await page.setContent(`<!doctype html>
<style>
  @font-face { font-family: Inter; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; }
  * { margin: 0; }
  body { position: relative; width: ${cut.width / 2}px; height: ${cut.height / 2}px; overflow: hidden; }
  img { display: block; width: 100%; height: 100%; }
  svg { position: absolute; inset: 0; }
  span { position: absolute; left: ${at.x}px; top: ${at.y}px; transform: translateY(-50%);
    padding: 3px 10px; border-radius: 999px; background: ${colours.blue}; color: ${colours.words};
    font: 510 13px/20px Inter; white-space: nowrap; }
</style>
<img src="data:image/png;base64,${part.toString('base64')}" alt="">
<svg viewBox="0 0 ${cut.width / 2} ${cut.height / 2}"><line id="line" stroke="${colours.blue}" stroke-width="1.5"/>
<rect x="${marks.x}" y="${marks.y}" width="${marks.width}" height="${marks.height}" rx="8" fill="${colours.ring}" stroke="${colours.blue}" stroke-width="1.5"/></svg>
<span>${label.words}</span>`)
      await page.evaluate(() => document.fonts.ready)
      // The hairline runs between the nearest edges of the label and the part it marks.
      await page.evaluate((part) => {
        const box = document.querySelector('span')!.getBoundingClientRect()
        const clamp = (value: number, low: number, high: number) =>
          Math.min(Math.max(value, low), high)
        const from = {
          x: clamp(box.left + box.width / 2, part.x, part.x + part.width),
          y: clamp(box.top + box.height / 2, part.y, part.y + part.height),
        }
        const line = document.getElementById('line')!
        line.setAttribute('x1', String(from.x))
        line.setAttribute('y1', String(from.y))
        line.setAttribute('x2', String(clamp(from.x, box.left, box.right)))
        line.setAttribute('y2', String(clamp(from.y, box.top, box.bottom)))
      }, marks)
      const name = `${hub.name}-${theme}.webp`
      await sharp(await page.screenshot())
        .webp({ quality: 80 })
        .toFile(join(docsOut, name))
      console.log('drew', name)
    }
    await context.close()
  }
}

/** Try the demo's strip: what each step shows, over the part of Ask that shows it. */
const demoSteps = [
  'Open Ask. Two questions to try wait for a press.',
  'The Norway question: Checked, with the customs rule first.',
  'The one nobody wrote about: Not found.',
]

/**
 * Try the demo's strip (docs/try-the-demo.md), from the running demo: Ask with its two questions
 * to try, then each question's answer down to the words that matter, stacked with a numbered
 * line over each, as one picture for each theme. It is taken in a phone's width, so the app's words
 * stay large enough to read when the docs show it on a phone.
 */
async function takeDemoStrip() {
  const demo = process.env.DEMO_BASE ?? 'http://localhost:8080'
  const font = readFileSync(inter).toString('base64')
  for (const colorScheme of ['light', 'dark'] as const) {
    const phone = { width: 480, height: 900 }
    const context = await browser.newContext({
      viewport: phone,
      deviceScaleFactor: 2,
      locale: 'en-GB',
      timezoneId: 'Europe/London',
      colorScheme,
      reducedMotion: 'reduce',
    })
    const page = await context.newPage()
    // The demo opens as its admin on its own, and lands on the Inbox.
    await page.goto(`${demo}/`)
    await page.waitForURL(/\/inbox/, { timeout: 120_000 })
    await page.goto(`${demo}/ask`)
    const heading = page.getByRole('heading', { name: /^What do you want to know/ })
    const tries = page.getByRole('group', { name: 'Questions to try' })
    await tries.waitFor()
    await page.mouse.move(0, phone.height - 1)
    const column = (await tries.boundingBox())!
    const x = Math.max(0, Math.round(column.x - 16))
    const width = Math.min(phone.width - x, Math.round(column.width + 32))
    /** The column from the top of one part to the bottom of another, with room around. */
    const between = async (top: Box, bottom: Box, below = 20, above = 20) => {
      const y = Math.round(top.y - above)
      return { x, y, width, height: Math.round(bottom.y + bottom.height + below - y) }
    }
    const shots: Buffer[] = []
    shots.push(
      await page.screenshot({
        clip: await between((await heading.boundingBox())!, column),
      }),
    )
    for (const [n, name] of [
      [0, /^Try:/],
      [1, /^Then try one nobody wrote about/],
    ] as const) {
      if (n > 0) await page.getByRole('button', { name: 'New chat' }).first().click()
      await page
        .getByRole('group', { name: 'Questions to try' })
        .getByRole('button', { name })
        .click()
      const turn = page.locator('[data-turn="0"]')
      await turn.locator('[aria-label="Ask again"]').waitFor({ timeout: 120_000 })
      await page.mouse.move(0, phone.height - 1)
      await page.waitForTimeout(1200)
      // The question, its answer line, and the answer's first item, or its one sentence.
      const words = turn.locator('[data-answer-words] > *')
      const count = await words.count()
      if (count === 0) throw new Error(`The answer to the question ${name} has no children to take`)
      const last = words.nth(Math.min(1, count - 1))
      shots.push(
        await page.screenshot({
          // Less room below and above, so the next part of the answer and the header stay out.
          clip: await between((await turn.boundingBox())!, (await last.boundingBox())!, 8, 12),
        }),
      )
    }
    const sizes = await Promise.all(shots.map((shot) => sharp(shot).metadata()))
    const ground = colorScheme === 'light' ? '#ffffff' : '#0f1011'
    const ink = colorScheme === 'light' ? '#101113' : '#f7f8f8'
    const blue = labelColours[colorScheme]
    await page.setViewportSize({ width: width + 48, height: 800 })
    await page.setContent(`<!doctype html>
<style>
  @font-face { font-family: Inter; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; }
  * { margin: 0; }
  body { background: ${ground}; padding: 24px; display: grid; gap: 24px; width: ${width}px; }
  p { display: flex; align-items: center; gap: 10px; font: 510 15px/24px Inter; color: ${ink}; margin-bottom: 10px; }
  b { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 999px;
    background: ${blue.blue}; color: ${blue.words}; font: 600 13px/1 Inter; }
  img { display: block; width: ${width}px; border-radius: 10px; outline: 1px solid ${colorScheme === 'light' ? '#d3d4d5' : '#2e2f31'}; }
</style>
${shots
  .map(
    (shot, i) =>
      `<section><p><b>${i + 1}</b>${demoSteps[i]}</p><img src="data:image/png;base64,${shot.toString('base64')}" width="${sizes[i]!.width! / 2}" alt=""></section>`,
  )
  .join('')}`)
    await page.evaluate(() => document.fonts.ready)
    const name = `try-the-demo-${colorScheme}.webp`
    await sharp(await page.screenshot({ fullPage: true }))
      .webp({ quality: 82 })
      .toFile(join(docsOut, name))
    console.log('took', name)
    await context.close()
  }
}

const screen = { width: 1280, height: 800 }

/**
 * The README's picture: Ask's answer on the demo, with the panel that shows where its first
 * sentence comes from, who checked that item and when. History is hidden, so the answer has room.
 */
async function takeReadmePicture() {
  const context = await browser.newContext({
    viewport: { width: 1180, height: 660 },
    deviceScaleFactor: 2,
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  await page.goto(`${base}/ask`)
  const box = page.getByRole('textbox', { name: /Ask/ }).first()
  await box.waitFor()
  await page.getByRole('button', { name: 'Hide history' }).click()
  await box.fill('Why did orders in Norway drop in August?')
  await box.press('Enter')
  // The answer's first sentence opens where it says that: the item, who checked it, the source.
  await page
    .getByRole('button', { name: /^Online sales to Norway stopped on 4 August 2026 under/ })
    .click()
  await page.getByText('In the context item, checked by Jon Abara').waitFor()
  await page.mouse.move(0, 659)
  await page.waitForTimeout(1200)
  // A hairline frame, so the white app keeps its edges on GitHub's white page.
  await sharp(await page.screenshot())
    .extend({ top: 2, bottom: 2, left: 2, right: 2, background: '#d0d4da' })
    .png({ palette: true, quality: 90 })
    .toFile(readmePicture)
  console.log('took', readmePicture)
  await context.close()
}

const browser = await chromium.launch()
try {
  if (takes('landing'))
    for (const colorScheme of ['light', 'dark'] as const) {
      const context = await browser.newContext({
        viewport: screen,
        deviceScaleFactor: 2,
        locale: 'en-GB',
        timezoneId: 'Europe/London',
        colorScheme,
        reducedMotion: 'reduce',
      })
      for (const shot of shots) {
        const page = await context.newPage()
        await page.goto(base + shot.path)
        await shot.ready(page)
        await shot.prepare?.(page)
        await page.mouse.move(0, screen.height - 1)
        await page.waitForTimeout(1200)
        const png = await page.screenshot({ clip: await shot.clip(page) })
        const name = `${shot.name}-${colorScheme}.webp`
        await sharp(png).resize({ width: 1600 }).webp({ quality: 78 }).toFile(join(out, name))
        console.log('took', name)
        await page.close()
      }
      await context.close()
    }
  if (takes('readme')) await takeReadmePicture()
  if (takes('docs')) await takeDocsPictures()
  if (takes('hubs')) await drawHubPictures()
  if (takes('demo')) await takeDemoStrip()
} finally {
  await browser.close()
}
