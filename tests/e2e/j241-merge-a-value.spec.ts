import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, go, signInAs, test } from './go.ts'

// J241, one value merged into another (the dimension values scout, slice 4): Ravi, an admin, merges
// Organic into Email on Channel's page. He finds Email by typing, as the service finds it (each
// word starts a word of the name, as in Applies to), reads what the merge does in
// plain words (Organic becomes another name of Email, and its context items apply to Email), and
// merges. Organic is gone, Email is also called Organic, and the items that applied to either now
// apply to Email once each. Ines, who owns no domain, has no menu to merge with.

async function violations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return results.violations.map(
    (v) => `${v.impact}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  )
}

test('an owner merges a value into another, and its items move with it', async ({ page }) => {
  await signInAs(page, 'Ines Duarte')
  await go(page, '/definitions/Channel')
  const values = page.getByRole('region', { name: /^Values/ })
  const table = values.getByRole('table', { name: 'Values of Channel' })
  await expect(table.locator('tr[data-value]')).toHaveCount(4)
  await expect(table.getByRole('button', { name: /^Edit or merge/ })).toHaveCount(0)

  await signInAs(page, 'Ravi Kapoor')
  await go(page, '/definitions/Channel')
  const items = (value: string) => table.locator(`tr[data-value="${value}"] td`).nth(-2).innerText()
  const before = { email: Number(await items('Email')), organic: Number(await items('Organic')) }
  expect(before.organic).toBeGreaterThan(0)

  await table.getByRole('button', { name: 'Edit or merge Organic' }).click()
  await page.getByRole('menuitem', { name: 'Merge into…' }).click()
  const merge = table.getByRole('group', { name: 'Merge Organic into another value of Channel' })
  await expect(merge.getByRole('button', { name: 'Merge', exact: true })).toBeDisabled()
  const find = merge.getByRole('combobox', { name: 'Find the value to merge Organic into' })
  await expect(find).toBeFocused()
  await find.fill('ema')
  await expect(merge.getByRole('option')).toHaveText(['Email'])
  // A value isn't merged into itself.
  await find.fill('organic')
  await expect(merge.getByText('No other value of Channel is called that.')).toBeVisible()
  await find.fill('em')
  await expect(merge.getByRole('option')).toHaveText(['Email'])
  await page.keyboard.press('Enter')
  await expect(merge).toContainText(
    `Organic becomes another name of Email. The ${before.organic} context items that apply to Organic will apply to Email. Organic is then no longer a value of Channel.`,
  )
  await merge.getByRole('button', { name: 'Merge into Email' }).click()
  await expect(page.getByText('Organic is merged into Email')).toBeVisible()

  await expect(values.getByRole('heading', { name: 'Values 3' })).toBeVisible()
  await expect(table.locator('tr[data-value="Organic"]')).toHaveCount(0)
  const email = table.locator('tr[data-value="Email"]')
  await expect(email).toContainText('Organic')
  await expect(table.getByRole('button', { name: 'Edit or merge Email' })).toBeFocused()
  // An item that applied to both counts once.
  const after = Number(await items('Email'))
  expect(after).toBeGreaterThan(before.email)
  expect(after).toBeLessThanOrEqual(before.email + before.organic)

  // Organic is a word of Email now: adding it again is refused at the word.
  await values.getByRole('button', { name: 'Add value' }).click()
  const add = values.getByRole('form', { name: 'Add a value' })
  await add.getByRole('textbox', { name: 'Name', exact: true }).fill('Organic')
  await expect(add).toContainText('“Organic” already names Email. A word can name one value only.')
})

for (const { name, width, height } of [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the edit and merge rows pass axe at ${name}, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme })
      await signInAs(page, 'Ravi Kapoor')
      await page.setViewportSize({ width, height })
      await go(page, '/definitions/Channel')
      const table = page.getByRole('table', { name: 'Values of Channel' })
      const fits = async () => {
        const [scroll, client] = await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.clientWidth,
        ])
        expect(scroll).toBeLessThanOrEqual(client)
      }
      await table.getByRole('button', { name: 'Edit or merge Email' }).click()
      await page.getByRole('menuitem', { name: 'Edit' }).click()
      const form = table.getByRole('form', { name: 'Edit Email' })
      await form.getByRole('textbox', { name: 'Also called optional' }).fill('organic')
      await expect(form.getByText('Channel has Organic already.')).toBeVisible()
      expect(await violations(page)).toEqual([])
      await fits()
      await form.getByRole('button', { name: 'Cancel' }).click()

      await table.getByRole('button', { name: 'Edit or merge Organic' }).click()
      await page.getByRole('menuitem', { name: 'Merge into…' }).click()
      expect(await violations(page)).toEqual([])
      await table.getByRole('combobox', { name: 'Find the value to merge Organic into' }).fill('em')
      // The service finds it first: Enter takes the value found.
      await expect(table.getByRole('option')).toHaveText(['Email'])
      await page.keyboard.press('Enter')
      const merge = table.getByRole('button', { name: 'Merge into Email' })
      await expect(merge).toBeFocused()
      // Enabled now, it has finished fading in before its colours are measured.
      await expect(merge).toHaveCSS('opacity', '1')
      expect(await violations(page)).toEqual([])
      await fits()
    })
  }
}
