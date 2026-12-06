import type { Locator } from '@playwright/test'
import { expect, go, newContext, signInAs, test } from './go.ts'

// J131, values people write (values without figures): a dimension's page lists the values context
// names in a table, and Jon, an admin, adds one there, which its search and the Applies to picker
// find at once; a value nobody has added yet is offered where an item is written. Ines, who owns
// no domain, pastes two values for Channel, which has no domain, so they wait for an admin, in the
// table for her too; Ravi publishes them from the Names card.

/** The names of the values the table shows, in its order. */
const shown = (values: Locator) =>
  values.locator('tr[data-value]').evaluateAll((rows) => rows.map((r) => r.dataset.value))

test('people add values on a dimension’s page and where they write, and an admin publishes the rest', async ({
  page,
}) => {
  await go(page, '/definitions/Product')
  const values = page.getByRole('region', { name: /^Values/ })
  // Every item names a product, so all four are named by context, most named first.
  await expect(values.getByRole('rowheader', { name: 'Named by context 4' })).toBeVisible()
  await expect
    .poll(async () => (await shown(values)).sort())
    .toEqual(['Camping', 'Climbing', 'Clothing', 'Footwear'])
  await values.getByRole('button', { name: 'Add value' }).click()
  await values.getByRole('textbox', { name: 'Name', exact: true }).fill('Running')
  await values.getByRole('textbox', { name: 'Also called optional' }).fill('Run, Jogging')
  await expect(values.getByText('Published at once: you are an admin.')).toBeVisible()
  await values.getByRole('button', { name: 'Publish', exact: true }).click()
  await expect(page.getByText('Running is published')).toBeVisible()
  // No item names it yet: it is counted, and its search finds it, by another name too.
  await expect(values.getByRole('heading', { name: 'Values 5' })).toBeVisible()
  await expect(values.getByText('1 more value is not named by any context item yet.')).toBeVisible()
  await values.getByRole('textbox', { name: 'Search the values of Product' }).fill('jogging')
  await expect.poll(() => shown(values)).toEqual(['Running'])
  await expect(values.locator('tr[data-value="Running"]')).toContainText('RunJogging')

  // The picker finds it, by another name too, and offers what nobody has added yet.
  await newContext(page)
  await page.getByRole('button', { name: /^Applies to/ }).click()
  const search = page.getByRole('combobox', { name: 'Search Applies to' })
  const list = page.getByRole('listbox', { name: 'Applies to' })
  await search.fill('Jogging')
  await expect(list.getByRole('option', { name: /^Running/ })).toBeVisible()
  await search.fill('Trail shoes')
  await expect(
    list.getByText('Nothing is called “Trail shoes”. Add it as a new value of'),
  ).toBeVisible()
  await list.getByRole('option', { name: 'Add “Trail shoes” to Product' }).click()
  await page.getByRole('button', { name: 'Add to Product' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByTitle('Product: Trail shoes (new value)')).toBeVisible()
  // Left unsaved, the value goes nowhere: it rides only with an item that is sent.
  await go(page, '/inbox')
  await page.getByRole('button', { name: 'Leave and lose it' }).click()

  // Someone who owns no domain suggests values for a dimension of none: they wait for an admin,
  // and the line twice in her list is said before anything is sent.
  await signInAs(page, 'Ines Duarte')
  await go(page, '/definitions/Channel')
  await values.getByRole('button', { name: 'Paste a list' }).click()
  await values
    .getByRole('textbox', { name: 'Values to add, one per line' })
    .fill('Affiliate\nReferral, Word of mouth\n\nAffiliate')
  await expect(values.getByText('Affiliate is in your list twice.')).toBeVisible()
  await values.getByRole('button', { name: 'Skip it' }).click()
  await expect(
    values.getByText('They wait for an admin, since Channel has no domain.'),
  ).toBeVisible()
  await values.getByRole('button', { name: 'Suggest 2 values' }).click()
  await expect(page.getByText('2 values wait for an admin')).toBeVisible()
  // In the table for her, as waiting; Channel still has its four.
  await expect(values.getByRole('heading', { name: 'Values 4' })).toBeVisible()
  await expect(values.locator('tr[data-value="Affiliate"]')).toContainText('Waits for an admin')
  await expect(values.locator('tr[data-value="Referral"]')).toContainText('Waits for an admin')

  await signInAs(page, 'Ravi Kapoor')
  await go(page, '/inbox?card=names:waiting')
  const waiting = page.getByRole('region', { name: /^Values people added/ })
  await expect(waiting.getByRole('listitem')).toHaveCount(2)
  await expect(waiting.getByRole('listitem').nth(1)).toContainText(
    'Value of Channel · also Word of mouth · added by Ines Duarte',
  )
  await waiting.getByRole('button', { name: 'Publish 2 values' }).click()
  await expect(page.getByText('2 values are published')).toBeVisible()
  await go(page, '/definitions/Channel')
  await expect(values.getByRole('heading', { name: 'Values 6' })).toBeVisible()
  await values.getByRole('textbox', { name: 'Search the values of Channel' }).fill('referral')
  await expect(values.locator('tr[data-value="Referral"]')).toContainText('Word of mouth')
  await expect(values.locator('tr[data-value="Referral"]')).not.toContainText('Waits')
})

test('the Values part fits a phone, with its form open, and draws only the rows in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await go(page, '/definitions/Campaign')
  const values = page.getByRole('region', { name: /^Values/ })
  await expect(values.getByRole('heading', { name: 'Values 2,400' })).toBeVisible()
  // A long list draws the rows in view and a few more, not all 2,400.
  await expect(values.locator('tr[data-value]').first()).toBeVisible()
  expect(await values.locator('tr[data-value]').count()).toBeLessThan(100)
  await values.getByRole('button', { name: 'Add value' }).click()
  await values.getByRole('button', { name: 'Your data stores a code for it' }).click()
  await expect(values.getByRole('textbox', { name: 'Code in your data' })).toBeVisible()
  const [scroll, client] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ])
  expect(scroll).toBeLessThanOrEqual(client)
})
