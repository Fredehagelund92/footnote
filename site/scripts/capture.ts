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
    README_BASE=http://localhost:5173 npm run capture -- readme   # the README's, from `footnote dev`

  The landing page's are taken in English, in light and dark, at 1280 x 800 and twice the pixels,
  with motion reduced; its tour shows three of the docs' beside them. The README's is one wide
  picture in light, as GitHub shows a README on white. The docs' are wide, in light and dark, each
  cropped to the part of the screen its page is about. The web build's demo is the invented
  company's. The pictures of the six hubs, and of Answer lines, are made from the docs' pictures
  after them: each cut to the part that matters, with one label pointing at one thing, in the site's
  blue. They need no running app, and their cuts are in source pixels, so look at them again after
  taking the docs' pictures.
*/

const base = process.env.BASE ?? 'http://localhost:5517'
const readmeBase = process.env.README_BASE ?? base
const out = join(import.meta.dirname, '../landing/captures')
mkdirSync(out, { recursive: true })
const readmePicture = join(import.meta.dirname, '../../docs/images/answer.png')
const docsOut = join(import.meta.dirname, '../../docs/images/docs')
const only = process.argv[2]
if (only && !['landing', 'readme', 'docs', 'hubs'].includes(only))
  throw new Error(
    `Take "landing", "readme", "docs", "hubs" or, with nothing named, all: not "${only}".`,
  )
const takes = (set: string) => !only || only === set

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
    ready: (p) =>
      p.getByRole('region', { name: 'As agents will read it, with the changes marked' }).waitFor(),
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
    ready: (p) => p.getByRole('region', { name: 'A draft, nobody has checked it' }).waitFor(),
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
    cut: { x: 0, y: 0, width: 1440, height: 784 },
    label: {
      words: 'Where the answer comes from',
      at: { x: 760, y: 648 },
      marks: { x: 44, y: 688, width: 1170, height: 72 },
    },
  },
  {
    name: 'answer-lines',
    from: 'ask-answer',
    // The answer line has who checked its notes beside it, so the label sits over that, to the
    // right of what Ask read.
    cut: { x: 0, y: 250, width: 1200, height: 432 },
    label: {
      words: 'The answer line',
      at: { x: 520, y: 298 },
      marks: { x: 44, y: 348, width: 196, height: 56 },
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
    cut: { x: 0, y: 674, width: 1440, height: 230 },
    label: {
      words: 'A metric, in the words of the tool that defines it',
      at: { x: 560, y: 807 },
      marks: { x: 70, y: 778, width: 402, height: 60 },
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

const screen = { width: 1280, height: 800 }

/**
 * The README's picture: Ask's answer to the question the README tells the reader to ask, with the
 * panel that shows the item its first sentence comes from, who owns it and when it was checked.
 * History is hidden, so the answer has room. The answer is the real demo's (`footnote dev`, so
 * README_BASE=http://localhost:5173): the web build's mock demo words that question another way.
 */
async function takeReadmePicture() {
  const context = await browser.newContext({
    viewport: { width: 1180, height: 860 },
    deviceScaleFactor: 2,
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  // The first visit signs in and lands on the Inbox, so Ask is opened from its sidebar.
  await page.goto(`${readmeBase}/inbox`)
  await page.getByRole('link', { name: 'Ask', exact: true }).first().click()
  const box = page.getByRole('textbox', { name: /Ask/ }).first()
  await box.waitFor()
  const note = page.getByRole('button', { name: 'Close this note' })
  if (await note.isVisible().catch(() => false)) await note.click()
  await page.getByRole('button', { name: 'Hide history' }).click()
  await box.fill('How did orders in Norway change in October 2026?')
  await box.press('Enter')
  // The first source is the customs item: it opens beside the answer.
  await page
    .getByRole('button', { name: /^Online sales to Norway stopped on 4 August 2026$/ })
    .first()
    .click()
  await page.getByText('owned by', { exact: false }).waitFor()
  await page.mouse.move(0, 859)
  await page.waitForTimeout(1200)
  // The panel's opening scrolls the answer to its end: back to the question.
  await page
    .getByText('How did orders in Norway change in October 2026?', { exact: true })
    .first()
    .evaluate((el) => {
      for (let up: Element | null = el; up; up = up.parentElement) up.scrollTop = 0
    })
  await page.waitForTimeout(400)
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
} finally {
  await browser.close()
}
