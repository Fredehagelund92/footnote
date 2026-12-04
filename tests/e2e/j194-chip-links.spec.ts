import type { Page } from '@playwright/test'
import { expect, go, mode, test } from './go.ts'

// J194: a name's chip is a way to it. In an item's panel, a metric or a value in "Agents use it
// for" shows one card when pointed at or reached by Tab (what it is, how many context items apply,
// Show in Context, Open), and a press opens it in the same panel with a way back: a metric its
// definition, a value its dimension's definition at the value's row, lit. In the Context list the
// same names filter instead: their icon turns into a funnel with a Filter by tip, they look pressed
// while on, the keyboard reaches them, and the row's More menu has them too. In the History window
// a press shows the card only, and its Open closes the window first. On a phone a tap shows the
// card, with Open in it.

const title = 'Norway orders are card and cash payments only'
const panel = (page: Page) => page.getByRole('region', { name: 'Context' })

/** The item's panel beside Context, with its Details open. */
async function itemPanel(page: Page) {
  await go(page, '/context')
  await page.getByRole('button', { name: title, exact: true }).click()
  await expect(panel(page).getByRole('heading', { name: title })).toBeVisible()
  const details = panel(page).getByRole('button', { name: 'Details' })
  if ((await details.getAttribute('aria-expanded')) !== 'true') await details.click()
  return panel(page)
}

test.describe('1440', () => {
  test("a name in an item's panel shows its card and opens in the same panel, with Back", async ({
    page,
  }) => {
    const item = await itemPanel(page)
    const orders = item.getByRole('button', { name: 'Orders', exact: true })
    await orders.hover()
    const card = page.getByRole('dialog', { name: 'Orders' })
    await expect(card).toContainText('A metric in Sales')
    await expect(card).toContainText(/\d+ context items? appl/)
    await expect(card.getByRole('link', { name: 'Show in Context' })).toHaveAttribute(
      'href',
      '/context?metric=Orders',
    )
    await expect(card.getByRole('button', { name: 'Open Orders' })).toBeVisible()

    // A press opens the metric in the same panel, which keeps the way back to the item.
    await orders.click()
    await expect(page).toHaveURL(/dock=def\.Orders/)
    const definition = page.getByRole('region', { name: 'Definition' })
    await expect(definition.getByRole('heading', { name: 'Orders' })).toBeVisible()
    await expect(definition.getByRole('button', { name: `Back to ${title}` })).toBeVisible()
    await page.goBack()
    await expect(panel(page).getByRole('heading', { name: title })).toBeVisible()

    // A value has no page of its own: its dimension's definition opens at its row, lit.
    const details = panel(page).getByRole('button', { name: 'Details' })
    if ((await details.getAttribute('aria-expanded')) !== 'true') await details.click()
    await panel(page).getByRole('button', { name: 'Norway', exact: true }).click()
    await expect(page).toHaveURL(/dock=def\.Market&value=Norway/)
    const row = definition.locator('li[aria-current="true"]')
    await expect(row).toHaveAttribute('data-value', 'Norway')
    await expect(row).toBeInViewport()
  })

  test('the keyboard shows the card on focus, Escape puts it away and Enter opens', async ({
    page,
  }) => {
    const item = await itemPanel(page)
    // Tab from Details reaches the first name it applies to.
    await item.getByRole('button', { name: 'Details' }).focus()
    await page.keyboard.press('Tab')
    const orders = item.getByRole('button', { name: 'Orders', exact: true })
    await expect(orders).toBeFocused()
    await expect(page.getByRole('dialog', { name: 'Orders' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Orders' })).toHaveCount(0)
    await expect(orders).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/dock=def\.Orders/)
  })

  test("the Context list's names filter, and look it", async ({ page }) => {
    await go(page, '/context')
    const row = page.locator('tr', { has: page.getByRole('button', { name: title, exact: true }) })
    const norway = row.getByRole('button', { name: 'Filter by Market is Norway' })
    await expect(norway).toHaveAttribute('aria-pressed', 'false')
    // A filter chip is a stop for the keyboard, with no card of its own.
    await expect(norway).not.toHaveAttribute('tabindex', '-1')
    await expect(norway).not.toHaveAttribute('aria-haspopup')
    await norway.hover()
    await expect(page.locator('[data-slot=tooltip-content]')).toHaveText('Filter by Norway')
    // Pointed at, its icon is a funnel.
    await expect(norway.locator('svg').first()).toHaveClass(/lucide-list-filter/)

    await norway.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/[?&]d\.market=norway(&|$)/)
    await expect(norway).toHaveAttribute('aria-pressed', 'true')

    // The row's More menu filters by its names too, and takes a filter that is on off again.
    await row.getByRole('button', { name: `More for ${title}` }).click()
    await page.getByRole('menuitem', { name: 'Stop filtering by Norway' }).click()
    await expect(page).not.toHaveURL(/d\.market=/)
  })

  test("in the History window a name's press shows its card, whose Open closes the window first", async ({
    page,
  }) => {
    test.skip(mode === 'http', "the mock's Spain VAT item has the versions this opens")
    await go(page, '/context/itm_spain_vat_in')
    await page.getByRole('button', { name: /^Jon published it/ }).click()
    const history = page.getByRole('dialog', { name: /^Version 1 of / })
    await expect(history).toBeVisible()
    await history.getByRole('button', { name: 'Sales', exact: true }).click()
    const card = page.getByRole('dialog', { name: 'Sales' })
    await expect(card).toContainText('A domain')
    // The press never opens a panel behind the window.
    await expect(history).toBeVisible()
    await expect(page).not.toHaveURL(/dock=/)
    await card.getByRole('button', { name: 'Open Sales' }).click()
    await expect(history).toHaveCount(0)
    await expect(page).toHaveURL(/\/settings\/domains\/(area_)?sales$/)
  })
})

test.describe('390, touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('a tap shows the card first, with Open full width in it', async ({ page }) => {
    const item = await itemPanel(page)
    const before = page.url()
    await item.getByRole('button', { name: 'Orders', exact: true }).tap()
    const card = page.getByRole('dialog', { name: 'Orders' })
    await expect(card).toContainText('A metric in Sales')
    expect(page.url()).toBe(before)
    const open = card.getByRole('button', { name: 'Open Orders' })
    expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await open.tap()
    await expect(page).toHaveURL(/dock=def\.Orders/)
  })
})
