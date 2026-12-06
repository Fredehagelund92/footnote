import { expect, test, type Page } from '@playwright/test'
import { readmeQuestion } from './readme-question.ts'
import { norwayStop } from '../../db/seed/story.ts'
import { PRODUCT } from '../../src/web/lib/brand.ts'

/*
  What a person meets after `docker compose up`, on the demo's own data (playwright.seed.config.ts):
  the sign-in picker, the Inbox, Context with the demo library, an item, Definitions from the
  demo Cube model, Ask, Observability and Settings. Each screen draws with no failed load and no
  call the service refuses or fails.
*/

/** Every call to the service that failed or was refused from now on. */
function watchCalls(page: Page) {
  const failed: string[] = []
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (url.pathname.startsWith('/api/v1/') && response.status() >= 400)
      failed.push(`${response.request().method()} ${url.pathname} ${response.status()}`)
  })
  return failed
}

/** The signed-in person, at the foot of the sidebar. */
const sidebarUser = (page: Page) =>
  page.locator('[data-sidebar=sidebar] [data-sidebar=footer]').first().getByRole('button')

/** The "View as" switch in the page header. */
const viewAs = (page: Page) => page.getByRole('button', { name: /^View as:/ })

/** A screen is drawn: its title, and no frame that says a load failed. */
async function drawn(page: Page, title: string) {
  await expect(page.getByRole('heading', { name: title, exact: true }).first()).toBeVisible()
  await expect(page.getByText(/couldn't load|could not load|something went wrong/i)).toHaveCount(0)
}

test('a new install of the demo: sign in, and every main screen draws on its data', async ({
  page,
}) => {
  await page.goto('/')
  // A first visit lands straight in the app as the invented administrator: no picker first. The
  // demo's note about its invented company is on the sign-in page, which was only passed through.
  await expect(page).toHaveURL(/\/inbox$/)
  await expect(sidebarUser(page)).toContainText('Ravi Kapoor')
  await expect(page.locator('[data-profile-label]')).toHaveCount(0)
  // "View as" in the corner offers the admin, a domain owner and a reader, each with a line.
  await viewAs(page).click()
  const choices = page.getByRole('menuitemradio')
  await expect(choices).toHaveCount(3)
  await expect(choices.nth(0)).toContainText('Ravi Kapoor')
  await expect(choices.nth(0)).toContainText('Sees everything')
  await expect(choices.nth(1)).toContainText('Jon Abara')
  await expect(choices.nth(1)).toContainText('Owns Sales')
  await expect(choices.nth(2)).toContainText('Maria Lindqvist')
  await expect(choices.nth(2)).toContainText('Reads the published context')
  await choices.nth(1).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(sidebarUser(page)).toContainText('Jon Abara')
  await expect(page).toHaveURL(/\/inbox$/)
  // The landing's own reads, signed out, were refused as they should be; from here none may be.
  const failed = watchCalls(page)
  await drawn(page, 'Inbox')
  // The demo's present (db/seed/story.ts): what agents asked this week, the suggestions waiting
  // for the owner of Sales and the conflict, not the setup checklist of a new install.
  await expect(
    page.getByText(/Across the workspace, agents asked \d+ times this week\./),
  ).toBeVisible()
  const inbox = page.getByRole('main')
  await expect(inbox.getByText('Units sold excludes test accounts').first()).toBeVisible()
  await expect(inbox.getByText(/Orders in United Kingdom, October 2026: conflict/)).toBeVisible()

  await page.goto('/context')
  await drawn(page, 'Context')
  // The demo library: 1,500 items, some archived and hidden from the list at first.
  await expect(page.getByText(/of 1,\d{3} context items/)).toBeVisible()
  // Newest checks first, so the demo's drivers lead the list beside the Norway story: open the
  // story's item, which is a regular one.
  const title = norwayStop.title
  await page.getByRole('main').getByRole('button', { name: title, exact: true }).click()
  // It opens in the panel beside the list, and from there on its own page.
  const panel = page.getByRole('region', { name: 'Context' })
  await expect(panel.getByRole('heading', { level: 2, name: title })).toBeVisible()
  await panel.getByRole('button', { name: 'Open the page' }).click()
  await expect(page).toHaveURL(/\/context\/itm_/)
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: title })).toBeVisible()

  await page.goto('/definitions')
  await drawn(page, 'Definitions')
  await expect(page.getByRole('main').getByText('Orders', { exact: true }).first()).toBeVisible()

  // Asked about the demo's own story, Ask answers from its library with one of the six lines.
  await page.goto('/ask')
  await drawn(page, 'Ask')
  const box = page.getByRole('textbox', { name: 'Ask a question' })
  await box.click()
  await box.pressSequentially(readmeQuestion)
  await box.press('Enter')
  // The README's answer: Checked, with the stop on 4 August 2026 first.
  await expect(
    page
      .getByRole('main')
      .getByText(/^Checked$/)
      .first(),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText(/A new customs rule stopped all online sales to Norway/),
  ).toBeVisible()

  // Jon owns Sales: what an owner reads of Observability and Settings.
  for (const [address, heading] of [
    ['/observability', 'Overview'],
    ['/settings/domains', 'Domains and owners'],
  ] as const) {
    await page.goto(address)
    await drawn(page, heading)
    if (address === '/observability')
      await expect(page.getByText('No agent has asked anything yet')).toHaveCount(0)
  }
  expect(failed).toEqual([])
})

test("the demo's first screen says it is a demo, and Ask gives two questions to try", async ({
  page,
}) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/inbox$/)
  // One line under the header, on the Inbox and on Ask, until it is closed in this browser.
  const note = page.locator('[data-demo-note]')
  await expect(note).toContainText(
    `This is the ${PRODUCT} demo. Larchwood Outdoor is an invented company`,
  )
  await page.goto('/ask')
  await drawn(page, 'Ask')
  await expect(note).toBeVisible()
  // The question with an answer, pressed: it is asked, and Checked comes first.
  const chips = page.getByRole('group', { name: 'Questions to try' })
  await expect(chips.getByRole('button')).toHaveCount(2)
  await chips.getByRole('button', { name: `Try: ${readmeQuestion}` }).click()
  await expect(
    page
      .getByRole('main')
      .getByText(/^Checked$/)
      .first(),
  ).toBeVisible()
  await note.getByRole('button', { name: 'Close this note' }).click()
  await page.goto('/inbox')
  await drawn(page, 'Inbox')
  await expect(note).toHaveCount(0)
})

test("the demo's Ask says no AI model answers, and its scripted reader reads sensibly", async ({
  page,
}) => {
  // Three answers, each given the time a busy runner needs.
  test.setTimeout(180_000)
  // A first visit signs in as the demo's administrator, then Ask.
  await page.goto('/')
  await expect(page).toHaveURL(/\/inbox$/)
  await page.goto('/ask')
  await drawn(page, 'Ask')
  await expect(
    page.getByText(
      'No AI model is connected, so answers list what your team wrote and an owner checked.',
    ),
  ).toBeVisible()
  const box = page.getByRole('textbox', { name: 'Ask a question' })
  const turn = (n: number) => page.locator(`[data-turn="${n}"]`)
  const ask = async (question: string, n: number) => {
    await box.click()
    await box.pressSequentially(question)
    await box.press('Enter')
    // The scripted reader answers in seconds, but a busy runner can take far longer.
    await expect(turn(n).getByText('What Ask read')).toBeVisible({ timeout: 60_000 })
  }

  // Asked what a metric is, the answer is its definition, first and alone.
  await ask('What is net revenue?', 0)
  await expect(turn(0).getByText('Definition', { exact: true })).toBeVisible()
  await expect(turn(0).locator('[data-answer-words]')).toHaveText(
    /^Net revenue, metric\s*Metric\s*Gross sales after returns, discounts, VAT and payment fees/,
  )
  await expect(turn(0).getByText('Partial', { exact: true })).toHaveCount(0)

  // Under Conflict, the two United Kingdom rules that disagree are on the screen.
  await page.getByRole('button', { name: 'New chat' }).first().click()
  await ask('Do United Kingdom orders include store credit or not?', 0)
  const pair = (n: number) => turn(n).getByText('These two disagree').locator('xpath=..')
  for (const title of [
    'United Kingdom orders are card and cash payments only',
    'United Kingdom orders count store credit',
  ])
    await expect(pair(0).getByRole('button', { name: new RegExp(title) })).toBeVisible()

  // A follow-up is read with the question before it: the same two, and who decides.
  await ask('And who decides which one is right?', 1)
  await expect(turn(1).getByText('Conflict', { exact: true })).toBeVisible()
  await expect(pair(1).getByText(/^Which one holds is for the owners of/)).toBeVisible()
  await expect(turn(1).getByText(/so nothing was looked up/)).toHaveCount(0)
})

test('the demo switches to a reader who has real context to read', async ({ page }) => {
  await page.goto('/')
  await expect(sidebarUser(page)).toContainText('Ravi Kapoor')
  await viewAs(page).click()
  await page.getByRole('menuitemradio', { name: /Maria Lindqvist/ }).click()
  await expect(sidebarUser(page)).toContainText('Maria Lindqvist')
  // Nothing waits on a reader, so the app opens on Ask.
  await expect(page).toHaveURL(/\/ask$/)
  // A reader reads the published library, a little less than the administrator sees.
  await page.goto('/context')
  await expect(page.getByText(/of 1,\d{3} context items/)).toBeVisible()
  await expect(
    page.getByRole('main').getByText('Online sales to Norway stopped on 4 August 2026'),
  ).toBeVisible()
  // The reader has the switch too, and /signin opened again does not swap them for the admin.
  await page.goto('/signin')
  await expect(page).toHaveURL(/\/ask$/)
  await expect(sidebarUser(page)).toContainText('Maria Lindqvist')
  await viewAs(page).click()
  await page.getByRole('menuitemradio', { name: /Ravi Kapoor/ }).click()
  await expect(sidebarUser(page)).toContainText('Ravi Kapoor')
})

test('switching person shows a loader for as long as the switch takes', async ({ page }) => {
  await page.goto('/')
  await expect(sidebarUser(page)).toContainText('Ravi Kapoor')
  // The sign-in is held open, as it is on the hosted demo while it wakes from sleep.
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  let signIns = 0
  await page.route('**/api/v1/auth/sign-in', async (route) => {
    signIns++
    await held
    await route.continue()
  })
  await viewAs(page).click()
  await page.getByRole('menuitemradio', { name: /Maria Lindqvist/ }).click()
  // The switch names who is next at once and takes no second press.
  await expect(viewAs(page)).toHaveAccessibleName('View as: Maria Lindqvist')
  await expect(viewAs(page)).toHaveAttribute('aria-busy', 'true')
  await expect(viewAs(page)).toBeDisabled()
  // A screen reader hears it, and the page waits under a line that says so.
  await expect(page.getByRole('status').filter({ hasText: 'Switching to' })).toHaveText(
    'Switching to Maria Lindqvist…',
  )
  const line = page.locator('p', { hasText: 'Switching to Maria Lindqvist…' })
  await expect(line).toBeVisible()
  await expect(page.locator('#page')).toHaveAttribute('inert', '')
  // Still the same person, and the page is not pressed.
  await expect(sidebarUser(page)).toContainText('Ravi Kapoor')
  release()
  await expect(page).toHaveURL(/\/ask$/)
  await expect(sidebarUser(page)).toContainText('Maria Lindqvist')
  await expect(line).toHaveCount(0)
  await expect(page.locator('#page')).not.toHaveAttribute('inert', '')
  await expect(viewAs(page)).toBeEnabled()
  await expect(viewAs(page)).not.toHaveAttribute('aria-busy', 'true')
  expect(signIns).toBe(1)
})

test('a switch that fails keeps the person and offers to try again', async ({ page }) => {
  await page.goto('/')
  await expect(sidebarUser(page)).toContainText('Ravi Kapoor')
  let fail = true
  await page.route('**/api/v1/auth/sign-in', (route) =>
    fail ? route.abort('failed') : route.continue(),
  )
  await viewAs(page).click()
  await page.getByRole('menuitemradio', { name: /Maria Lindqvist/ }).click()
  await expect(page.getByText("Couldn't switch")).toBeVisible()
  await expect(page.getByText('You are still viewing as Ravi Kapoor.')).toBeVisible()
  // No loader is left behind, the switch is back to who they were, and it can be used again.
  await expect(page.locator('p', { hasText: 'Switching to' })).toHaveCount(0)
  await expect(sidebarUser(page)).toContainText('Ravi Kapoor')
  await expect(viewAs(page)).toHaveAccessibleName('View as: Ravi Kapoor')
  await expect(viewAs(page)).toBeEnabled()
  fail = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page).toHaveURL(/\/ask$/)
  await expect(sidebarUser(page)).toContainText('Maria Lindqvist')
})

test('signing out of the demo shows everyone to pick from, not the landing again', async ({
  page,
}) => {
  await page.goto('/')
  await expect(sidebarUser(page)).toContainText('Ravi Kapoor')
  await sidebarUser(page).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/signin$/)
  // The invented administrator first, and nobody out of view at 1440 by 900. There is no switch to
  // an empty workspace: the service has one workspace, the demo's.
  await expect(page.getByRole('listitem').first()).toContainText('Ravi Kapoor')
  await expect(page.getByRole('listitem').last()).toBeInViewport()
  await expect(page.getByRole('switch')).toHaveCount(0)
  // The demo loaded, so the page says its company is invented; no label names this install.
  await expect(page.getByText('This is a demo. Pick who you are.')).toBeVisible()
  await expect(page.getByText(/is an invented company/)).toBeVisible()
  await page.getByRole('button', { name: /Tomas Eriksen/ }).click()
  await expect(page).toHaveURL(/\/inbox$/)
  await expect(sidebarUser(page)).toContainText('Tomas Eriksen')
})
