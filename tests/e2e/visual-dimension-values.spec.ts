import { existsSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

// Screenshot baselines of adding a dimension's value (the dimension values scout, slices 1 and 2),
// at 1440 and 390 wide, light and dark: Applies to inside Channel with the row that adds “Paid”,
// the form it opens with a word Email has already, the same form with other names, one of them a
// word Email has, and the value form on Channel's page with an other name and the code in your
// data open, and with the code left empty, which says the snake_case one is read already. Each platform keeps its own baselines (Playwright's default
// path ends in the platform's name); where a platform has none yet the check says so and skips,
// and `npx playwright test tests/e2e/visual-dimension-values.spec.ts --update-snapshots` writes
// them, for review by eye in a pull request.

const widths = [
  { name: '1440', viewport: { width: 1440, height: 900 } },
  { name: '390', viewport: { width: 390, height: 844 } },
] as const

/** Applies to on a new item, opened inside Channel, with “Paid” typed. */
async function paidInChannel(page: Page, theme: string, wide: boolean) {
  await page.goto(`/context/new?theme=${theme}`)
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeVisible()
  if (wide)
    await page
      .getByRole('region', { name: 'Writing help' })
      .getByRole('button', { name: 'Close the panel' })
      .click()
  await page.getByRole('button', { name: /^Applies to/ }).click()
  const box = page.getByRole('combobox', { name: 'Search Applies to' })
  await box.fill('Channel')
  const row = await page.getByRole('option', { name: 'Channel: any value' }).getAttribute('id')
  await expect(async () => {
    if ((await box.getAttribute('aria-activedescendant')) !== row)
      await page.keyboard.press('ArrowDown')
    await expect(box).toHaveAttribute('aria-activedescendant', row!, { timeout: 100 })
  }).toPass()
  await page.keyboard.press('ArrowRight')
  await page.getByRole('combobox', { name: 'Search the values of Channel' }).fill('Paid')
  await expect(page.getByRole('option', { name: 'Add “Paid” to Channel' })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Paid search' })).toBeVisible()
  return page.getByRole('dialog', { name: 'Applies to' })
}

const shots: Record<string, (page: Page, theme: string, wide: boolean) => Promise<unknown>> = {
  'picker-row': (page, theme, wide) => paidInChannel(page, theme, wide),
  'picker-form': async (page, theme, wide) => {
    const picker = await paidInChannel(page, theme, wide)
    await page.getByRole('option', { name: 'Add “Paid” to Channel' }).click()
    await picker.getByRole('textbox', { name: 'Name' }).fill('Email')
    await expect(picker.getByText('Channel has Email already.')).toBeVisible()
    return picker
  },
  'picker-also-called': async (page, theme, wide) => {
    const picker = await paidInChannel(page, theme, wide)
    await page.getByRole('option', { name: 'Add “Paid” to Channel' }).click()
    await picker.getByRole('textbox', { name: 'Name' }).fill('Paid social')
    const also = picker.getByRole('textbox', { name: 'Also called optional' })
    await also.fill('Social ads,')
    await also.fill('email')
    await expect(picker.getByText('Channel has Email already.')).toBeVisible()
    return picker
  },
  'value-form-key-code': async (page, theme) => {
    await page.goto(`/definitions/Channel?theme=${theme}`)
    const values = page.getByRole('region', { name: /^Values/ })
    await values.getByRole('button', { name: 'Add a value' }).click()
    await values.getByRole('textbox', { name: 'Name', exact: true }).fill('Paid social')
    await values.getByRole('button', { name: 'Your data stores a code for it' }).click()
    await expect(values.getByText(/finds Paid social already/)).toBeVisible()
    return values.locator('form')
  },
  'value-form': async (page, theme) => {
    await page.goto(`/definitions/Channel?theme=${theme}`)
    const values = page.getByRole('region', { name: /^Values/ })
    await values.getByRole('button', { name: 'Add a value' }).click()
    await values.getByRole('textbox', { name: 'Name', exact: true }).fill('Paid social')
    await values.getByRole('textbox', { name: 'Other names' }).fill('Social ads,')
    await values.getByRole('button', { name: 'Your data stores a code for it' }).click()
    await values.getByRole('textbox', { name: 'Code in your data' }).fill('paid_social')
    await expect(values.getByText(/^An agent that filters Channel by/)).toBeVisible()
    return values.locator('form')
  },
}

for (const { name: width, viewport } of widths)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${width}, ${theme}`, () => {
      test.use({ viewport, colorScheme: theme })
      for (const [id, open] of Object.entries(shots))
        test(id, async ({ page }, info) => {
          const shot = `${id}-${width}-${theme}.png`
          const update = info.config.updateSnapshots
          test.skip(
            !existsSync(info.snapshotPath(shot)) && update !== 'all' && update !== 'changed',
            `No baseline of ${shot} for ${process.platform} yet: write one with --update-snapshots`,
          )
          const part = (await open(page, theme, width === '1440')) as ReturnType<Page['locator']>
          await page.evaluate(() => document.fonts.ready)
          await expect(part).toHaveScreenshot(shot, {
            animations: 'disabled',
            caret: 'hide',
            maxDiffPixelRatio: 0.01,
          })
        })
    })
