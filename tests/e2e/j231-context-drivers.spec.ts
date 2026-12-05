import { expect, filterContext, go, test } from './go.ts'
import type { Page } from '@playwright/test'

// J231: a driver in Context (FR-150) is one more kind in the same list: Kind in Filter offers
// Driver and the address keeps it, and Context has no view of its own for drivers. A driver is
// written once and shows on both its metrics' pages: under What moves it on the one it moves, and
// under What it moves on the one that moves. The tree's heading says Beta, and nothing else does;
// its rows start where their level does, each with its own why.
// The picked rows' Confirm again, in More, checks the drivers that were opened, as it does any item.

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
  await expect(page.getByText('Beta', { exact: true })).toHaveCount(0)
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
  // The tree says Beta beside its heading, and only there.
  await expect(moves.getByRole('heading', { name: /^What moves it( \d+)? Beta$/ })).toBeVisible()
  await expect(page.getByText('Beta', { exact: true })).toHaveCount(1)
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

test('the Beta pill sits beside the tree heading at phone width, never scrolling sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await go(page, '/definitions/Net%20revenue?demo=drivers')
  const heading = page
    .getByRole('main')
    .getByRole('region', { name: 'What moves it' })
    .getByRole('heading', { name: /^What moves it( \d+)? Beta$/ })
  const pill = heading.getByText('Beta', { exact: true })
  await expect(pill).toBeVisible()
  const [h, p] = await Promise.all([heading.boundingBox(), pill.boundingBox()])
  // On the heading's one line, inside the screen.
  expect(p!.y + p!.height).toBeLessThanOrEqual(h!.y + h!.height + 1)
  expect(p!.x + p!.width).toBeLessThanOrEqual(390)
  expect(
    await page.evaluate(
      () => document.scrollingElement!.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0)
})

for (const width of [1440, 390]) {
  test(`the rows of one level start at one place, whatever they say (${width})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await go(page, '/definitions/Net%20revenue?demo=drivers')
    const tree = page.getByRole('main').getByRole('tree', { name: 'What moves Net revenue' })
    const rows = tree.locator('[role="treeitem"][aria-level="1"]')
    await expect(rows).toHaveCount(3)
    // Each row's way mark is where its line starts: the same x on every row of the level.
    const starts = await rows.evaluateAll((els) =>
      els.map((el) => Math.round(el.querySelector('[role="img"]')!.getBoundingClientRect().x)),
    )
    expect(new Set(starts).size).toBe(1)
    // Each row says its own why, not its parent's, whole on hover where it is cut.
    const whys = await rows.evaluateAll((els) =>
      els.map(
        (el) =>
          [...el.querySelectorAll('[title]')].find((t) => t.textContent === t.getAttribute('title'))
            ?.textContent,
      ),
    )
    expect(new Set(whys).size).toBe(3)
    expect(whys).not.toContain(undefined)
  })
}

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
