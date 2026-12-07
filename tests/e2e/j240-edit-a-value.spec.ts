import { expect, go, signInAs, test } from './go.ts'

// J240, a value changed where it is (the dimension values scout, slice 4): Ravi, an admin, edits
// Email on Channel's page from its row's menu. A word another value has is said at the word, and
// the change is published at once, keeping the value's key. Then Ines, who owns no domain, suggests
// a value with a typo; Ravi fixes it on the Names card with Edit, where it still waits, and
// publishes it as it reads now.

test('an owner edits a live value in place, and a waiting one on the Names card', async ({
  page,
}) => {
  await signInAs(page, 'Ravi Kapoor')
  await go(page, '/definitions/Channel')
  const values = page.getByRole('region', { name: /^Values/ })
  const table = values.getByRole('table', { name: 'Values of Channel' })
  await table.getByRole('button', { name: 'Edit or merge Email' }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  const form = table.getByRole('form', { name: 'Edit Email' })
  const name = form.getByRole('textbox', { name: 'Name', exact: true })
  await expect(name).toHaveValue('Email')
  await expect(name).toBeFocused()
  await expect(form.getByText('Published at once: you are an admin.')).toBeVisible()
  // Nothing changed yet: there is nothing to publish.
  await expect(form.getByRole('button', { name: 'Publish changes' })).toBeDisabled()

  // Another value's name is said at the word.
  const also = form.getByRole('textbox', { name: 'Also called optional' })
  await also.fill('organic')
  await expect(also).toHaveAttribute('aria-invalid', 'true')
  await expect(also).toHaveAccessibleDescription('Channel has Organic already. Remove it here.')
  await expect(form.getByRole('button', { name: 'Publish changes' })).toBeDisabled()
  await also.fill('Newsletter')
  await form.getByRole('button', { name: 'Your data stores a code for it' }).click()
  await form.getByRole('textbox', { name: 'Code in your data' }).fill('mail')
  await form.getByRole('button', { name: 'Publish changes' }).click()
  await expect(page.getByText('Changes to Email are published')).toBeVisible()
  await expect(form).toHaveCount(0)
  const email = table.locator('tr[data-value="Email"]')
  await expect(email).toContainText('Newsletter')
  await expect(email).toContainText('mail')
  await expect(table.getByRole('columnheader', { name: 'Code in your data' })).toBeVisible()
  // Focus goes back to the row's menu.
  await expect(table.getByRole('button', { name: 'Edit or merge Email' })).toBeFocused()

  // Escape leaves an edit as it was.
  await table.getByRole('button', { name: 'Edit or merge Organic' }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  await table.getByRole('textbox', { name: 'Name', exact: true }).fill('Organic search')
  await page.keyboard.press('Escape')
  await expect(table.getByRole('form')).toHaveCount(0)
  await expect(table.locator('tr[data-value="Organic"]')).toHaveCount(1)

  // A value that waits is fixed on the Names card before it is published.
  await signInAs(page, 'Ines Duarte')
  await go(page, '/definitions/Channel')
  await values.getByRole('button', { name: 'Add value' }).click()
  const add = values.getByRole('form', { name: 'Add a value' })
  await add.getByRole('textbox', { name: 'Name', exact: true }).fill('Afilliate')
  await add.getByRole('button', { name: 'Suggest' }).click()
  await expect(page.getByText('Afilliate waits for an admin')).toBeVisible()
  // Its writer can't change it while it waits: the table has no menu for her.
  await expect(table.getByRole('button', { name: /^Edit/ })).toHaveCount(0)

  await signInAs(page, 'Ravi Kapoor')
  await go(page, '/inbox?card=names:waiting')
  const waiting = page.getByRole('region', { name: /^Values people added/ })
  const row = waiting.getByRole('listitem').filter({ hasText: 'Afilliate' })
  await row.getByRole('button', { name: 'Edit' }).click()
  const fix = waiting.getByRole('form', { name: 'Edit Afilliate' })
  await fix.getByRole('textbox', { name: 'Name', exact: true }).fill('Affiliate')
  await fix.getByRole('textbox', { name: 'Also called optional' }).fill('Partners')
  await fix.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Affiliate is saved. Publish it once it is right.')).toBeVisible()
  const fixed = waiting.getByRole('listitem').filter({ hasText: 'Affiliate' })
  await expect(fixed).toContainText('Value of Channel · also Partners · added by Ines Duarte')
  await fixed.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByText('Affiliate is published')).toBeVisible()
  await go(page, '/definitions/Channel')
  await expect(values.getByRole('heading', { name: 'Values 5' })).toBeVisible()
  // No item names it yet: its search finds it.
  await values.getByRole('textbox', { name: 'Search the values of Channel' }).fill('affiliate')
  await expect(table.locator('tr[data-value="Affiliate"]')).toContainText('Partners')
  await expect(table.locator('tr[data-value="Affiliate"]')).not.toContainText('Waits')
})
