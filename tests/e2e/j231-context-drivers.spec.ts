import { expect, filterContext, go, test } from './go.ts'
import type { Page } from '@playwright/test'

// J231: a driver in Context (FR-150) is one more kind in the same list: Kind in Filter offers
// Driver and the address keeps it, and Context has no view of its own for drivers. A driver is
// written once and shows on both its metrics' pages: under What moves it on the one it moves, and
// under What it moves on the one that moves. The picked rows' Confirm again, in More, checks the
// drivers that were opened, as it does any item.

const bar = (page: Page) => page.getByRole('region', { name: 'Selected context' })
const titles = (page: Page) => page.locator('tbody [data-row-open]')

test('a driver is a kind in the Context list, and one record on both its metrics', async ({
  page,
}) => {
  // Jon Abara, who owns Sales: the demo's 13 published drivers and his own draft.
  await go(page, '/context?demo=drivers')
  // No view of their own: Show is All and Conflicts.
  await expect(page.getByRole('radiogroup', { name: 'Show' }).getByRole('radio')).toHaveText([
    /^All/,
    /^Conflicts/,
  ])
  await filterContext(page, 'Kind', /^Driver/)
  await expect(page).toHaveURL(/kind=driver/)
  await expect(titles(page)).toHaveCount(14)
  await titles(page).filter({ hasText: 'Higher Discount cost, higher Orders' }).click()
  const driver = page.getByRole('region', { name: 'Driver' })
  await expect(
    driver.getByRole('heading', { name: 'Higher Discount cost, higher Orders' }),
  ).toBeVisible()

  // Net revenue is moved by Gross sales, and itself moves Gross margin: one record each, read
  // from both ends.
  await go(page, '/definitions/Net%20revenue?demo=drivers')
  const moves = page.getByRole('main').getByRole('region', { name: 'What moves it' })
  await expect(
    moves
      .getByRole('tree', { name: 'What moves Net revenue' })
      .getByRole('treeitem', { name: /Gross sales/ }),
  ).toBeVisible()
  await expect(moves).toContainText(/What it moves\d+/)
  await expect(moves).toContainText('Gross margin')
  await go(page, '/definitions/Gross%20margin?demo=drivers')
  await expect(
    page
      .getByRole('main')
      .getByRole('tree', { name: 'What moves Gross margin' })
      .getByRole('treeitem', { name: /Net revenue/ })
      .first(),
  ).toBeVisible()
})

test('Confirm again checks the drivers that were opened', async ({ page }) => {
  await go(page, '/context?demo=drivers')
  await filterContext(page, 'Kind', /^Driver/)
  // The one due for a check, read in the quick view: that counts as opening it.
  const due = titles(page).filter({ hasText: 'Higher Discount cost, higher Orders' })
  await due.click()
  await expect(
    page.getByRole('heading', { name: 'Higher Discount cost, higher Orders' }),
  ).toBeVisible()
  await page
    .getByRole('button', { name: /^Close/ })
    .last()
    .click()
  await expect(page).not.toHaveURL(/dock=/)
  await page
    .getByRole('row', { name: /Higher Discount cost, higher Orders/ })
    .getByRole('checkbox')
    .click()
  // And one nobody opened yet.
  await page
    .getByRole('row', { name: /Higher Conversion rate, higher Orders/ })
    .getByRole('checkbox')
    .click()
  await expect(bar(page)).toContainText('2 selected')
  await bar(page).getByRole('button', { name: /^More/ }).click()
  await page.getByRole('menuitem', { name: /Confirm again/ }).click()
  await expect(page.getByText('1 checked', { exact: true })).toBeVisible()
  await expect(page.getByText('1 skipped: not opened yet').first()).toBeVisible()
  await expect(
    page.getByRole('row', { name: /Higher Discount cost, higher Orders/ }),
  ).not.toContainText('Needs a recheck')
})
