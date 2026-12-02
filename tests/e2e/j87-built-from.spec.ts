import { expect, go, test } from './go.ts'

// J87, what a metric is built from (FR-143): a synced metric's page says, under its description,
// what its tool's structure says it is built from and what is built from it. A ratio's two inputs
// are lines of its tree; an input's page names the columns it reads and links the metrics it is
// used by. The same at 1440 and 390 wide, where the rows wrap and the page never scrolls sideways.
// The context about it is one 36 px line per item, 44 px under a finger: with its scope chips from
// 36 rem of list width (the page at 1440), the plain line below that (the page at 390).

const widths = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
] as const

for (const { name, width, height } of widths) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } })

    test('shows a ratio’s inputs, and an input says what uses it', async ({ page }) => {
      await go(page, '/definitions/Cost%20per%20acquisition')
      const main = page.getByRole('main')
      const built = main.getByRole('region', { name: 'How it is built' })
      await expect(built).toBeVisible()
      // Open under its description and its other names, above the context about it.
      const words = main.getByText('Marketing spend divided by first-time buyers', { exact: false })
      const source = main.getByText(/^Context about Cost per acquisition/)
      const box = async (l: typeof words) => (await l.boundingBox())!
      const [above, own, below] = [await box(words), await box(built), await box(source)]
      expect(own.y).toBeGreaterThanOrEqual(above.y + above.height)
      expect(own.y + own.height).toBeLessThanOrEqual(below.y)
      await expect(built).toContainText('Built from')
      // The inputs are the lines of its tree (J128), under the metric itself.
      await expect(built.getByRole('treeitem')).toContainText([
        'Cost per acquisition',
        'Marketing spend',
        'First-time buyers',
      ])

      await go(page, '/definitions/First-time%20buyers')
      const input = page.getByRole('main').getByRole('region', { name: 'How it is built' })
      await expect(input).toContainText('columnscustomer_idfirst_paid_order_at')
      await expect(input.getByRole('link')).toHaveText(['Cost per acquisition'])
      const sideways = await page.evaluate(
        () => document.scrollingElement!.scrollWidth - document.documentElement.clientWidth,
      )
      expect(sideways).toBe(0)
    })

    test('lists the context about it one line each, with its scope where there is room', async ({
      page,
    }) => {
      await go(page, '/definitions/First-time%20buyers')
      const list = page
        .getByRole('main')
        .getByText(/^Context about First-time buyers/)
        .locator('xpath=ancestor::p[1]/following-sibling::ul[1]')
      const row = list.getByRole('button').first()
      await expect(row).toBeVisible()
      expect((await row.boundingBox())!.height).toBe(36)
      // The domain's chip is the first of the scope; on a narrow list the row is the plain line.
      const chips = row.locator('span[aria-hidden]')
      if (width >= 1000) await expect(chips).toContainText('Customer value')
      else await expect(chips).toBeHidden()
      // Either way the row's name carries the scope, as the second line did.
      await expect(row).toHaveAccessibleName(/Customer value/)
    })

    test('says nothing on a metric its tool says nothing of', async ({ page }) => {
      await go(page, '/definitions/Churn%20rate')
      const main = page.getByRole('main')
      await expect(main.getByRole('heading', { name: 'Churn rate', level: 2 })).toBeVisible()
      await expect(main.getByText(/^Read from \w+\. Change it there\.$/)).toBeVisible()
      await expect(main.getByRole('region', { name: 'How it is built' })).toHaveCount(0)
    })
  })
}

test.describe('the context about it under a finger', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('is a plain line, each 44 px tall', async ({ page }) => {
    await go(page, '/definitions/First-time%20buyers')
    const list = page
      .getByRole('main')
      .getByText(/^Context about First-time buyers/)
      .locator('xpath=ancestor::p[1]/following-sibling::ul[1]')
    const row = list.getByRole('button').first()
    await expect(row).toBeVisible()
    expect((await row.boundingBox())!.height).toBe(44)
    await expect(row.locator('span[aria-hidden]')).toBeHidden()
  })
})
