import { expect, test } from '@playwright/test'
import { sitePages } from '../lib/pages.ts'
import { repository } from '../lib/repository.ts'

/*
  The docs as a newcomer meets them, on the built site: the home says what the product is and
  holds its way in and its four doors on the first screen, the sidebar shows each of the app's
  places as one row with its pages under it while one is read, search finds the page a newcomer
  asks for first, and every page can be edited on GitHub and copied as Markdown.
*/

const pages = sitePages()

test('the home opens with what it is, Try the demo, and four doors, on the first screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/docs/')
  const main = page.locator('main')
  await expect(main.getByRole('link').first()).toHaveText('Try the demo')
  await expect(main.getByRole('link').first()).toHaveAttribute('href', '/docs/try-the-demo/')
  const doors = main.getByRole('navigation', { name: 'Where to start' }).getByRole('link')
  await expect(doors).toHaveText([
    /^I own numbers/,
    /^I ask questions/,
    /^I connect an agent/,
    /^I run it/,
  ])
  for (const shown of [main.locator('.footnote-lead'), ...(await doors.all())]) {
    const box = (await shown.boundingBox())!
    expect(box.y + box.height, await shown.innerText()).toBeLessThanOrEqual(900)
  }
})

test('What it is shows what it does and the way to the demo on the first screen, and on a phone', async ({
  page,
}) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto('/docs/what-it-is/')
    const main = page.locator('main')
    // The two answers to one question, in the reader's theme: one file shows, the other is hidden.
    const answers = main.getByRole('img', { name: /^An example of an agent answering/ })
    await expect(answers).toHaveCount(1)
    await expect(answers).toBeVisible()
    const top = (await answers.boundingBox())!
    expect(top.y, 'the picture starts on the first screen').toBeLessThan(viewport.height)
    expect(top.x + top.width).toBeLessThanOrEqual(viewport.width)
    const note = main.getByRole('note').filter({ hasText: 'Try it on your own computer.' })
    for (const [name, hash] of [
      ['Run the demo', ''],
      ['try its two questions', '#ask-the-question'],
    ])
      await expect(note.getByRole('link', { name })).toHaveAttribute(
        'href',
        new RegExp(`/docs/try-the-demo/${hash}$`),
      )
    await expect(main.getByRole('img', { name: /^How it works, in four steps/ })).toHaveCount(1)
    await expect(main.getByRole('heading', { level: 2 })).toHaveText([
      'Who it is for',
      'How it works',
      'What you can count on',
      'The words',
      'Where to go next',
    ])
  }
})

test("the sidebar shows each of the app's places as one row, and its pages while one is read", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/docs/what-it-is/')
  const menu = page.getByRole('navigation', { name: 'Main' }).last()
  const places = ['Ask', 'Context', 'Inbox', 'Definitions', 'Agents', 'Settings']
  for (const place of places)
    await expect(menu.getByRole('link', { name: place, exact: true })).toBeVisible()
  // At rest, a place is its row alone: none of its pages shows.
  await expect(menu.getByRole('link', { name: 'Answer lines' })).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveText(
    /Get started\s*What it is/,
  )

  // The keyboard reaches a place, and opening it shows its pages, its own row the one lit.
  await menu.getByRole('link', { name: 'Ask', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/docs\/ask-a-question\/$/)
  const ask = menu.getByRole('link', { name: 'Ask', exact: true })
  await expect(ask).toHaveAttribute('aria-current', 'page')
  await expect(menu.getByRole('link', { name: 'Answer lines' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0)

  // On one of its pages, the place stays open, that page is lit, and the breadcrumb leads back.
  await menu.getByRole('link', { name: 'Answer lines' }).click()
  await expect(menu.getByRole('link', { name: 'Answer lines' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(menu.getByRole('link', { name: 'Ask', exact: true })).not.toHaveAttribute(
    'aria-current',
  )
  await expect(menu.getByRole('link', { name: 'Context', exact: true })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Write context' })).toHaveCount(0)
  const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(crumbs.getByRole('link')).toHaveText('Ask')
  await expect(crumbs.getByRole('listitem').last()).toHaveText('Answer lines')
  await crumbs.getByRole('link', { name: 'Ask' }).click()
  await expect(page).toHaveURL(/\/docs\/ask-a-question\/$/)
})

test('a question opens to its answer by mouse and by keyboard, and a link to it opens it', async ({
  page,
}) => {
  await page.goto('/docs/ask-a-question/')
  const question = page.locator('details.footnote-question').filter({
    has: page.getByRole('heading', { name: 'Can I suggest the right words?' }),
  })
  const answer = question.getByText('Suggest the right words starts from')
  await expect(answer).toBeHidden()
  await question.locator('summary').click()
  await expect(answer).toBeVisible()
  await question.locator('summary').focus()
  await page.keyboard.press('Enter')
  await expect(answer).toBeHidden()

  await page.goto('/docs/ask-a-question/#how-do-i-say-an-answer-is-wrong')
  await expect(page.getByText('Under each answer, Good answer and Bad answer')).toBeVisible()
})

for (const { words, first } of [
  { words: 'install', first: 'Try the demo' },
  { words: 'quick start', first: 'Try the demo' },
  { words: 'glossary', first: 'What it is' },
])
  test(`search for "${words}" finds ${first} first`, async ({ page }) => {
    await page.goto(`/docs/?q=${encodeURIComponent(words)}`)
    const results = page.locator('.pagefind-ui__result-link')
    await expect(results.first()).toHaveText(first)
  })

test('every page has Edit page, which opens its Markdown on main', async ({ request }) => {
  for (const { slug, file } of pages) {
    const html = await (await request.get(`/docs/${slug}/`)).text()
    expect(html, slug).toContain(`href="${repository}/edit/main/${file}"`)
  }
})

test('Copy as Markdown copies the page as llms-full.txt gives it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/docs/try-the-demo/')
  await page.getByRole('button', { name: 'Copy as Markdown' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toMatch(/^# Try the demo\n\n> The quick start\./)
  expect(copied).toContain('docker compose up')
  const full = await (await page.request.get('/docs/llms-full.txt')).text()
  expect(full).toContain(copied.trim())
})
