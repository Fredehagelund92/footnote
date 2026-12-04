import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, newContext, signInAs, test } from './go.ts'

// J197, a value added where an item is written, inside a dimension (values without figures, way A
// of the dimension values scout): under Channel's values one row is always there, New value in
// Channel, which says Add “Paid” to Channel while the words name none of its values exactly, and
// Enter takes it when nothing matches, Alt+Enter otherwise. It opens a small form with the name,
// which says when another value has the word already, with Choose, and who publishes the value: it
// goes with the item. Jon owns Sales, so his is published with his item; Ines owns no domain, so
// hers goes to the owner with her item.

/** axe on the page as it stands, as the suite checks every place (accessibility.md). */
async function violations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return results.violations.map(
    (v) => `${v.impact}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  )
}

/** Applies to, opened inside Channel by the arrows: down to its row, then Right. */
async function inChannel(page: Page) {
  await page.getByRole('button', { name: /^Applies to/ }).click()
  await page.getByRole('combobox', { name: 'Search Applies to' }).fill('Channel')
  // Down arrow to Channel's row, then Right arrow opens it.
  const box = page.getByRole('combobox', { name: 'Search Applies to' })
  const row = await page.getByRole('option', { name: 'Channel: any value' }).getAttribute('id')
  await expect(async () => {
    if ((await box.getAttribute('aria-activedescendant')) !== row)
      await page.keyboard.press('ArrowDown')
    await expect(box).toHaveAttribute('aria-activedescendant', row!, { timeout: 100 })
  }).toPass()
  await page.keyboard.press('ArrowRight')
  const search = page.getByRole('combobox', { name: 'Search the values of Channel' })
  await expect(search).toBeFocused()
  return { search, list: page.getByRole('listbox', { name: 'Values of Channel' }) }
}

test('a new value of Channel is added from its own list, and a taken word is chosen instead', async ({
  page,
}) => {
  await newContext(page)
  const { search, list } = await inChannel(page)

  // The row is there before anything is typed, under the values.
  await expect(list.getByRole('option', { name: 'Email' })).toBeVisible()
  await expect(list.getByRole('option', { name: 'New value in Channel' })).toBeVisible()

  // Words that start a value offer it, and add some other value under it.
  await search.fill('Paid')
  await expect(list.getByRole('option', { name: 'Paid search' })).toBeVisible()
  await expect(list.getByRole('option', { name: 'Add “Paid” to Channel' })).toBeVisible()
  // Words that name a value exactly add none of theirs: the row is back to New value.
  await search.fill('paid search')
  await expect(list.getByRole('option', { name: 'New value in Channel' })).toBeVisible()

  // Words nothing matches: Enter takes the row, into the form, with the words as the name.
  await search.fill('Paid social')
  await expect(page.getByText('Nothing in Channel is called “Paid social”')).toBeVisible()
  await expect(list.getByRole('option', { name: 'Add “Paid social” to Channel' })).toHaveAttribute(
    'data-active',
    'true',
  )
  await page.keyboard.press('Enter')
  const form = page.getByRole('form', { name: 'New value in Channel' })
  const name = form.getByRole('textbox', { name: 'Name' })
  await expect(name).toHaveValue('Paid social')
  await expect(name).toBeFocused()
  await expect(form.getByText('Published with your item. You own Sales.')).toBeVisible()

  // A word another value has is said at the field, and Choose picks that value instead.
  await name.fill('email')
  await expect(form.getByText('Channel has Email already.')).toBeVisible()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(form.getByRole('button', { name: 'Add to Channel' })).toBeDisabled()
  await form.getByRole('button', { name: 'Choose Email' }).click()
  await expect(search).toBeFocused()
  await expect(page.getByTitle('Channel: Email', { exact: true })).toBeVisible()

  // Alt+Enter opens the form whichever row is active; Enter in it adds the value.
  await page.keyboard.press('Alt+Enter')
  await expect(name).toHaveValue('')
  await name.fill('Affiliate')
  await page.keyboard.press('Enter')
  await expect(search).toBeFocused()
  await expect(page.getByTitle('Channel: Affiliate (new value)')).toBeVisible()
  // The list shows it first, chosen and new; its words add no second one.
  await search.fill('affiliate')
  const added = list.getByRole('option', { name: /^Affiliate/ })
  await expect(added).toHaveAttribute('aria-selected', 'true')
  await expect(added).toContainText('new')
  await expect(list.getByRole('option', { name: 'New value in Channel' })).toBeVisible()
  // The form says so too, and Escape goes back to the list.
  await page.keyboard.press('Alt+Enter')
  await name.fill('Affiliate')
  await expect(form.getByText('This item adds Affiliate already.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(search).toBeFocused()
  await expect(page.getByRole('dialog', { name: 'Applies to' })).toBeVisible()
})

test('someone who owns no domain is told the value goes to the owner with the item', async ({
  page,
}) => {
  await signInAs(page, 'Ines Duarte')
  await newContext(page)
  await inChannel(page)
  await page.keyboard.press('Alt+Enter')
  const form = page.getByRole('form', { name: 'New value in Channel' })
  await expect(
    form.getByText(/^Goes to [A-Z][a-z]+ [A-Z][a-z]+ with your item, and is published with it\.$/),
  ).toBeVisible()
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('option', { name: 'New value in Channel' })).toBeVisible()
})

for (const { name, width, height } of [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the row and the form pass axe at ${name}, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: theme })
      await newContext(page)
      const { search, list } = await inChannel(page)
      await search.fill('Paid')
      await expect(list.getByRole('option', { name: 'Add “Paid” to Channel' })).toBeVisible()
      expect(await violations(page)).toEqual([])
      await list.getByRole('option', { name: 'Add “Paid” to Channel' }).click()
      const form = page.getByRole('form', { name: 'New value in Channel' })
      await form.getByRole('textbox', { name: 'Name' }).fill('Email')
      await expect(form.getByText('Channel has Email already.')).toBeVisible()
      expect(await violations(page)).toEqual([])
      const [scroll, client] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.clientWidth,
      ])
      expect(scroll).toBeLessThanOrEqual(client)
    })
  }
}
