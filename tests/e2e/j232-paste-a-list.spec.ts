import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { expect, go, test } from './go.ts'

// J232, Paste a list, redrawn (the dimension values scout, slice 3): what Jon, an admin, pastes
// shows as the table's rows, marked New, before anything is published; a value Channel has
// already says it is in your list, as the service finds it (a dimension can hold 100,000). The lines that can't go in wait above the table, each with its
// reason in plain words and a way to fix it: leave out the other name another value has, or skip
// the line. A line being fixed stays there, ready, until Done. One bar says what goes in and who
// publishes it. Columns copied from a spreadsheet are read as the code in your data, then the
// name, and the person can say the first column is the name instead.

/** The names of the values the table shows, in its order, with New on the ones the list adds. */
const shown = (values: Locator) =>
  values
    .locator('tr[data-value]')
    .evaluateAll((rows) =>
      rows.map((r) => `${r.dataset.value}${r.textContent?.includes('New') ? ' (new)' : ''}`),
    )

/** axe on the page as it stands, as the suite checks every place (accessibility.md). */
async function violations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return results.violations.map(
    (v) => `${v.impact}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  )
}

test('a pasted list shows as the table it makes, with the lines to fix above it', async ({
  page,
}) => {
  await go(page, '/definitions/Channel')
  const values = page.getByRole('region', { name: /^Values/ })
  await values.getByRole('button', { name: 'Paste a list' }).click()
  await values
    .getByRole('textbox', { name: 'Values to add, one per line' })
    .fill('Affiliate, Partners\nNewsletter, Email\nReferral\nReferral\nOrganic\nDisplay, Banners')

  // The lines that can't go in, each with its reason.
  const fixes = values.getByRole('group', { name: '2 lines need a change before they go in' })
  await expect(fixes.getByRole('textbox')).toHaveCount(2)
  await expect(fixes).toContainText('Channel has Email already.')
  await expect(fixes).toContainText('Referral is in your list twice.')
  await expect
    .poll(() => shown(values))
    .toEqual(['Affiliate (new)', 'Display (new)', 'Organic', 'Referral (new)'])
  await expect(values.locator('tr[data-value="Organic"]')).toContainText('in your list')
  const bar = values.getByRole('group', { name: 'What goes in' })
  await expect(bar).toContainText('3 new values')
  await expect(bar).toContainText('1 is already there')
  await expect(bar).toContainText('2 to change')
  await expect(bar).toContainText('Published at once: you are an admin.')

  // Leaving out the other name lets Newsletter go in; it waits with the fixes until Done.
  await fixes.getByRole('button', { name: 'Leave out “Email”' }).click()
  const ready = values.getByRole('group', { name: /line needs a change/ })
  await expect(ready).toContainText('Ready to go in.')
  await expect(values.locator('tr[data-value="Newsletter"]')).toHaveCount(0)
  await ready.getByRole('button', { name: 'Done' }).click()
  await expect(values.locator('tr[data-value="Newsletter"]')).toContainText('New')
  // The line twice in the list is skipped.
  await values.getByRole('button', { name: 'Skip it' }).click()
  await expect(values.getByRole('group', { name: /a change before/ })).toHaveCount(0)
  await expect(values.getByRole('textbox', { name: 'Values to add, one per line' })).toHaveValue(
    'Affiliate, Partners\nNewsletter\nReferral\nOrganic\nDisplay, Banners',
  )
  await expect(bar).toContainText('4 new values')
  await bar.getByRole('button', { name: 'Publish 4 values' }).click()
  await expect(page.getByText('4 values are published')).toBeVisible()
  await expect(values.getByRole('heading', { name: 'Values 8' })).toBeVisible()
  await expect(values.getByRole('textbox', { name: 'Values to add, one per line' })).toBeHidden()
  await values.getByRole('textbox', { name: 'Search the values of Channel' }).fill('partners')
  await expect(values.locator('tr[data-value="Affiliate"]')).toContainText('Partners')
})

test('columns from a spreadsheet are read as the code in your data, then the name', async ({
  page,
}) => {
  await go(page, '/definitions/Platform')
  const values = page.getByRole('region', { name: /^Values/ })
  await values.getByRole('button', { name: 'Paste a list' }).click()
  const box = values.getByRole('textbox', { name: 'Values to add, one per line' })
  await box.fill('web\tWeb\nmac\tmacOS\tMac\nios\tiPadOS\tiPad')
  await expect(
    values.getByText('Two columns: the first is read as the code in your data.'),
  ).toBeVisible()
  await expect(values.getByRole('columnheader', { name: 'Code in your data' })).toBeVisible()
  await expect(values.locator('tr[data-value="macOS"]')).toContainText('Mac')
  await expect(values.locator('tr[data-value="macOS"]')).toContainText('mac')
  await expect(values.locator('tr[data-value="Web"]')).toContainText('in your list')
  // iOS's key is read as its code already, so a second value can't take it.
  const fixes = values.getByRole('group', { name: /a change before/ })
  await expect(fixes).toContainText(
    'iOS has the code ios in your data already. A code finds one value.',
  )
  await fixes.getByRole('button', { name: 'Leave out “ios”' }).click()
  await expect(box).toHaveValue('web\tWeb\nmac\tmacOS\tMac\n\tiPadOS\tiPad')
  await values.getByRole('button', { name: 'Done' }).click()
  await expect(values.locator('tr[data-value="iPadOS"]')).toContainText('New')

  // Read the other way, the first column is the name.
  await values.getByRole('button', { name: 'Read it as the name' }).click()
  await expect(values.getByText('Two columns: the first is read as the name.')).toBeVisible()
  await expect(values.locator('tr[data-value="mac"]')).toContainText('New')
  await values.getByRole('button', { name: 'Read it as the code' }).click()

  await values.getByRole('button', { name: 'Publish 2 values' }).click()
  await expect(page.getByText('2 values are published')).toBeVisible()
  await values.getByRole('textbox', { name: 'Search the values of Platform' }).fill('mac')
  const mac = values.locator('tr[data-value="macOS"]')
  await expect(mac).toContainText('Mac')
  await expect(mac.getByRole('cell').nth(2)).toHaveText('mac')
})

for (const { name, width, height } of [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the pasted list with lines to fix passes axe at ${name}, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: theme })
      await go(page, `/definitions/Channel?theme=${theme}`)
      const values = page.getByRole('region', { name: /^Values/ })
      await values.getByRole('button', { name: 'Paste a list' }).click()
      await values
        .getByRole('textbox', { name: 'Values to add, one per line' })
        .fill('Affiliate, Partners\nNewsletter, Email\nReferral\nReferral\nOrganic')
      await expect(values.getByRole('group', { name: 'What goes in' })).toBeVisible()
      expect(await violations(page)).toEqual([])
      const [scroll, client] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.clientWidth,
      ])
      expect(scroll).toBeLessThanOrEqual(client)
    })
  }
}

test('a line being fixed stays with the fixes when its name is cleared, and takes a new name', async ({
  page,
}) => {
  await go(page, '/definitions/Channel')
  const values = page.getByRole('region', { name: /^Values/ })
  await values.getByRole('button', { name: 'Paste a list' }).click()
  await values
    .getByRole('textbox', { name: 'Values to add, one per line' })
    .fill('Referral\nReferral')

  const fixes = values.getByRole('group', { name: '1 line needs a change before it goes in' })
  const name = fixes.getByRole('textbox', { name: 'Name on line 2' })
  await name.fill('')
  await expect(name).toBeVisible()
  await expect(name).toHaveValue('')
  await expect(fixes).toContainText('Write its name, or skip it.')

  await name.fill('Partner')
  // With nothing left to change, the group is named for what it holds, and the input stays put.
  const changed = values.getByRole('group', { name: 'Lines you changed' })
  await expect(changed.getByRole('textbox', { name: 'Name on line 2' })).toHaveValue('Partner')
  await expect(changed).toContainText('Ready to go in.')
})
