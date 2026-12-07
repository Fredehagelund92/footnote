import { expect, go, test } from './go.ts'

// J231: Context does not list drivers (FR-150): Kind in Filter offers the four written kinds, and
// Context has no view of its own for drivers. A driver is written once and shows on both its
// metrics' pages: under What moves it on the one it moves, and under What it moves on the one that
// moves. The tree's heading says Beta, and nothing else does; its rows start where their level
// does, each with its own why. A driver's Applies to holds a place, never a metric.

test('Context lists no driver, and a driver is one record on both its metrics', async ({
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
  // 61 items with the demo's drivers: the 14 of them are not listed.
  await expect(page.getByText(/^44 of 47 context items$/)).toBeVisible()
  await expect(page.locator('tbody [data-row-open]', { hasText: /^Higher / })).toHaveCount(0)
  await page.getByRole('button', { name: /^Filter(?! by)/ }).click()
  await page.getByRole('option', { name: /^Kind/ }).click()
  await expect(page.getByRole('option')).toHaveText([/^Event/, /^Warning/, /^Rule/, /^Guide/])
  await page.keyboard.press('Escape')
  // An old link to the driver kind is read as no filter.
  await go(page, '/context?demo=drivers&kind=driver')
  await expect(page.getByRole('button', { name: 'Filter by Kind is Driver' })).toHaveCount(0)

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

test("a driver's Applies to offers a place, never a metric", async ({ page }) => {
  await go(page, '/context/itm_drv_discount_orders_norway/edit?demo=drivers')
  // The Norway driver holds in one market; its place is a chip.
  await expect(page.getByRole('button', { name: /^Applies to/ })).toBeVisible()
  await page.getByRole('button', { name: /^Applies to/ }).click()
  const picker = page.getByRole('combobox', { name: 'Search Applies to' })
  await expect(picker).toHaveAttribute('aria-controls', /.+/)
  await expect(page.getByPlaceholder('Search dimensions and values')).toBeVisible()
  // The dimensions are there and the metrics are not, whatever is typed.
  await expect(page.getByText('Metrics', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('option', { name: /^Market/ }).first()).toBeVisible()
  await picker.fill('Orders')
  await expect(page.getByRole('option', { name: /^Orders/ })).toHaveCount(0)
})
