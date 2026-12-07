import { expect, test, type Page } from '@playwright/test'

/*
  What a person trying the demo meets of drivers (FR-150), on the demo's own data
  (playwright.seed.config.ts): the 13 drivers its present publishes (db/seed/fixtures/drivers.ts)
  under What moves it on a metric's page, as a tree that reads a step deeper from Net revenue. Context
  does not list them. The tree says Beta beside its heading, and nothing else does.
*/

/** A first visit lands in the app as the invented administrator; from there any address opens. */
async function open(page: Page, address: string) {
  await page.goto('/')
  await expect(page).toHaveURL(/\/inbox$/)
  await page.goto(address)
}

const main = (page: Page) => page.getByRole('main')
const moves = (page: Page) => main(page).getByRole('region', { name: 'What moves it' })

test("Net revenue's page shows what moves it, and what it moves in turn", async ({ page }) => {
  await open(page, '/definitions/Net%20revenue')
  const region = moves(page)
  await expect(region.getByRole('heading', { name: /^What moves it( \d+)? Beta$/ })).toBeVisible()
  await expect(page.getByText('Beta', { exact: true })).toHaveCount(1)
  // Its three parts, each with its own why.
  const tree = region.getByRole('tree', { name: 'What moves Net revenue' })
  await expect(tree.getByRole('treeitem')).toHaveCount(3)
  for (const part of ['Gross sales', 'Returns', 'Discount cost'])
    await expect(tree.getByRole('treeitem', { name: new RegExp(part) })).toBeVisible()
  await expect(tree).toContainText('Net revenue starts from gross sales')
  await expect(tree).toContainText('Discounts are taken off net revenue')
  // And the two metrics it moves.
  await expect(region).toContainText(/What it moves\d+/)
  await expect(region).toContainText('Gross margin')
  await expect(region).toContainText('Return on ad spend')
  await expect(page.getByText(/couldn't load|could not load|something went wrong/i)).toHaveCount(0)
})

test("Gross margin's tree opens a step deeper, through Net revenue", async ({ page }) => {
  await open(page, '/definitions/Gross%20margin')
  const tree = moves(page).getByRole('tree', { name: 'What moves Gross margin' })
  // Net revenue and Discount cost in Sweden at the first level, and Net revenue's three parts
  // under it.
  await expect(tree.locator('[role="treeitem"][aria-level="1"]')).toHaveCount(2)
  await expect(tree.locator('[role="treeitem"][aria-level="2"]')).toHaveCount(3)
  await expect(tree.getByRole('treeitem', { name: /Net revenue/ }).first()).toBeVisible()
  await expect(tree).toContainText('Sweden')
})

test('Orders has three drivers, one only in Norway, and a driver opens beside the page', async ({
  page,
}) => {
  await open(page, '/definitions/Orders')
  const tree = moves(page).getByRole('tree', { name: 'What moves Orders' })
  await expect(tree.getByRole('treeitem')).toHaveCount(3)
  const norway = tree.getByRole('treeitem', { name: /Discount cost/ })
  await expect(norway).toContainText('Norway')
  await norway.click()
  const panel = page.getByRole('region', { name: 'Driver' })
  await expect(
    panel.getByRole('heading', { name: 'Higher Discount cost, higher Orders' }),
  ).toBeVisible()
  // It holds in one market, which the panel says beside its two metrics.
  await expect(panel).toContainText('Norway only')
})

test('Context lists none of the drivers, and Kind does not offer Driver', async ({ page }) => {
  await open(page, '/context')
  await expect(main(page).getByRole('heading', { name: 'Context', exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Filter(?! by)/ }).click()
  await page.getByRole('option', { name: /^Kind/ }).click()
  await expect(page.getByRole('option', { name: /^Event/ })).toBeVisible()
  await expect(page.getByRole('option', { name: /^Driver/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await main(page).getByRole('textbox', { name: 'Search context' }).fill('Higher Gross sales')
  await expect(
    main(page).getByRole('button', { name: 'Higher Gross sales, higher Net revenue', exact: true }),
  ).toHaveCount(0)
})
