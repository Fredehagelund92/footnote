import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, go, onMockOnly, test } from './go.ts'

async function axe(page: Page) {
  // A fold opening and a theme changing are still moving: axe reads the colours and boxes at rest.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return results.violations.map(
    (violation) =>
      `${violation.impact}: ${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join(', ')})`,
  )
}

// J82, History compares two versions as review compares a change (K5): a version opened from an
// item's history shows the same Fields table and text, the earlier version as before, each column
// named for its version, and Compared with picks any other version agents got. The first version
// opens compared with the next one.

test('a version opens compared with the one before it, and with any other', async ({ page }) => {
  await go(page, '/context/itm_norway_stop')
  // A long history is a closed row; a short one is the rail already.
  const fold = page.getByRole('button', { name: /^\d+ changes?/ })
  const rows = page.getByRole('region', { name: /\w+ \d{4}$/ }).getByRole('button')
  await expect(fold.or(rows.first())).toBeVisible()
  if (await fold.count()) await fold.click()
  await rows.first().click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('region', { name: 'Fields' })).toBeVisible()
  await expect(sheet.getByRole('region', { name: 'Text' })).toBeVisible()

  await onMockOnly('the demo history of the Norway item', async () => {
    await page.keyboard.press('Escape')
    // Version 5 published Ella's suggestion, which ended the first sentence with a full stop.
    await rows.nth(2).click()
    await expect(sheet.getByRole('heading', { name: /^Version 5/ })).toBeVisible()
    const picker = sheet.getByRole('combobox', { name: 'Compared with' })
    await expect(picker).toHaveText(/^Version 4,/)
    const text = sheet.getByRole('region', { name: 'Text' })
    await expect(text.getByText('Version 4', { exact: true }).first()).toBeAttached()
    await expect(text.locator('ins:not([aria-hidden])')).toHaveText(['[added: .]'])
    await expect(text.locator('del:not([aria-hidden])')).toHaveCount(0)
    await expect(text).toContainText('1 passage changed')

    // Any other version: the earlier one stays on the left, whichever was opened.
    await picker.click()
    await page.getByRole('option', { name: /^Version 7,/ }).click()
    await expect(picker).toHaveText(/^Version 7,/)
    const fields = sheet.getByRole('region', { name: 'Fields' })
    await fields.getByRole('switch', { name: 'Only what changed' }).click()
    await expect(fields.locator('thead th')).toHaveText(['Field', 'Version 5', 'Version 7'])

    // The first version opens compared with the next one.
    await page.keyboard.press('Escape')
    await rows.last().click()
    await expect(sheet.getByRole('combobox', { name: 'Compared with' })).toHaveText(/^Version 2,/)
  })
})

test('a long history is a closed row, a short one is the rail, and the row of what agents get says so', async ({
  page,
}) => {
  await onMockOnly('the demo histories of two items', async () => {
    // 60 changes: the faces, the count and the last change in a closed row; nothing else yet.
    await go(page, '/context/itm_gift_card_only')
    const fold = page.getByRole('button', { name: /^60 changes/ })
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await expect(fold).toHaveAccessibleName('60 changes Last checked by Sofia Brandt, 2 Oct')
    const rows = page.getByRole('region', { name: /\w+ \d{4}$/ }).getByRole('button')
    await expect(rows).toHaveCount(0)

    // Opened: the newest five, two months named, Show earlier for the rest, and one row marked.
    await fold.click()
    await expect(rows).toHaveCount(5)
    await expect(page.getByRole('heading', { level: 3, name: /^\w+ \d{4}$/ })).toHaveCount(2)
    await expect(page.getByText('What agents get now')).toHaveCount(1)
    await expect(rows.first()).toContainText('What agents get now')
    // The sentence of what changed is on the row, not only in a tooltip, and so is the day in full.
    await expect(rows.first()).toContainText('Checked against the source: still true.')
    await expect(rows.first()).toContainText('Friday, 2 October 2026')
    await page.getByRole('button', { name: /^Show 10 earlier/ }).click()
    await expect(rows).toHaveCount(15)
    expect(await axe(page)).toEqual([])

    // Four changes: no closed row, and no month named while every row is in one.
    await go(page, '/context/itm_0tmqp7o1')
    await expect(page.getByRole('button', { name: /^\d+ changes?/ })).toHaveCount(0)
    await expect(rows).toHaveCount(4)
    await expect(page.getByRole('heading', { level: 3, name: /^\w+ \d{4}$/ })).toHaveCount(0)
    await expect(rows.first()).toContainText('Sofia checked it: still true')
    await expect(rows.first()).toContainText('What agents get now')
    expect(await axe(page)).toEqual([])
    await go(page, '/context/itm_0tmqp7o1?theme=dark')
    await expect(rows).toHaveCount(4)
    expect(await axe(page)).toEqual([])
  })
})
