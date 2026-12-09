import type { Locator, Page } from '@playwright/test'
import { expect, go, signInAs, test } from './go.ts'

// J210, what moves a metric (FR-150): a metric's page, and its quick view, show the drivers people
// wrote as an indented tree under "What moves it". The add row is the driver's compact form, a
// sentence with two blanks and why: an owner publishes it in one step, anyone else sends it to the
// owner, and either may keep it as a draft. A driver needs no source. Its panel shows what the form
// set and whose claim it is, and Edit turns it into the same form. The same at 1440 and 390 wide,
// never scrolling sideways.

const widths = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
] as const

/**
 * Writes a driver of `to` from its page's add row, by keyboard: A, the metric, the way, why, then
 * Enter to publish or send it, or Save as draft.
 */
async function addDriver(
  page: Page,
  to: string,
  from: string,
  way: 'higher' | 'lower',
  why: string,
  keep: 'send' | 'draft' = 'send',
) {
  await expect(page.getByRole('button', { name: `Add what moves ${to}` })).toBeVisible()
  await page.keyboard.press('a')
  const add = page.getByRole('group', { name: `Add what moves ${to}` })
  await expect(add).toBeVisible()
  await page.keyboard.type(from.slice(0, 7))
  await page.keyboard.press('Enter')
  await expect(add).toContainText(from)
  const ways = add.getByRole('combobox', { name: `What ${to} does` })
  await expect(ways).toBeFocused()
  if (way === 'lower') await pickWay(page, ways, 'lower')
  else await page.keyboard.press('Tab')
  await expect(add.getByRole('textbox', { name: 'Why people believe it' })).toBeFocused()
  await page.keyboard.type(why)
  if (keep === 'draft') await add.getByRole('button', { name: 'Save as draft' }).click()
  else await page.keyboard.press('Enter')
  await expect(add).toHaveCount(0)
}

/** Chooses which way from the way's menu. */
async function pickWay(page: Page, ways: Locator, way: 'higher' | 'lower') {
  await ways.click()
  await page.getByRole('option', { name: way }).click()
  await expect(ways).toContainText(way)
}

const toasts = (page: Page) => page.locator('[data-sonner-toast]')

const sideways = (page: Page) =>
  page.evaluate(() => document.scrollingElement!.scrollWidth - document.documentElement.clientWidth)

for (const { name, width, height } of widths) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } })

    test('an owner writes what moves a metric, publishes it in one step, and changes it in its panel', async ({
      page,
    }) => {
      await go(page, '/definitions/Orders')
      const moves = page.getByRole('main').getByRole('region', { name: 'What moves it' })
      await expect(moves).toContainText('Nobody has written what moves Orders yet.')

      await addDriver(
        page,
        'Orders',
        'On-time shipping rate',
        'higher',
        'When parcels arrive late, fewer people order again within the month.',
      )
      // Published at once, with no source. The page stays as it is: the row opens in its tree and
      // the toast offers Open, which opens the driver's panel.
      const published = toasts(page).filter({ hasText: 'Published' })
      await expect(published).toBeVisible()
      const tree = moves.getByRole('tree', { name: 'What moves Orders' })
      const row = tree.getByRole('treeitem', { name: /On-time shipping rate/ })
      await expect(row.getByTitle(/^Live/)).toBeVisible()
      await expect(page).not.toHaveURL(/dock=/)
      await expect(page.getByRole('region', { name: 'Driver' })).toHaveCount(0)
      await published.getByRole('button', { name: 'Open' }).click()
      await expect(page).toHaveURL(/dock=context\./)
      const panel = page.getByRole('region', { name: 'Driver' })
      await expect(
        panel.getByRole('heading', { name: 'Higher On-time shipping rate, higher Orders' }),
      ).toBeVisible()
      // What the form set and whose claim it is, nothing else.
      await expect(panel.getByRole('region', { name: 'Whose claim it is' })).toContainText('Sales')
      await expect(panel).not.toContainText('Source')
      await expect(panel).not.toContainText('Written about')
      expect(await sideways(page)).toBe(0)

      // Edit turns the panel into the same form: the way changes, and so does the sentence.
      await panel.getByRole('button', { name: 'Edit' }).click()
      const form = panel.getByRole('group', { name: 'Change what it says' })
      await pickWay(page, form.getByRole('combobox', { name: 'What Orders does' }), 'lower')
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect(form).toHaveCount(0)
      await expect(
        panel.getByRole('heading', { name: 'Higher On-time shipping rate, lower Orders' }),
      ).toBeVisible()
      await expect(row.getByTitle(/^Live/)).toBeVisible()
    })
  })
}

test('a draft published from its panel stays open as the published driver', async ({ page }) => {
  await go(page, '/definitions/Orders')
  await addDriver(
    page,
    'Orders',
    'Marketing spend',
    'higher',
    'Paid campaigns bring orders within the week.',
    'draft',
  )
  const row = page
    .getByRole('tree', { name: 'What moves Orders' })
    .getByRole('treeitem', { name: /Marketing spend/ })
  await expect(row).toContainText('Draft')
  await expect(page).not.toHaveURL(/dock=/)
  await toasts(page)
    .filter({ hasText: 'Draft saved' })
    .getByRole('button', { name: 'Open' })
    .click()
  const panel = page.getByRole('region', { name: 'Driver' })
  await expect(panel).toContainText('a draft by')
  await panel.getByRole('button', { name: /^Publish/ }).click()
  await expect(toasts(page).filter({ hasText: 'Published' })).toBeVisible()
  await expect(row.getByTitle(/^Live/)).toBeVisible()
  // Published, the driver has an id of its own: the panel follows it, and never says it is gone.
  await expect(
    panel.getByRole('heading', { name: 'Higher Marketing spend, higher Orders' }),
  ).toBeVisible()
  await expect(panel).toContainText('owned by')
  await expect(page.getByText("isn't in Context any more")).toHaveCount(0)
})

test('someone who owns no domain sends what moves a metric to its owner', async ({ page }) => {
  await signInAs(page, 'Ines Duarte')
  await go(page, '/definitions/Orders')
  await expect(page.getByRole('main').getByRole('region', { name: 'What moves it' })).toBeVisible()
  await page.keyboard.press('a')
  await expect(
    page
      .getByRole('group', { name: 'Add what moves Orders' })
      .getByRole('button', { name: /^Send to Sales/ }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await addDriver(
    page,
    'Orders',
    'Support contacts',
    'lower',
    'People who wait for a refund do not order again.',
  )
  const sent = toasts(page).filter({ hasText: /^Sent to .+, owner of Sales/ })
  await expect(sent).toBeVisible()
  await sent.getByRole('button', { name: 'Open' }).click()
  const panel = page.getByRole('region', { name: 'Driver' })
  await expect(
    panel.getByRole('heading', { name: 'Higher Support contacts, lower Orders' }),
  ).toBeVisible()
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
    'higher',
    'First orders are a third of all orders.',
  )
  await go(page, '/definitions/New%20customers')
  await addDriver(
    page,
    'New customers',
    'Marketing spend',
    'higher',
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
  await expect(driver.getByRole('button', { name: 'Edit' })).toBeVisible()
})
