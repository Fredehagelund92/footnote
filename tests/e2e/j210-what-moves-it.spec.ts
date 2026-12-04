import type { Page } from '@playwright/test'
import { expect, go, signInAs, test } from './go.ts'

// J210, what moves a metric (FR-150): a metric's page, and its quick view, show the drivers people
// wrote as an indented tree under "What moves it", where the add row writes one as a sentence with
// two blanks. Enter keeps it as the writer's draft and opens its panel for a source; an owner then
// publishes it, with Undo, and anyone else sends it to the owner. The same at 1440 and 390 wide,
// never scrolling sideways.

const widths = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
] as const

/** Writes a driver of `to` from its page's add row, by keyboard: A, the metric, the way, why. */
async function addDriver(page: Page, to: string, from: string, way: string, why: string) {
  await expect(page.getByRole('button', { name: `Add what moves ${to}` })).toBeVisible()
  await page.keyboard.press('a')
  const add = page.getByRole('group', { name: `Add what moves ${to}` })
  await expect(add).toBeVisible()
  await page.keyboard.type(from.slice(0, 7))
  await page.keyboard.press('Enter')
  await expect(add).toContainText(from)
  await expect(add.getByRole('radio', { name: /is higher/ })).toBeFocused()
  if (way === 'is lower') await page.keyboard.press('ArrowRight')
  await expect(add.getByRole('radio', { name: new RegExp(way) })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.keyboard.press('Enter')
  await expect(add.getByRole('textbox', { name: 'Why people believe it' })).toBeFocused()
  await page.keyboard.type(why)
  await page.keyboard.press('Enter')
  await expect(add).toHaveCount(0)
}

const toasts = (page: Page) => page.locator('[data-sonner-toast]')

const sideways = (page: Page) =>
  page.evaluate(() => document.scrollingElement!.scrollWidth - document.documentElement.clientWidth)

for (const { name, width, height } of widths) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } })

    test('an owner writes what moves a metric, publishes it, and can take it back', async ({
      page,
    }) => {
      await go(page, '/definitions/Orders')
      const moves = page.getByRole('main').getByRole('region', { name: 'What moves it' })
      await expect(moves).toContainText('Nobody has written what moves Orders yet.')

      await addDriver(
        page,
        'Orders',
        'On-time shipping rate',
        'is higher',
        'When parcels arrive late, fewer people order again within the month.',
      )
      // Kept as a draft, shown in the tree, and its panel opens with the cursor in Source.
      const tree = moves.getByRole('tree', { name: 'What moves Orders' })
      const row = tree.getByRole('treeitem', { name: /On-time shipping rate/ })
      await expect(row).toContainText('Draft')
      await expect(page).toHaveURL(/dock=context\./)
      const panel = page.getByRole('region', { name: 'Driver' })
      await expect(
        panel.getByRole('heading', { name: 'Higher On-time shipping rate, higher Orders' }),
      ).toBeVisible()
      await expect(panel.getByRole('textbox', { name: 'A link to the source' })).toBeFocused()
      await expect(panel.getByRole('button', { name: /^Publish/ })).toBeDisabled()
      await page.keyboard.type('https://wiki.example/ops/late-parcels')
      await panel
        .getByRole('textbox', { name: 'A sentence copied from the source' })
        .fill('Repeat orders fell in the four weeks after each late delivery.')
      await page.keyboard.press('ControlOrMeta+Enter')

      const toast = toasts(page).filter({ hasText: 'Published' })
      await expect(toast).toBeVisible()
      await expect(row).not.toContainText('Draft')
      await expect(row.getByTitle(/^Live/)).toBeVisible()
      expect(await sideways(page)).toBe(0)

      // Undo takes the publish back: it is a draft again.
      await toast.getByRole('button', { name: 'Undo' }).click()
      await expect(row).toContainText('Draft')
    })
  })
}

test('someone who owns no domain sends what moves a metric to its owner', async ({ page }) => {
  await signInAs(page, 'Ines Duarte')
  await go(page, '/definitions/Orders')
  await addDriver(
    page,
    'Orders',
    'Support contacts',
    'is lower',
    'People who wait for a refund do not order again.',
  )
  const panel = page.getByRole('region', { name: 'Driver' })
  await expect(
    panel.getByRole('heading', { name: 'Higher Support contacts, lower Orders' }),
  ).toBeVisible()
  await panel
    .getByRole('textbox', { name: 'A link to the source' })
    .fill('https://wiki.example/support/refund-waits')
  await panel
    .getByRole('textbox', { name: 'A sentence copied from the source' })
    .fill('Half of the people who waited over a week for a refund never ordered again.')
  await panel.getByRole('button', { name: /^Send to the owner/ }).click()
  await expect(toasts(page).filter({ hasText: 'Sent to the owners of Sales' })).toBeVisible()
  const row = page
    .getByRole('tree', { name: 'What moves Orders' })
    .getByRole('treeitem', { name: /Support contacts/ })
  await expect(row).toContainText('Waiting for review')
  expect(await sideways(page)).toBe(0)
})

test('the quick view shows what moves the metric at every depth, and the tree moves with the list keys', async ({
  page,
}) => {
  await go(page, '/definitions/Orders')
  await addDriver(
    page,
    'Orders',
    'New customers',
    'is higher',
    'First orders are a third of all orders.',
  )
  await go(page, '/definitions/New%20customers')
  await addDriver(
    page,
    'New customers',
    'Marketing spend',
    'is higher',
    'Paid campaigns bring most first-time buyers.',
  )
  // On the page of the metric a driver starts from, it is under What it moves.
  await expect(page.getByRole('main').getByRole('region', { name: 'What moves it' })).toContainText(
    'What it moves1',
  )

  await go(page, '/definitions?dock=def.Orders')
  const panel = page.getByRole('region', { name: 'Definition' })
  const tree = panel.getByRole('tree', { name: 'What moves Orders' })
  const item = (name: string) => tree.getByRole('treeitem', { name: new RegExp(name) })
  await expect(item('New customers')).toHaveAttribute('aria-level', '1')
  await expect(item('Marketing spend')).toHaveAttribute('aria-level', '2')

  await item('New customers').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(item('New customers')).toHaveAttribute('aria-expanded', 'false')
  await expect(item('Marketing spend')).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('j')
  await expect(item('Marketing spend')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/dock=context\./)
  const driver = page.getByRole('region', { name: 'Driver' })
  await expect(
    driver.getByRole('heading', { name: 'Higher Marketing spend, higher New customers' }),
  ).toBeVisible()
  await expect(driver).toContainText("Agents don't get drivers yet.")
})
