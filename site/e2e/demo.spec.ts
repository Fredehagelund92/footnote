import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/*
  The browser demo at /demo/ (scripts/build-demo.ts), as a reader meets it from the site, in light
  and dark, on a phone and a wide screen: the bar over the app says what it is, nothing goes wrong
  in the console, nothing loads from another host, nothing scrolls sideways, and axe finds nothing
  serious. Then the README's question answers Checked, a link stays under /demo/, Ask says by its
  box that no AI is connected and answers only its example questions, and Connect an agent gives
  the quick start in place of a connection that could not work. The static server here
  has no fallback to the demo's page, so the tests move through the app by its links.
*/

const widths = [390, 1440]
const themes = ['light', 'dark'] as const
const question = 'How did orders in Norway change in October 2026?'

/** Opens the demo with the theme already picked, and keeps what goes wrong while it is open. */
async function open(page: Page, theme: (typeof themes)[number] = 'light') {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`)
  })
  page.on('pageerror', (error) => problems.push(`page: ${error.message}`))
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (!['localhost', '127.0.0.1'].includes(url.hostname) && url.protocol !== 'data:')
      problems.push(`another host: ${request.url()}`)
  })
  await page.addInitScript((picked) => localStorage.setItem('footnote-theme', picked), theme)
  await page.goto('/demo/', { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  return problems
}

const bar = (page: Page) => page.getByRole('complementary', { name: 'About this demo' })

for (const width of widths)
  for (const theme of themes)
    test(`/demo/ at ${width} in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      const problems = await open(page, theme)
      await expect(page).toHaveURL(/\/demo\/inbox$/)
      expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(
        theme === 'dark',
      )
      await expect(bar(page)).toContainText(
        'This demo runs in your browser, on invented data. It resets when you reload, and its answers are scripted.',
      )
      await expect(bar(page).getByRole('link', { name: 'Run it on your computer' })).toBeVisible()
      // The app fits the window under the bar: the page itself never scrolls.
      const overflow = await page.evaluate(() => ({
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        down: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      }))
      expect(overflow).toEqual({ sideways: 0, down: 0 })
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      const serious = violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.nodes.map((node) => node.target.join(' ')).join(', ')}`)
      expect(serious).toEqual([])
      expect(problems).toEqual([])
    })

test("the README's question answers Checked, with the customs rule first", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const problems = await open(page)
  await page.getByRole('navigation').getByRole('link', { name: 'Ask', exact: true }).click()
  await expect(page).toHaveURL(/\/demo\/ask$/)
  const box = page.getByRole('textbox', { name: 'Ask a question' })
  await box.fill(question)
  await box.press('Enter')
  await expect(page.getByText('Checked', { exact: true }).first()).toBeVisible()
  await expect(
    page.getByText('Online sales to Norway stopped on 4 August 2026: A new customs rule').first(),
  ).toBeVisible()
  await expect(page.getByText('Conflict', { exact: true })).toHaveCount(0)
  for (const href of await page
    .locator('a[href^="/"]')
    .evaluateAll((links) => links.map((a) => a.getAttribute('href')!)))
    expect(href, 'a link stays under /demo/').toMatch(/^\/demo(\/|$)/)
  expect(problems).toEqual([])
})

test('Ask says by the box that no AI is connected, starts from its examples, and says so to any other question', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const problems = await open(page)
  await page.getByRole('navigation').getByRole('link', { name: 'Ask', exact: true }).click()
  const notice = 'No AI is connected in this demo, so Ask answers only its example questions.'
  await expect(page.getByText(notice)).toBeVisible()
  const examples = page.getByRole('group', { name: 'Example questions' }).getByRole('button')
  await expect(examples).toHaveText([
    question,
    'Do United Kingdom orders include gift-card money?',
    'Why did Norway returns drop at the end of April?',
    'How did orders in Spain change in October 2026?',
  ])
  const box = page.getByRole('textbox', { name: 'Ask a question' })
  await box.fill('Why did sign-ups in Denmark fall last week?')
  await box.press('Enter')
  await expect(
    page.getByText('Here Ask can answer only the example questions below', { exact: false }),
  ).toBeVisible()
  // It is no answer line: nothing was looked up.
  await expect(page.locator('[data-turn="0"]').getByText('Not found')).toHaveCount(0)
  // The notice stays by the box in a running chat; an example pressed answers as recorded.
  await expect(page.getByText(notice)).toBeVisible()
  await page.getByRole('button', { name: question }).click()
  await expect(page.locator('[data-turn="1"]').getByText('Checked', { exact: true })).toBeVisible()
  expect(problems).toEqual([])
})

test('Connect an agent gives the quick start, in place of a connection that could not work', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const problems = await open(page)
  await page.getByRole('navigation').getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: 'Agents and access' }).click()
  await expect(page).toHaveURL(/\/demo\/settings\/agents$/)
  await expect(
    page.getByText('This demo runs in your browser, so no agent can connect to it.'),
  ).toBeVisible()
  const lines = await page
    .getByRole('textbox', { name: 'The line to copy' })
    .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value))
  expect(lines).toEqual([
    'git clone https://github.com/Fredehagelund92/footnote.git && cd footnote',
    'docker compose up',
  ])
  await expect(page.getByText(/Copy prompt|Waiting for your agent/)).toHaveCount(0)
  expect(problems).toEqual([])
})
