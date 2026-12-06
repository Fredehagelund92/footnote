import { expect, go, signInAs, test } from './go.ts'

// J231, a dimension's values as a table, with the values that wait (the dimension values scout,
// slice 3): Ines, who owns no domain, adds a value to Channel from the row at the top of its table.
// A word another value has is said at the word, before anything is sent, and Enter adds the value
// and opens the next. Hers wait for an admin, since Channel has no domain, and she sees them first
// in the table, as waiting, with whom they wait for. Ravi, an admin, sees who suggested each, and
// publishes one there and leaves the other out, with no trip to the Inbox; the published one is
// counted, and found by the search (the big values scout, way A).

test('a value that waits is in the table, for whoever added it and whoever publishes it', async ({
  page,
}) => {
  await signInAs(page, 'Ines Duarte')
  await go(page, '/definitions/Channel')
  const values = page.getByRole('region', { name: /^Values/ })
  const table = values.getByRole('table', { name: 'Values of Channel' })
  await expect(table.getByRole('columnheader')).toHaveText(['Name', 'Also called', 'Items'])
  await values.getByRole('button', { name: 'Add value' }).click()
  const form = values.getByRole('form', { name: 'Add a value' })
  await expect(form.getByText('It waits for an admin, since Channel has no domain.')).toBeVisible()

  // A word another value has is said at the word, and the value can't be sent.
  const name = form.getByRole('textbox', { name: 'Name', exact: true })
  await name.fill('Newsletter')
  const also = form.getByRole('textbox', { name: 'Also called optional' })
  await also.fill('Mail,')
  await also.fill('email')
  await expect(also).toHaveAttribute('aria-invalid', 'true')
  await expect(also).toHaveAccessibleDescription('Channel has Email already. Remove it here.')
  await expect(form.getByRole('button', { name: 'Suggest' })).toBeDisabled()
  await also.fill('')

  // A code another value has is said at the code: Paid search's key is read as one.
  await form.getByRole('button', { name: 'Your data stores a code for it' }).click()
  const code = form.getByRole('textbox', { name: 'Code in your data' })
  await code.fill('paid_search')
  await expect(code).toHaveAttribute('aria-invalid', 'true')
  await expect(form).toContainText(
    'Paid search has the code paid_search in your data already. A code finds one value.',
  )
  await code.fill('news')
  // Enter adds it, and the form is ready for the next one.
  await name.press('Enter')
  await expect(page.getByText('Newsletter waits for an admin')).toBeVisible()
  await expect(name).toHaveValue('')
  await expect(name).toBeFocused()
  await name.fill('Affiliate')
  await name.press('Enter')
  await expect(page.getByText('Affiliate waits for an admin')).toBeVisible()
  await form.getByRole('button', { name: 'Done' }).click()

  // Hers are first in the table, waiting, in name order, then the ones context names; Channel
  // still has its four.
  await expect(values.getByRole('heading', { name: 'Values 4' })).toBeVisible()
  await expect(table.getByRole('rowheader', { name: 'Waiting for an owner 2' })).toBeVisible()
  const order = () =>
    table.locator('tr[data-value]').evaluateAll((rows) => rows.map((r) => r.dataset.value))
  await expect.poll(async () => (await order()).slice(0, 2)).toEqual(['Affiliate', 'Newsletter'])
  await expect(table.getByRole('rowheader', { name: /^Named by context/ })).toBeVisible()
  const newsletter = table.locator('tr[data-value="Newsletter"]')
  await expect(newsletter).toContainText('Waits for an admin')
  await expect(newsletter).toContainText('Mail')
  await expect(newsletter).toContainText('news')
  await expect(table.getByRole('button', { name: /^Publish/ })).toHaveCount(0)

  // An admin sees who suggested each, and decides them where they are.
  await signInAs(page, 'Ravi Kapoor')
  await go(page, '/definitions/Channel')
  await expect(newsletter).toContainText('Ines Duarte suggested it')
  await table.getByRole('button', { name: 'Leave out Affiliate' }).click()
  await expect(page.getByText('Affiliate is left out')).toBeVisible()
  await expect(table.locator('tr[data-value="Affiliate"]')).toHaveCount(0)
  await table.getByRole('button', { name: 'Publish Newsletter' }).click()
  await expect(page.getByText('Newsletter is published')).toBeVisible()
  await expect(values.getByRole('heading', { name: 'Values 5' })).toBeVisible()
  await expect(table.getByRole('button', { name: /^(Publish|Leave out) / })).toHaveCount(0)
  // No item names it yet: the search finds it, by its code too.
  await values.getByRole('textbox', { name: 'Search the values of Channel' }).fill('news')
  await expect(newsletter).toBeVisible()
  await expect(newsletter).not.toContainText('suggested it')
  await expect(table.getByRole('columnheader', { name: 'Code in your data' })).toBeVisible()
})
