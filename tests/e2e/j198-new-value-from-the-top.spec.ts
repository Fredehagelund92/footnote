import { expect, newContext, test } from './go.ts'

// J198, a value added where an item is written, from the top of Applies to (values without
// figures, way A of the dimension values scout): words that name nothing exactly end the list on
// Add “Paid” as a new value…, which asks which dimension, each shown with a few of its values;
// words that find nothing at all ask that at once. The form adds the value to the dimension chosen.

test('words that name no value exactly are added as a new value of the dimension chosen', async ({
  page,
}) => {
  await newContext(page)
  await page.getByRole('button', { name: /^Applies to/ }).click()
  const search = page.getByRole('combobox', { name: 'Search Applies to' })
  const list = page.getByRole('listbox', { name: 'Applies to' })

  // What the words find comes first; the new value is the last row.
  await search.fill('Paid')
  await expect(list.getByRole('option', { name: 'Paid search' })).toBeVisible()
  const more = list.getByRole('option', { name: 'Add “Paid” as a new value…' })
  await expect(more).toBeVisible()
  await expect(list.getByRole('option').last()).toHaveText(/^Add “Paid” as a new value…/)
  // Words that name a value exactly offer no new one.
  await search.fill('Paid search')
  await expect(list.getByRole('option', { name: 'Paid search' })).toBeVisible()
  await expect(list.getByRole('option', { name: /as a new value/ })).toHaveCount(0)

  // Which dimension: each with a few of its values. Escape goes back to what the words found.
  await search.fill('Paid')
  await more.click()
  await expect(list.getByRole('button', { name: 'Add “Paid” to which dimension?' })).toBeVisible()
  const channel = list.getByRole('option', { name: 'Add “Paid” to Channel' })
  await expect(channel).toContainText(/Email, Marketplace|Marketplace, Email/)
  await expect(list.getByRole('option', { name: 'Add “Paid” to Platform' })).toContainText(
    'Android, iOS, Web',
  )
  await page.keyboard.press('Escape')
  await expect(list.getByRole('option', { name: 'Paid search' })).toBeVisible()
  await expect(search).toBeFocused()

  // Alt+Enter asks too; the dimension chosen opens the form with the words as the name.
  await page.keyboard.press('Alt+Enter')
  await channel.click()
  const form = page.getByRole('form', { name: 'New value in Channel' })
  const name = form.getByRole('textbox', { name: 'Name' })
  await expect(name).toHaveValue('Paid')
  await name.fill('Paid social')
  await form.getByRole('button', { name: 'Add to Channel' }).click()
  await expect(page.getByTitle('Channel: Paid social (new value)')).toBeVisible()
  await expect(search).toHaveValue('')

  // Words that find nothing at all ask which dimension at once.
  await search.fill('Trail shoes')
  await expect(
    list.getByText('Nothing is called “Trail shoes”. Add it as a new value of'),
  ).toBeVisible()
  await expect(list.getByRole('option', { name: 'Add “Trail shoes” to Product' })).toContainText(
    'Camping',
  )
  // A value the item adds already is not offered to its dimension again.
  await search.fill('paid social')
  await expect(list.getByRole('option', { name: 'Add “paid social” to Product' })).toBeVisible()
  await expect(list.getByRole('option', { name: 'Add “paid social” to Channel' })).toHaveCount(0)
})
