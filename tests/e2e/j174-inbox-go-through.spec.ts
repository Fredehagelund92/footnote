import type { Page } from '@playwright/test'
import { expect, go, test } from './go.ts'

// J174: Go through. W, or the button beside the search field, opens what the list shows under
// Needs me one card at a time, with its place in the pane's bar. A decision opens the run's next
// card, J passes one without deciding, a reload keeps the place, and Esc returns to the list on
// the card the run was on. After the last card the run ends, says what is left, and offers to go
// through it again. The arrows step a run as J and K do (Down and Right for the next card, Up and
// Left for the previous), from nowhere or from a button on the card, never from a field. On a phone
// it is the card's own page with the same bar.

const bar = (page: Page) => page.locator('section h2').first()
const goThrough = (page: Page) => page.getByRole('button', { name: 'Go through', exact: true })
// The number of cards the button goes through is the tab's: it carries no count of its own.
const needsMe = async (page: Page) =>
  Number((await page.getByRole('radio', { name: /^Needs me \d+$/ }).innerText()).replace(/\D/g, ''))

test('W goes through Needs me one card at a time, and a reload and Esc keep the place', async ({
  page,
}) => {
  await go(page, '/inbox')
  const total = await needsMe(page)
  expect(total).toBeGreaterThan(3)
  // W is the page's while nothing that takes typing has the focus.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('w')
  await expect(page).toHaveURL(/[?&]run=[a-z0-9]+/)
  await expect(bar(page)).toContainText(`1 of ${total}`)
  await expect(bar(page)).toContainText('Needs me')
  // The list steps aside; what comes next stands beside the card.
  await expect(page.getByRole('textbox', { name: 'Search the Inbox' })).toBeHidden()
  const next = page.getByRole('complementary', { name: 'Next up' })
  await expect(next).toContainText(`${total} left to go through`)
  const second = (await next.getByRole('button').first().textContent())!.trim()

  // J passes a card without deciding it, and K goes back.
  await page.keyboard.press('j')
  await expect(bar(page)).toContainText(`2 of ${total}`)
  await expect(page.getByRole('region', { name: second })).toBeVisible()
  await page.keyboard.press('k')
  await expect(bar(page)).toContainText(`1 of ${total}`)

  // A decision opens the run's next card, and the run keeps its size.
  await page.locator('button[data-primary]').click()
  await expect(bar(page)).toContainText(`2 of ${total}`)
  await expect(next).toContainText(`${total - 1} left to go through`)

  await page.reload()
  await expect(bar(page)).toContainText(`2 of ${total}`)

  const at = new URL(page.url()).searchParams.get('card')!
  await page.keyboard.press('Escape')
  await expect(page).not.toHaveURL(/[?&]run=/)
  await expect(page.locator(`[data-row-open="${at}"]`)).toBeFocused()
})

test('the arrows go through a run as J and K do, and a field keeps its own', async ({ page }) => {
  await go(page, '/inbox')
  const total = await needsMe(page)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('w')
  await expect(page).toHaveURL(/[?&]run=[a-z0-9]+/)
  await expect(page.getByRole('complementary', { name: 'Next up' })).toBeVisible()
  await expect(bar(page)).toContainText(`1 of ${total}`)

  // From nowhere: Down and Right go on, Up and Left go back, and the first card stays the first.
  await page.keyboard.press('ArrowDown')
  await expect(bar(page)).toContainText(`2 of ${total}`)
  await page.keyboard.press('ArrowRight')
  await expect(bar(page)).toContainText(`3 of ${total}`)
  await page.keyboard.press('ArrowUp')
  await expect(bar(page)).toContainText(`2 of ${total}`)
  await page.keyboard.press('ArrowLeft')
  await expect(bar(page)).toContainText(`1 of ${total}`)
  await page.keyboard.press('ArrowLeft')
  await expect(bar(page)).toContainText(`1 of ${total}`)

  // From a button on the card, where a step from inside the pane leaves the focus: the card's one
  // decision.
  await page.locator('button[data-primary]').focus()
  await page.keyboard.press('ArrowRight')
  await expect(bar(page)).toContainText(`2 of ${total}`)
  await expect(page.locator('button[data-primary]')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(bar(page)).toContainText(`3 of ${total}`)
  await page.keyboard.press('ArrowLeft')
  await expect(bar(page)).toContainText(`2 of ${total}`)
  await page.keyboard.press('ArrowLeft')
  await expect(bar(page)).toContainText(`1 of ${total}`)

  // A field keeps its arrows: Left in a comment moves the cursor, not the run.
  const box = page.getByRole('textbox', { name: 'Write a comment' })
  await box.click()
  await page.keyboard.type('Checking')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await expect(bar(page)).toContainText(`1 of ${total}`)
  await expect(box).toContainText('Checking')
})

test('a run follows the search, ends, and goes through the cards passed again', async ({
  page,
}) => {
  await go(page, '/inbox')
  const rows = page.locator('[data-row-open]')
  await expect(rows.first()).toBeVisible()
  const all = await rows.count()
  await page.getByRole('textbox', { name: 'Search the Inbox' }).fill('Germany')
  // The demo data answers a few cards (the mock three, the service two): the run holds as many as
  // the search left on the list.
  await expect(rows).not.toHaveCount(all)
  const n = await rows.count()
  expect(n).toBeGreaterThanOrEqual(2)
  await expect(goThrough(page)).toHaveText('Go through')
  await goThrough(page).click()
  await expect(bar(page)).toContainText(`1 of ${n}`)
  await expect(bar(page)).toContainText('Needs me, matching “Germany”')

  // The last card's Next goes to the end, which counts what still needs the person.
  for (let at = 2; at <= n; at++) {
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(bar(page)).toContainText(`${at} of ${n}`)
  }
  await page.keyboard.press('j')
  await expect(page).toHaveURL(/[?&]card=end/)
  await expect(page.getByRole('heading', { name: `You went through ${n} cards` })).toBeVisible()
  await expect(page.getByText('still need you')).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Next up' })).toBeHidden()

  // Enter takes the end's one decision: the cards passed, again.
  await page.keyboard.press('Enter')
  await expect(bar(page)).toContainText(`1 of ${n}`)
  await page.getByRole('button', { name: 'Back to the list' }).click()
  await expect(page).not.toHaveURL(/[?&]run=/)
  await expect(page.getByRole('textbox', { name: 'Search the Inbox' })).toBeVisible()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('Go through opens the card page with its place, and the arrow returns to the list', async ({
    page,
  }) => {
    await go(page, '/inbox')
    const total = await needsMe(page)
    await goThrough(page).tap()
    await expect(bar(page)).toContainText(`1 of ${total}`)
    const back = page.getByRole('button', { name: 'Back to the list' })
    // Under a finger the bar's controls are 44 px.
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await page.getByRole('button', { name: 'Next', exact: true }).tap()
    await expect(bar(page)).toContainText(`2 of ${total}`)
    await back.tap()
    await expect(page).not.toHaveURL(/[?&]run=/)
    await expect(goThrough(page)).toBeVisible()
  })
})
