import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, go, test } from './go.ts'

// J199, a value's other names and its code in your data, on a dimension's page (values without
// figures, the dimension values scout): other names are chips, as the dimension's own are, made
// with a comma or Enter. The code your data stores for the value waits under a fold, Your data
// stores a code for it, since most values need none; open, a line in the value's own words says
// what it does: an agent's filter finds the value by it, words in a question never do. A name of
// more than one word is read as its snake_case code with none written (slice 2), and it says so.

/** axe on the page as it stands, as the suite checks every place (accessibility.md). */
async function violations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return results.violations.map(
    (v) => `${v.impact}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  )
}

test('other names are chips, and the code in your data is folded with a line on what it does', async ({
  page,
}) => {
  await go(page, '/definitions/Market')
  const values = page.getByRole('region', { name: /^Values/ })
  await values.getByRole('button', { name: 'Add value' }).click()
  await values.getByRole('textbox', { name: 'Name', exact: true }).fill('Iceland')

  // A comma or Enter makes a chip; Backspace in the empty box takes the last one back to edit.
  const names = values.getByRole('textbox', { name: 'Also called optional' })
  await names.pressSequentially('Island, IS')
  await expect(values.getByRole('button', { name: 'Remove the other name Island' })).toBeVisible()
  await expect(names).toHaveValue('IS')
  await names.press('Enter')
  await expect(
    values.getByRole('button', { name: 'Remove the other name IS', exact: true }),
  ).toBeVisible()
  await expect(names).toHaveValue('')
  await names.press('Backspace')
  await expect(names).toHaveValue('IS')
  await expect(
    values.getByRole('button', { name: 'Remove the other name IS', exact: true }),
  ).toHaveCount(0)
  await names.fill('')
  await names.pressSequentially('Islandia')
  await names.press('Enter')

  // The code is folded; open, it says what it is for, in this value's words.
  const fold = values.getByRole('button', { name: 'Your data stores a code for it' })
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await expect(values.getByRole('textbox', { name: 'Code in your data' })).toBeHidden()
  await fold.click()
  const code = values.getByRole('textbox', { name: 'Code in your data' })
  await expect(code).toHaveAccessibleDescription(
    'Fill it in only when your data stores something other than the name, such as NO for Norway. Leave it empty when your data says “Iceland”.',
  )
  await code.fill('IS')
  await expect(code).toHaveAccessibleDescription(
    'An agent that filters Market by IS finds Iceland. Words in a question never use it, so “IS” in a sentence stays a plain word.',
  )
  // Folded again, it still says the code it holds.
  await fold.click()
  await expect(
    values.getByRole('button', { name: 'Your data stores a code for it: IS', exact: true }),
  ).toHaveAttribute('aria-expanded', 'false')

  await values.getByRole('button', { name: 'Publish', exact: true }).click()
  await expect(page.getByText('Iceland is published')).toBeVisible()
  // Its row shows its other names, and its code in a column of its own; no item names it yet, so
  // its search finds it, by its code too.
  await values.getByRole('textbox', { name: 'Search the values of Market' }).fill('is')
  const row = values.locator('tr[data-value="Iceland"]')
  await expect(row).toContainText('IslandIslandia')
  await expect(row.getByRole('cell').nth(2)).toHaveText('IS')
  await expect(values.getByRole('columnheader', { name: 'Code in your data' })).toBeVisible()
})

test('a name made of more than one word is read as its code already, in snake_case', async ({
  page,
}) => {
  await go(page, '/definitions/Channel')
  const values = page.getByRole('region', { name: /^Values/ })
  await values.getByRole('button', { name: 'Add value' }).click()
  const name = values.getByRole('textbox', { name: 'Name', exact: true })
  await name.fill('Paid social')
  await values.getByRole('button', { name: 'Your data stores a code for it' }).click()
  const code = values.getByRole('textbox', { name: 'Code in your data' })
  await expect(code).toHaveAccessibleDescription(
    'An agent that filters Channel by paid_social finds Paid social already, with no code written. Fill this in only when your data stores something else, such as NO for Norway.',
  )
  // A code written beside it is read too.
  await code.fill('PS')
  await expect(code).toHaveAccessibleDescription(
    'An agent that filters Channel by PS or paid_social finds Paid social. Words in a question never use it, so “PS” in a sentence stays a plain word.',
  )
  // A one-word name is its own code, whatever its case: nothing to say about it.
  await code.fill('')
  await name.fill('Referral')
  await expect(code).toHaveAccessibleDescription(
    'Fill it in only when your data stores something other than the name, such as NO for Norway. Leave it empty when your data says “Referral”.',
  )
})

for (const { name, width, height } of [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the value form, its code open, passes axe at ${name}, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: theme })
      await go(page, `/definitions/Channel?theme=${theme}`)
      const values = page.getByRole('region', { name: /^Values/ })
      await values.getByRole('button', { name: 'Add value' }).click()
      await values.getByRole('textbox', { name: 'Name', exact: true }).fill('Paid social')
      await values.getByRole('textbox', { name: 'Also called optional' }).fill('Social ads,')
      await values.getByRole('button', { name: 'Your data stores a code for it' }).click()
      await values.getByRole('textbox', { name: 'Code in your data' }).fill('paid_social')
      await expect(values.getByText(/^An agent that filters Channel by/)).toBeVisible()
      expect(await violations(page)).toEqual([])
      const [scroll, client] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.clientWidth,
      ])
      expect(scroll).toBeLessThanOrEqual(client)
    })
  }
}
