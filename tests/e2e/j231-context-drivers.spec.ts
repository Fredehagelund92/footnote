import { expect, filterContext, go, test } from './go.ts'
import type { Page } from '@playwright/test'

// J231: Context's Drivers (FR-150). Kind in Filter offers Driver on All, and Drivers beside All
// and Conflicts lists every driver under the metric it moves: which way, the metric that moves and
// why, where it holds and how its owner knows. A driver whose own metric has drivers opens a step
// deeper. The picked rows' bar leads with Confirm again, which takes the drivers that were opened.

const show = (page: Page) => page.getByRole('radiogroup', { name: 'Show' })
const bar = (page: Page) => page.getByRole('region', { name: 'Selected context' })

test('Drivers lists each driver under the metric it moves, a step deeper on request', async ({
  page,
}) => {
  // Jon Abara, who owns Sales: the demo's 13 published drivers and his own draft.
  await go(page, '/context?demo=drivers')
  // On All, Kind has Driver, and the address keeps it.
  await filterContext(page, 'Kind', /^Driver/)
  await expect(page).toHaveURL(/kind=driver/)
  await expect(page.locator('tbody [data-row-open]')).toHaveCount(14)

  await show(page)
    .getByRole('radio', { name: /^Drivers/ })
    .click()
  await expect(page).toHaveURL(/show=drivers/)
  // Drivers are all one kind: the Kind chip goes, and so do Group and Sort.
  await expect(page).not.toHaveURL(/kind=/)
  await expect(page.getByRole('button', { name: /^Group/ })).toHaveCount(0)
  await expect(page.getByText('14 drivers', { exact: true })).toBeVisible()

  const orders = page.getByRole('button', { name: /^Orders/ })
  await expect(orders).toHaveText('Orders4 drivers, 1 needing a recheck, 1 not published yet')
  const norway = page.getByRole('row', { name: /Higher Discount cost, higher Orders/ })
  await expect(norway).toContainText('Price promotions in Norway lift orders while they run.')
  await expect(norway).toContainText('Norway')
  await expect(norway).toContainText('Believed')
  await expect(norway.getByRole('img', { name: 'Higher, higher' })).toBeVisible()
  const lower = page.getByRole('row', { name: /Higher Returns, lower Net revenue/ }).first()
  await expect(lower.getByRole('img', { name: 'Higher, lower' })).toBeVisible()
  await expect(lower).toContainText('Part of the calculation')

  // Net revenue moves Gross margin and has drivers of its own: they open under it, deeper.
  const open = page.getByRole('button', { name: 'Show what moves Net revenue' }).first()
  await open.click()
  await expect(page.getByRole('button', { name: 'Hide what moves Net revenue' })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  await expect(
    page.getByRole('row', { name: /Higher Gross sales, higher Net revenue/ }),
  ).toHaveCount(2)

  // A metric's heading folds its drivers away.
  await orders.click()
  await expect(norway).toHaveCount(0)
})

test('Confirm again leads the bar, and checks the drivers that were opened', async ({ page }) => {
  await go(page, '/context?demo=drivers')
  await show(page)
    .getByRole('radio', { name: /^Drivers/ })
    .click()
  const confirm = bar(page).getByRole('button', { name: 'Confirm again' })
  // A driver nobody opened yet: Confirm again says why before it is pressed.
  const unread = page.getByRole('row', { name: /Higher Conversion rate, higher Orders/ })
  await unread.getByRole('checkbox').click()
  await expect(confirm).toHaveAttribute('aria-disabled', 'true')
  await expect(confirm).toHaveAccessibleDescription(/Open it first/)
  await page.keyboard.press('Escape')

  // Reading the due one in the quick view counts as opening it.
  const due = page.getByRole('row', { name: /Higher Discount cost, higher Orders/ })
  await due.getByRole('button', { name: /^Higher Discount cost, higher Orders\. / }).click()
  await expect(
    page.getByRole('heading', { name: 'Higher Discount cost, higher Orders' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await due.getByRole('checkbox').click()
  await confirm.click()
  await expect(page.getByText('1 checked', { exact: true }).last()).toBeVisible()
  await expect(page.getByRole('button', { name: /^Orders/ })).toHaveText(
    'Orders4 drivers, 1 not published yet',
  )
})
