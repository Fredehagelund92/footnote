import { existsSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { releaseWords } from '../landing/release.ts'

/*
  The landing page on the built site: the first screen's four questions by mouse, keyboard and
  typing, what a reader with reduced motion gets, the leaders ending on their marks, the week
  picked along the Orders line by keys and by a drag, the definitions window and the tour, the
  exchange with an agent and its marks by pointer and keyboard, the prompt for your own agent and its copy button, the release switch as it is built, an axe pass at WCAG AA, and screenshot baselines. Fonts render a little differently on each system, so each platform keeps
  its own baselines (Playwright's default path ends in the platform's name). Where a platform has
  none yet the check says so and skips; `npm run test:smoke -- e2e/landing.spec.ts
  --update-snapshots` on that platform writes them, for review by eye in a pull request.
*/

const themes = ['dark', 'light'] as const
type Theme = (typeof themes)[number]

async function open(page: Page, theme?: Theme) {
  if (theme)
    await page.addInitScript((picked) => localStorage.setItem('footnote-theme', picked), theme)
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
}

/** No violation of WCAG 2.2 A or AA, of any impact. */
async function expectAxeClean(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target.join(' ')).join(', ')}`),
  ).toEqual([])
}

const win = (page: Page) => page.locator('#win')
const question = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Questions to try' }).getByRole('button', { name })
/** The answer on show: the thread and the notes beside it. */
const thread = (page: Page) => win(page).locator('.thread:not([hidden])')
const read = (page: Page) => win(page).locator('.read:not([hidden])')

const asked = [
  {
    q: 'How did orders in Norway change in October 2026?',
    line: 'Checked',
    notes: ['Online sales to Norway stopped on 4 August 2026'],
  },
  {
    q: "Why are Germany's orders low for yesterday?",
    line: 'Outdated',
    notes: ['Orders lags by one day in the source tool'],
  },
  {
    q: 'How are orders counted in the United Kingdom?',
    line: 'Conflict',
    notes: [
      'United Kingdom orders count store credit',
      'United Kingdom orders are card and cash payments only',
    ],
  },
  { q: 'Why did returns in Sweden jump in March 2023?', line: 'Not found', notes: ['No note'] },
] as const

async function expectAnswer(page: Page, a: (typeof asked)[number]) {
  await expect(thread(page).locator('.q')).toHaveText(a.q)
  await expect(thread(page).locator('.state .badge')).toHaveText(a.line)
  for (const note of a.notes)
    await expect(read(page).getByRole('heading', { name: note, exact: true })).toBeVisible()
}

test('opens dark without a pick, and light once the reader picked light', async ({ page }) => {
  await open(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await open(page, 'light')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test("opens on Norway's answer, finished, with no canvas and nothing moving", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    await expect(page.locator('html')).not.toHaveClass(/\banim\b/)
    await expect(page.locator('canvas')).toHaveCount(0)
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
    await expectAnswer(page, asked[0])
    await expect(
      thread(page).getByText('This may reflect weaker marketing performance.'),
    ).toBeVisible()
    await expect(thread(page).locator('.ans')).toBeVisible()
    // Everything below the first screen is there at once, too.
    await expect(page.locator('#h-close')).toBeVisible()
    await expect(page.locator('.rv:not(.in)')).toHaveCount(0)
    await expect(win(page).locator('.wires path')).toHaveCount(1)
  })

  for (const width of [390, 1440])
    for (const theme of themes)
      test(`passes axe at AA with each answer, at ${width} in ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await open(page, theme)
        await expectAxeClean(page)
        for (const a of asked.slice(1)) {
          await question(page, a.q).click()
          await expectAnswer(page, a)
          await expectAxeClean(page)
        }
      })
})

test('with motion, the opening asks Norway and its leader ends on its number', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await expect(page.locator('html')).toHaveClass(/\banim\b/)
  await expect(page.locator('#hero canvas.field')).toHaveCount(1)
  await expect(win(page)).toHaveClass(/\bwired\b/, { timeout: 15_000 })
  await expectAnswer(page, asked[0])
  await question(page, asked[2].q).click()
  await expect(win(page)).toHaveClass(/\bwired\b/, { timeout: 15_000 })
  await expect(win(page).locator('.wires path')).toHaveCount(2)
  // Once every step has settled, so the numbers are where they stay.
  await page.waitForFunction(() => {
    const root = document.querySelector('#win')
    return !document.getAnimations().some((a) => {
      const target = (a.effect as KeyframeEffect | null)?.target
      return a.playState !== 'finished' && !!target && !!root?.contains(target)
    })
  })
  // Each leader starts beside its number in the answer, on its middle line.
  const gaps = await page.evaluate(() => {
    const box = document.querySelector('#win')!.getBoundingClientRect()
    const marks = [...document.querySelectorAll('#win .thread:not([hidden]) .ref[data-n]')]
    return [...document.querySelectorAll('#wires path')].map((path, i) => {
      const [x, y] = /^M(-?\d+),(-?\d+)/.exec(path.getAttribute('d')!)!.slice(1).map(Number)
      const r = marks[i]!.getBoundingClientRect()
      return Math.max(
        Math.abs(x! - (r.right + 6 - box.left)),
        Math.abs(y! - (r.top + r.height / 2 - box.top)),
      )
    })
  })
  for (const gap of gaps) expect(gap).toBeLessThanOrEqual(3)
})

test('with motion, the thread plays once into its answer, and a door picked plays its draft again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  const said = page.locator('#said-demo')
  await said.locator('.flow').scrollIntoViewIfNeeded()
  await expect(said.locator('.viaagent')).toHaveClass(/\bon\b/, { timeout: 15_000 })
  await expect(said.locator('[data-at]:not(.on)')).toHaveCount(0)
  await said.getByRole('tab', { name: /Hand it to your agent/ }).click()
  const lead = said.locator('#lead-agent')
  await expect(lead).toBeVisible()
  // The draft's pane starts again and finishes; the answer's pane stays as it was.
  await expect(said.locator('.p-draft [data-at]:not(.on)').first()).toBeAttached()
  await expect(said.locator('.p-answer [data-at]:not(.on)')).toHaveCount(0)
  await expect(said.locator('.p-draft .dfoot')).toHaveClass(/\bon\b/, { timeout: 15_000 })
  await expect(said.locator('[data-at]:not(.on)')).toHaveCount(0)
})

test.describe('the first screen', () => {
  test.use({ reducedMotion: 'reduce' })

  test('answers each of its four questions, by mouse and by keyboard', async ({ page }) => {
    await open(page)
    for (const a of asked.slice(1)) {
      await question(page, a.q).click()
      await expect(question(page, a.q)).toHaveAttribute('aria-pressed', 'true')
      await expectAnswer(page, a)
    }
    await question(page, asked[0].q).focus()
    await page.keyboard.press('Enter')
    await expectAnswer(page, asked[0])
    await page.keyboard.press('Tab')
    await page.keyboard.press('Space')
    await expectAnswer(page, asked[1])
    await expect(page.locator('#answer-live')).toHaveText(
      "Why are Germany's orders low for yesterday? Outdated: Some of this may be old.",
    )
  })

  test('matches a typed question by plain rules, and tells anything else that nothing is written', async ({
    page,
  }) => {
    await open(page)
    const box = page.getByRole('textbox', { name: 'A question about the demo company' })
    await box.fill('How are UK orders counted?')
    await box.press('Enter')
    await expect(thread(page).locator('.q')).toHaveText('How are UK orders counted?')
    await expect(thread(page).locator('.state .badge')).toHaveText('Conflict')
    await box.fill('Why did margin in Italy fall last week?')
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    await expect(thread(page).locator('.q')).toHaveText('Why did margin in Italy fall last week?')
    await expect(thread(page).locator('.state .badge')).toHaveText('Not found')
    await expect(thread(page)).toContainText('Nothing is written down about that on this page.')
    await expect(page.locator('#panel-title')).toHaveText('Nothing to read')
  })
})

const scrubber = (page: Page) => page.locator('#sb')
const weekPicked = (page: Page) => page.getByRole('slider', { name: 'The week asked about' })

/** The week the meaning section asks about, and what it shows for it. */
async function expectWeek(page: Page, day: string, line: 'Checked' | 'Not found', says: RegExp) {
  const sb = scrubber(page)
  await expect(sb.locator('.sb-q')).toContainText(
    `What happened to orders in Norway in the week of ${day}?`,
  )
  await expect(weekPicked(page)).toHaveAttribute('aria-valuetext', `Week of ${day}`)
  await expect(sb.locator('.sb-res .badge:visible')).toHaveText(line)
  await expect(sb.locator('.sb-says')).toHaveText(says)
}

const afterStop =
  /^Orders in Norway were almost nothing that week, because online sales there stopped on 4 August under a new customs rule\.1$/
const beforeStop = /^Orders in Norway were .+\. Nothing is written about that week\.$/

test('with motion, the meaning section walks over the stop once and ends Checked', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await scrubber(page).scrollIntoViewIfNeeded()
  await expect(scrubber(page)).toHaveClass(/\bglide\b/)
  await expect(scrubber(page)).not.toHaveClass(/\bglide\b/, { timeout: 10_000 })
  await expectWeek(page, '10 Aug 2026', 'Checked', afterStop)
  await expect(scrubber(page).locator('.sb-hint')).toBeVisible()
})

test.describe('below the first screen', () => {
  test.use({ reducedMotion: 'reduce' })

  test('the meaning section opens on 10 August, and the keys move it a week across the stop', async ({
    page,
  }) => {
    await open(page)
    await expectWeek(page, '10 Aug 2026', 'Checked', afterStop)
    await expect(scrubber(page).locator('.sb-move')).toHaveText('Almost nothing')
    await expect(page.locator('#sb-live')).toHaveText('')
    await weekPicked(page).focus()
    await page.keyboard.press('ArrowLeft')
    await expectWeek(page, '3 Aug 2026', 'Checked', /^Orders in Norway fell sharply that week/)
    await expect(scrubber(page).locator('.sb-dtext')).toHaveText('3 to 9 Aug, takes in 4 Aug')
    await page.keyboard.press('ArrowLeft')
    await expectWeek(page, '27 Jul 2026', 'Not found', beforeStop)
    await expect(scrubber(page).locator('.sb-dtext')).toHaveText('27 Jul to 2 Aug, before 4 Aug')
    await expect(scrubber(page)).toHaveClass(/\bused\b/)
    await expect(page.locator('#sb-live')).toHaveText(
      /^Not found\. Your agent says: Orders in Norway/,
    )
    await page.keyboard.press('End')
    await expectWeek(page, '23 Nov 2026', 'Checked', afterStop)
    await page.keyboard.press('Home')
    await expectWeek(page, '5 Jan 2026', 'Not found', beforeStop)
    // The page shows no figure, only the line, and says each week in words.
    await expect(scrubber(page).locator('.sb-move')).toHaveText('About the same as usual')
  })

  test('the meaning section follows a drag along the line', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    const chart = scrubber(page).locator('.sb-chart')
    await chart.scrollIntoViewIfNeeded()
    const box = (await chart.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()
    await expect(scrubber(page).locator('.sb-res .badge:visible')).toHaveText('Not found')
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()
    await expect(scrubber(page).locator('.sb-res .badge:visible')).toHaveText('Checked')
    await expect(scrubber(page).locator('.sb-says')).toHaveText(afterStop)
  })

  for (const theme of themes)
    test(`the meaning section passes axe at AA before the stop, in ${theme}`, async ({ page }) => {
      await open(page, theme)
      await weekPicked(page).focus()
      await page.keyboard.press('Home')
      await expect(scrubber(page).locator('.sb-res .badge:visible')).toHaveText('Not found')
      await expectAxeClean(page)
    })

  test('the prompt for your own agent copies with its button, and says so', async ({ page }) => {
    // The browser's clipboard, kept in the page, so the test reads what the button wrote.
    await page.addInitScript(() => {
      const clipboard = {
        writeText: async (text: string) => {
          ;(window as unknown as { copied: string }).copied = text
        },
      }
      Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => clipboard })
    })
    await open(page)
    const own = page.locator('#yours')
    // By what it copies, since its name changes when it is pressed.
    const button = own.locator('button[data-copy="own-prompt"]')
    await expect(button).toHaveAccessibleName('Copy prompt')
    await button.click()
    await expect(button).toHaveText('Copied')
    await expect(own.locator('[aria-live]')).toHaveText('Copied the prompt.')
    expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(
      await own.locator('#own-prompt').innerText(),
    )
    await expect(button).toHaveText('Copy prompt', { timeout: 5000 })
  })

  for (const theme of ['light', 'dark'] as const)
    test(`where a thing belongs and the prompt for your own agent pass axe at AA, in ${theme}`, async ({
      page,
    }) => {
      await open(page, theme)
      await page.locator('#yours').scrollIntoViewIfNeeded()
      await expectAxeClean(page)
    })

  test('the definitions window opens the metric pressed', async ({ page }) => {
    await open(page)
    const def = page.locator('#def')
    await expect(def.locator('.def-main:not([hidden]) h3')).toHaveText('Orders')
    await def.getByRole('button', { name: 'Gross margin' }).click()
    await expect(def.getByRole('button', { name: 'Gross margin' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(def.locator('.def-main:not([hidden]) h3')).toHaveText('Gross margin')
    await expect(
      def.getByRole('complementary', { name: 'Notes about Gross margin' }),
    ).toContainText('What to rule out before explaining a jump in Gross margin')
  })

  test('the tour shows the screen of the tab picked, by mouse and with the arrow keys', async ({
    page,
  }) => {
    await open(page)
    const shot = page.locator('#shot img:visible')
    await page.getByRole('tab', { name: /Two notes disagree/ }).click()
    await expect(shot).toHaveAttribute('src', /compare-dark/)
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('tab', { name: /What nobody wrote comes back/ })).toBeFocused()
    await expect(shot).toHaveAttribute('src', /observability-dark/)
    await page.keyboard.press('Home')
    await expect(shot).toHaveAttribute('src', /item-dark/)
  })
})

test.describe('the thread that becomes a note', () => {
  test.use({ reducedMotion: 'reduce' })

  test('shows each door, by mouse and with the arrow keys, finished and still', async ({
    page,
  }) => {
    await open(page)
    const said = page.locator('#said-demo')
    const paste = said.getByRole('tab', { name: /Paste it into Footnote/ })
    const agent = said.getByRole('tab', { name: /Hand it to your agent/ })
    await expect(paste).toHaveAttribute('aria-selected', 'true')
    await expect(said.getByRole('tabpanel')).toHaveCount(1)
    await expect(said.getByRole('tabpanel')).toContainText(
      'The fields fill in from it, with no AI model.',
    )
    await expect(said.getByRole('heading', { level: 3 })).toHaveText([
      '1A thread in your team chat',
      '2Your draft. Only you see it',
      '3The owner checks it. Agents answer from it',
    ])
    await agent.click()
    await expect(agent).toHaveAttribute('aria-selected', 'true')
    await expect(said.getByRole('tabpanel')).toContainText('"status": "draft_saved"')
    await expect(said.locator('#lead-paste')).toBeHidden()
    await page.keyboard.press('ArrowLeft')
    await expect(paste).toBeFocused()
    await expect(paste).toHaveAttribute('aria-selected', 'true')
    await expect(said.locator('#lead-agent')).toBeHidden()
    await page.keyboard.press('End')
    await expect(agent).toBeFocused()
    // Finished at once, the guess struck and the checked answer there.
    await expect(said.locator('.ans')).toBeVisible()
    await expect(said.getByText('Checked by Jon Abara, owner of Sales, 16 Nov 2026')).toBeVisible()
    await expectAxeClean(page)
  })

  test('says it is a demonstration, and names no chat app but to say Footnote has none', async ({
    page,
  }) => {
    await open(page)
    const said = page.locator('#said')
    await expect(said.locator('figcaption')).toHaveText(
      'A demonstration the page plays, not a recording. The thread, the company and the people are invented. Footnote has no Slack app: you copy the thread.',
    )
    const words = await said.evaluate((el) => el.textContent ?? '')
    expect(words.match(/Slack|Teams|Google Chat/g)).toEqual(['Slack'])
  })
})

const exchange = (page: Page) => page.locator('#xw')

/** How far the exchange's leader starts and ends from beside its two marks, in pixels. */
async function leaderGaps(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector('#xw')!
    const box = root.getBoundingClientRect()
    const d = document.querySelector('#xw-lead')!.getAttribute('d')!
    const [x0, y0] = /^M(-?\d+),(-?\d+)/.exec(d)!.slice(1).map(Number)
    const x1 = Number(/H(-?\d+)$/.exec(d)![1])
    const from = document.querySelector('#xw-from')!.getBoundingClientRect()
    const to = document.querySelector('#xw-to')!.getBoundingClientRect()
    return [
      Math.abs(x0! - (from.right + 8 - box.left)),
      Math.abs(y0! - (from.top + from.height / 2 - box.top)),
      Math.abs(x1 - (to.left - 8 - box.left)),
    ]
  })
}

test.describe('the exchange with an agent', () => {
  test.use({ reducedMotion: 'reduce' })

  test('is there finished, with its leader from the mark on the answer to the note', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    const xw = exchange(page)
    await xw.scrollIntoViewIfNeeded()
    await expect(xw.locator('.xw-you .t')).toHaveText(
      'How did orders in Norway change in October 2026?',
    )
    for (const part of await xw.locator('[data-at]').all()) await expect(part).toBeVisible()
    for (const gap of await leaderGaps(page)) expect(gap).toBeLessThanOrEqual(3)
    // An agent gets who checked as a role: the person's name is only for people in the app.
    await expect(xw.locator('.ans')).toContainText('The owner of Sales checked that on 3 Oct 2026.')
    await expect(page.locator('#agents')).not.toContainText('Jon Abara')
    await expect(page.locator('#agents')).not.toContainText('Notion')
  })

  test('marks the field each part of the answer comes from, by pointer and by keyboard', async ({
    page,
  }) => {
    await open(page)
    const xw = exchange(page)
    const lit = xw.locator('.kv.sm [data-pair]')
    await xw.getByText('It does not mean there are fewer customers.').hover()
    await expect(xw).toHaveAttribute('data-on', 'not_to_conclude')
    await expect(lit.filter({ hasText: 'not_to_conclude' })).not.toHaveCSS(
      'background-color',
      'rgba(0, 0, 0, 0)',
    )
    await xw.locator('#xw-f-checked').hover()
    await expect(xw).toHaveAttribute('data-on', 'checked')
    await page.mouse.move(0, 0)
    await expect(xw).not.toHaveAttribute('data-on')
    const first = xw.locator('.pr').first()
    await first.focus()
    await expect(xw).toHaveAttribute('data-on', 'source')
    await expect(first).toHaveAccessibleDescription(/^source/)
    await page.keyboard.press('Tab')
    await expect(xw).toHaveAttribute('data-on', 'checked')
    await expectAxeClean(page)
  })

  test('stacks on a phone, with no leader and nothing wider than the screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page)
    await expect(exchange(page).locator('.xw-wire')).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})

test('with motion, the exchange plays once, lands its marks and lights each part once', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  const xw = exchange(page)
  await xw.scrollIntoViewIfNeeded()
  await expect(xw).toHaveClass(/\blanded\b/, { timeout: 15_000 })
  await expect(xw.locator('[data-at]:not(.on)')).toHaveCount(0)
  await expect(xw.locator('.xw-you .t')).toHaveText(
    'How did orders in Norway change in October 2026?',
  )
  for (const key of ['source', 'checked', 'not_to_conclude'])
    await expect(xw).toHaveAttribute('data-on', key, { timeout: 5_000 })
  await expect(xw).not.toHaveAttribute('data-on', { timeout: 5_000 })
  for (const gap of await leaderGaps(page)) expect(gap).toBeLessThanOrEqual(3)
})

test('the build before the release carries only its words, not the release words', async ({
  page,
}) => {
  // The page as it is served, hidden parts and all.
  const html = await (await page.request.get('/')).text()
  const before = releaseWords(false)
  const at = releaseWords(true)
  const text = (s: string) => s.replaceAll("'", '&#39;')
  for (const line of [before.status, before.installLede, before.startLine, before.versionNote])
    expect(html).toContain(text(line))
  for (const line of [at.status, at.installLede, at.startLine, at.versionNote])
    expect(html).not.toContain(text(line))
  for (const words of ['0.1.0', 'two minutes', 'compose.images.yaml', 'published images'])
    expect(html).not.toContain(words)
  // No footer sends a reader to a release that is not there, here or under a page of the docs.
  for (const path of ['/', '/docs/'])
    await expect(
      (await page.goto(path), page.getByRole('navigation', { name: 'Footer' })),
    ).not.toContainText('Releases')
})

const shots = [
  { name: 'first-screen-1440-dark', viewport: { width: 1440, height: 900 }, theme: 'dark' },
  { name: 'first-screen-1440-light', viewport: { width: 1440, height: 900 }, theme: 'light' },
  { name: 'first-screen-390-dark', viewport: { width: 390, height: 844 }, theme: 'dark' },
  {
    name: 'conflict-1440-dark',
    viewport: { width: 1440, height: 900 },
    theme: 'dark',
    ask: asked[2].q,
  },
  {
    name: 'outdated-1440-dark',
    viewport: { width: 1440, height: 900 },
    theme: 'dark',
    ask: asked[1].q,
  },
  {
    name: 'not-found-1440-light',
    viewport: { width: 1440, height: 900 },
    theme: 'light',
    ask: asked[3].q,
  },
  ...(['1440-dark', '1440-light', '768-dark', '390-dark'] as const).map((size) => {
    const [width, theme] = size.split('-') as [string, Theme]
    return {
      name: `said-${size}`,
      viewport: { width: Number(width), height: 900 },
      theme,
      part: '#said',
    }
  }),
] as const

/** A section alone, as it opens: the meaning section, and the exchange with an agent. */
const sectionShots = [
  { name: 'meaning-1440-dark', viewport: { width: 1440, height: 900 }, theme: 'dark' },
  { name: 'meaning-768-light', viewport: { width: 768, height: 1024 }, theme: 'light' },
  { name: 'meaning-390-dark', viewport: { width: 390, height: 844 }, theme: 'dark' },
  ...(['1440', '768', '390'] as const).flatMap((width) =>
    themes.map((theme) => ({
      name: `agents-${width}-${theme}`,
      viewport: { width: Number(width), height: 900 },
      theme,
    })),
  ),
] as const

test.describe('screenshots', () => {
  // Reduced motion draws no moving ground and plays no opening, so a screenshot is the same each time.
  test.use({ reducedMotion: 'reduce' })
  for (const shot of shots)
    test(shot.name, async ({ page }, info) => {
      const file = `${shot.name}.png`
      const update = info.config.updateSnapshots
      test.skip(
        !existsSync(info.snapshotPath(file)) && update !== 'all' && update !== 'changed',
        `No baseline of ${file} for ${process.platform} yet: write one with --update-snapshots`,
      )
      await page.setViewportSize(shot.viewport)
      await open(page, shot.theme)
      if ('ask' in shot) {
        await question(page, shot.ask).click()
        await page.mouse.move(0, 0)
        await win(page).scrollIntoViewIfNeeded()
      }
      if ('part' in shot) {
        // The header stays at the top and would cover the part's first lines.
        await page.addStyleTag({ content: 'header.top { visibility: hidden }' })
        await expect(page.locator(shot.part)).toHaveScreenshot(file, {
          caret: 'hide',
          maxDiffPixelRatio: 0.01,
        })
      } else await expect(page).toHaveScreenshot(file, { caret: 'hide', maxDiffPixelRatio: 0.01 })
    })
  for (const shot of sectionShots)
    test(shot.name, async ({ page }, info) => {
      const file = `${shot.name}.png`
      const update = info.config.updateSnapshots
      test.skip(
        !existsSync(info.snapshotPath(file)) && update !== 'all' && update !== 'changed',
        `No baseline of ${file} for ${process.platform} yet: write one with --update-snapshots`,
      )
      await page.setViewportSize(shot.viewport)
      await open(page, shot.theme)
      // The header stays at the top of the window, so it would cover the section's heading.
      await page.addStyleTag({ content: 'header.top { position: static }' })
      await expect(page.locator(`#${shot.name.split('-')[0]}`)).toHaveScreenshot(file, {
        caret: 'hide',
        maxDiffPixelRatio: 0.01,
      })
    })
})
