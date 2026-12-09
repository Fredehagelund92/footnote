import { existsSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { releaseWords } from '../landing/release.ts'

/*
  The landing page on the built site: the first screen's two chats with Claude and their footnote,
  finished and played, the window's four questions by mouse, keyboard and typing, what a reader
  with reduced motion gets, the leaders ending on their marks, the week picked along the Orders
  line by keys and by a drag, the definitions window and the tour, the Slack thread and its
  leader, the release switch as it is built, an axe pass at WCAG AA, and screenshot baselines. Fonts render a little
  differently on each system, so each platform keeps its own baselines (Playwright's default path
  ends in the platform's name). Where a platform has none yet the check says so and skips; `npm
  run test:smoke -- e2e/landing.spec.ts --update-snapshots` on that platform writes them, for
  review by eye in a pull request.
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

/** The first screen's two chats with Claude, and one of them by its name. */
const chats = (page: Page) => page.locator('#ag')
const pane = (page: Page, name: string) => chats(page).getByRole('group', { name, exact: true })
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

  test("opens finished, the window on Norway's answer, with no canvas and nothing moving", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    await expect(page.locator('html')).not.toHaveClass(/\banim\b/)
    // The first screen is the two chats, and the footnote under them is inside the window's height.
    await expect(page.locator('#hero #ag')).toHaveCount(1)
    const foot = await chats(page)
      .getByRole('note', { name: 'Footnote 1' })
      .evaluate((el) => el.getBoundingClientRect().bottom)
    expect(foot).toBeLessThanOrEqual(900)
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

test('with motion, a question picked in the window plays, and its leaders end on their numbers', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await expect(page.locator('html')).toHaveClass(/\banim\b/)
  // The first screen's dot field answers round the two chats.
  await expect(page.locator('#hero canvas.field')).toHaveCount(1)
  await win(page).scrollIntoViewIfNeeded()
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

test('with motion, the Slack thread plays once into its note, and its leader ends on both marks', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  const said = page.locator('#said-demo')
  await said.locator('.sd-win').scrollIntoViewIfNeeded()
  await expect(said.locator('.sd-ans')).toHaveClass(/\bon\b/, { timeout: 15_000 })
  await expect(said.locator('[data-at]:not(.on)')).toHaveCount(0)
  for (const gap of await saidGaps(page)) expect(gap).toBeLessThanOrEqual(3)
})

test.describe('the window of four questions', () => {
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

  test('the definitions window opens the metric pressed', async ({ page }) => {
    await open(page)
    const def = page.locator('#def')
    const list = def.getByRole('group', { name: 'Metrics and dimensions' })
    await expect(def.locator('.def-main:not([hidden]) h3')).toHaveText('Orders')
    await list.getByRole('button', { name: 'Gross margin' }).click()
    await expect(list.getByRole('button', { name: 'Gross margin' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(def.locator('.def-main:not([hidden]) h3')).toHaveText('Gross margin')
    await expect(
      def.getByRole('complementary', { name: 'Notes about Gross margin' }),
    ).toContainText('What to rule out before explaining a jump in Gross margin')
  })

  test('a metric in a tree of what moves another opens it, and a dimension opens on its values', async ({
    page,
  }) => {
    await open(page)
    const def = page.locator('#def')
    const shown = def.locator('.def-main:not([hidden])')
    const tree = shown.getByRole('list', { name: 'What moves Orders' })
    await expect(tree.getByRole('button')).toHaveCount(3)
    await expect(tree.getByRole('button', { name: /Discount cost/ })).toContainText('Norway only')
    await tree.getByRole('button', { name: /Conversion rate/ }).click()
    await expect(shown.locator('h3')).toHaveText('Conversion rate')
    await expect(shown.getByRole('list', { name: 'What Conversion rate moves' })).toContainText(
      'Orders',
    )
    await def
      .getByRole('group', { name: 'Metrics and dimensions' })
      .getByRole('button', { name: 'Market' })
      .click()
    await expect(shown.locator('h3')).toHaveText('Market')
    await expect(shown.getByRole('table', { name: 'Values of Market' })).toContainText('Norge')
    await expectAxeClean(page)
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

/** How far the thread's leader starts and ends from beside its two marks, in pixels. */
async function saidGaps(page: Page) {
  return page.evaluate(() => {
    const box = document.querySelector('#said-demo .sd-win')!.getBoundingClientRect()
    const d = document.querySelector('#said-lead')!.getAttribute('d')!
    const [x0, y0] = /^M(-?\d+),(-?\d+)/.exec(d)!.slice(1).map(Number)
    const y1 = Number(/ V(-?\d+)/.exec(d)![1])
    const x1 = Number(/H(-?\d+)$/.exec(d)![1])
    const from = document.querySelector('#said-from')!.getBoundingClientRect()
    const to = document.querySelector('#said-to')!.getBoundingClientRect()
    return [
      Math.abs(x0! - (from.right + 8 - box.left)),
      Math.abs(y0! - (from.top + from.height / 2 - box.top)),
      Math.abs(x1 - (to.left - 8 - box.left)),
      Math.abs(y1 - (to.top + to.height / 2 - box.top)),
    ]
  })
}

test.describe('the Slack thread that becomes a note', () => {
  test.use({ reducedMotion: 'reduce' })

  test('is there finished, the reply marked, its leader to the note, the source the message', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    const said = page.locator('#said-demo')
    await said.scrollIntoViewIfNeeded()
    await expect(said.getByRole('heading', { level: 3 })).toHaveText([
      /^Slack\s*·\s*# webshop-spain\s*Thread$/,
      /^Footnote\s*·\s*Context item\s*Checked$/,
    ])
    for (const part of await said.locator('[data-at]').all()) await expect(part).toBeVisible()
    const mark = said.locator('#said-1 svg.sd-slack')
    await expect(mark).toBeVisible()
    await expect(mark.locator('use')).toHaveAttribute('href', '#l-slack')
    const box = await mark.boundingBox()
    expect(box!.width).toBeGreaterThan(8)
    expect(box!.height).toBeGreaterThan(8)
    await expect(page.locator('symbol#l-slack')).toHaveAttribute('viewBox', '0 0 54 54')
    await expect(page.locator('symbol#l-slack path')).toHaveCount(8)
    await expect(said.locator('mark')).toContainText('No, a price error.')
    for (const gap of await saidGaps(page)) expect(gap).toBeLessThanOrEqual(3)
    await expect(said.locator('.note cite')).toHaveText(
      'your-team.slack.com/archives/C08SPAIN/p1763284812',
    )
    await expect(said.getByText("Back to Elena's message in Slack")).toBeVisible()
    await expect(said.getByText('Checked by Jon Abara, owner of Sales, 16 Nov 2026')).toBeVisible()
    await expectAxeClean(page)
  })

  test('on a phone it stacks, and the leader is left out', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page)
    await expect(page.locator('#said-lead')).toHaveAttribute('d', '')
    await expect(page.locator('#said-to')).toBeVisible()
  })

  test('says it is a demonstration, that Footnote never reads Slack, and names no other chat app', async ({
    page,
  }) => {
    await open(page)
    const said = page.locator('#said')
    await expect(said.locator('figcaption')).toHaveText(
      'A demonstration the page plays, not a recording. The thread, the company and the people are invented. Footnote has no Slack app: you copy the message and its link, and Footnote never reads Slack.',
    )
    await expect(said.getByRole('heading', { level: 2 })).toHaveText(
      'What someone said in a Slack thread becomes a note',
    )
    const words = await said.evaluate((el) => el.textContent ?? '')
    expect(words).not.toMatch(/Teams|Google Chat|integrat/i)
  })
})

test.describe('the two chats with Claude', () => {
  test.use({ reducedMotion: 'reduce' })

  test('are there finished: the same question, one answer without a reason, one with', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    await chats(page).scrollIntoViewIfNeeded()
    for (const name of ['Without Footnote', 'With Footnote'])
      await expect(pane(page, name).locator('[data-k="ask"]')).toHaveText(
        'How did orders in Norway change in October 2026, and why?',
      )
    const without = pane(page, 'Without Footnote')
    const withIt = pane(page, 'With Footnote')
    await expect(without).toContainText("I can't tell you why from this data.")
    await expect(without.locator('.ag-count')).toHaveText('6 calls')
    await expect(withIt.locator('.ag-reply')).toContainText(
      'Online sales to Norway stopped on 4 August 2026',
    )
    await expect(withIt.locator('.ag-reply')).toContainText('checked: the owner of Sales')
    await expect(withIt).toContainText(
      'A new customs rule stopped all online sales to Norway from 4 August 2026.',
    )
    for (const part of await chats(page).locator('.ag-ln, .ag-reply, .ag-spark').all())
      await expect(part).toBeVisible()
    // Nothing plays, so there is nothing to play again.
    await expect(chats(page).locator('.ag-tail')).toBeHidden()
    // The note the reply named, numbered 1 in the reply, as people see it in the app.
    await expect(withIt.locator('.ag-reply .ref')).toHaveText('1')
    const note = chats(page).getByRole('note', { name: 'Footnote 1' })
    await expect(note).toContainText('Online sales to Norway stopped on 4 August 2026')
    await expect(note).toContainText('Written by Maria Lindqvist')
    await expect(note).toContainText('Checked by Jon Abara, owner of Sales')
    await expect(note).toContainText('customs.example/norway/notices/2026-08-04')
    // An agent gets who checked as a role: the person's name is only for people, in the footnote.
    for (const name of ['Without Footnote', 'With Footnote'])
      await expect(pane(page, name)).not.toContainText('Jon Abara')
    for (const part of [chats(page), page.locator('#agents')])
      await expect(part).not.toContainText('Notion')
    // The section about agents keeps its tools and lists, and no second pair of chats.
    await expect(page.locator('#agents .ag-win')).toHaveCount(0)
    await expectAxeClean(page)
  })

  test('stack on a phone, the footnote after the chat with Footnote, with nothing wider than the screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page)
    const [a, b] = await chats(page)
      .locator('.ag-win')
      .evaluateAll((wins) => wins.map((w) => w.getBoundingClientRect()))
    expect(b!.top).toBeGreaterThan(a!.bottom)
    const note = await chats(page)
      .getByRole('note', { name: 'Footnote 1' })
      .evaluate((el) => el.getBoundingClientRect())
    expect(note.top).toBeGreaterThanOrEqual(b!.bottom)
    // The chat without Footnote keeps its question and the line that matters.
    await expect(pane(page, 'Without Footnote')).toContainText(
      "I can't tell you why from this data.",
    )
    await expect(pane(page, 'Without Footnote').locator('.ag-say.soft')).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})

/** The notes section: the note, and four questions with what each gets. */
test.describe('the notes section', () => {
  const rows = [
    {
      ask: 'Why did orders in Norway fall in October 2026?',
      badge: 'Sent',
      lit: ['Norway', 'October 2026'],
      struck: [],
    },
    {
      ask: 'Why did orders in Sweden fall in October 2026?',
      badge: 'Not sent',
      lit: ['October 2026'],
      struck: ['Sweden'],
    },
    {
      ask: 'Why did orders in Norway fall in March 2026?',
      badge: 'Not sent',
      lit: ['Norway'],
      struck: ['March 2026'],
    },
    {
      ask: 'Why did orders in Norway fall in October 2026? Asked on 2 January 2027',
      badge: 'Sent, marked Outdated',
      lit: ['Norway', 'October 2026', '2 January 2027'],
      struck: [],
    },
  ]

  test('shows the Norway note and four questions, each with its badge and the words that fit', async ({
    page,
  }) => {
    await open(page)
    const section = page.locator('#why')
    await expect(section.locator('#h-why')).toHaveText(
      'Your agent gets a note only when the question fits it',
    )
    const note = section.getByRole('article', { name: 'The note' })
    await expect(note.getByRole('heading')).toHaveText(
      'Online sales to Norway stopped on 4 August 2026',
    )
    await expect(note.locator('dt')).toHaveText(['About', 'Place', 'Dates', 'Check by'])
    await expect(note.locator('dd')).toHaveText([
      'Orders',
      'Norway',
      'From 4 Aug 2026',
      '1 Jan 2027',
    ])
    await expect(note).toContainText('Checked by Jon Abara, owner of Sales, 3 Oct 2026')
    const questions = section.locator('.nt-q')
    await expect(questions).toHaveCount(rows.length)
    for (const [i, row] of rows.entries()) {
      const item = questions.nth(i)
      await expect(item.locator('.nt-ask')).toHaveText(row.ask)
      await expect(item.locator('.badge')).toHaveText(row.badge)
      await expect(item.locator('.nt-ask mark')).toHaveText(row.lit)
      await expect(item.locator('.nt-ask .nt-miss')).toHaveText(row.struck)
    }
  })

  test('keeps the card for nothing written under it, and no longer the statement or the old cards', async ({
    page,
  }) => {
    await open(page)
    const section = page.locator('#why')
    await expect(section.locator('.nt-one li')).toHaveCount(1)
    await expect(section.locator('.nt-one h2')).toHaveText(
      'If nothing is written, the answer says so',
    )
    await expect(section.locator('#state')).toHaveCount(0)
    await expect(section).not.toContainText('Context item')
    await expect(section).not.toContainText('Old notes carry a warning')
  })

  test('with motion, the four questions come up one after another and end shown', async ({
    page,
  }) => {
    await open(page)
    const questions = page.locator('#why .nt-q')
    await questions.first().scrollIntoViewIfNeeded()
    for (let i = 0; i < 4; i++)
      await expect(questions.nth(i)).toHaveCSS('opacity', '1', { timeout: 5000 })
    await expectAxeClean(page)
  })

  test('on a phone, stacks with nothing wider than the screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page)
    const note = await page.locator('#why .nt-note').evaluate((el) => el.getBoundingClientRect())
    const first = await page
      .locator('#why .nt-q')
      .first()
      .evaluate((el) => el.getBoundingClientRect())
    expect(first.top).toBeGreaterThanOrEqual(note.bottom)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})

test('with motion, the chats play as the page opens, Footnote first, its footnote lands, and they play again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  const root = chats(page)
  const withIt = pane(page, 'With Footnote')
  const without = pane(page, 'Without Footnote')
  const note = root.getByRole('note', { name: 'Footnote 1' })
  // The footnote waits for the reply that names its note.
  await expect(note).not.toHaveClass(/\bon\b/)
  await expect(withIt.locator('.ag-send')).toHaveClass(/\bbusy\b/, { timeout: 5_000 })
  await expect(note).toHaveClass(/\bon\b/, { timeout: 10_000 })
  await expect(withIt.locator('.ag-reply .ref')).toHaveClass(/\bon\b/)
  // The chat with Footnote is done while the one without is still at work.
  await expect(withIt.locator('.ag-send')).not.toHaveClass(/\bbusy\b/, { timeout: 15_000 })
  await expect(without.locator('.ag-send')).toHaveClass(/\bbusy\b/)
  await expect(withIt.locator('.ag-hl.ok')).toHaveClass(/\bon\b/)
  await expect(without.locator('.ag-send')).not.toHaveClass(/\bbusy\b/, { timeout: 15_000 })
  await expect(without.locator('.ag-count')).toHaveText('6 calls')
  await expect(root).toHaveClass(/\bplayed\b/, { timeout: 10_000 })
  await expect(root.locator('.ag-w:not(.on)')).toHaveCount(0)
  // Both chats kept one height while they played.
  const heights = await root
    .locator('.ag-win')
    .evaluateAll((wins) => wins.map((w) => w.getBoundingClientRect().height))
  expect(heights[0]).toBe(heights[1])
  await root.getByRole('button', { name: 'Play the two chats again' }).click()
  await expect(root).not.toHaveClass(/\bplayed\b/)
  await expect(withIt.locator('.ag-w.on')).toHaveCount(0)
  await expect(note).not.toHaveClass(/\bon\b/)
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

/** A section alone, as it opens: the notes section, the meaning section, and the two chats with Claude. */
const sectionShots = [
  { name: 'why-1440-dark', viewport: { width: 1440, height: 900 }, theme: 'dark' },
  { name: 'why-390-dark', viewport: { width: 390, height: 844 }, theme: 'dark' },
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
