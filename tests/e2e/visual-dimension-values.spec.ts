import { existsSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { go, signInAs } from './go.ts'

// Screenshot baselines of adding a dimension's value (the dimension values scout, slices 1 and 2),
// at 1440 and 390 wide, light and dark: Applies to inside Channel with the row that adds “Paid”,
// the form it opens with a word Email has already, the same form with other names, one of them a
// word Email has, and the value form on Channel's page with an other name and the code in your
// data open, and with the code left empty, which says the snake_case one is read already; and
// (slice 3) Market's values table, the add row with a word Email has, a pasted list with lines to
// fix and its new rows, and columns pasted from a spreadsheet; and (slice 4) as an admin, Email
// edited in its row, with another value's name said at the word, and Organic about to be merged
// into Email; and (the big values scout, way A) Campaign's 2,400 values search first, in the
// side panel at 1440 (480 wide) and on its page at 390: what context names and the line for the
// rest, a search with its matches in bold, and a search that finds nothing. Each platform keeps
// its own baselines (Playwright's default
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

/** Campaign's values: in the side panel beside Definitions on a desktop, on its page on a phone. */
async function campaign(page: Page, theme: string, wide: boolean) {
  await page.goto(
    wide
      ? `/definitions?show=dimensions&dock=def.Campaign&theme=${theme}`
      : `/definitions/Campaign?theme=${theme}`,
  )
  const values = page.getByRole('region', { name: /^Values/ })
  await expect(values.getByText(/more values are not named/)).toBeVisible()
  return values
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
    await values.getByRole('button', { name: 'Add value' }).click()
    await values.getByRole('textbox', { name: 'Name', exact: true }).fill('Paid social')
    await values.getByRole('button', { name: 'Your data stores a code for it' }).click()
    await expect(values.getByText(/finds Paid social already/)).toBeVisible()
    return values.locator('form')
  },
  'values-table': async (page, theme) => {
    await page.goto(`/definitions/Market?theme=${theme}`)
    const table = page.getByRole('table', { name: 'Values of Market' })
    await expect(table.getByText(/^5 more values are not named/)).toBeVisible()
    return table
  },
  'big-values': (page, theme, wide) => campaign(page, theme, wide),
  'big-values-search': async (page, theme, wide) => {
    const values = await campaign(page, theme, wide)
    await values
      .getByRole('textbox', { name: 'Search the values of Campaign' })
      .fill('norway black 2025')
    await expect(values.locator('tr[data-value]')).toHaveCount(5)
    return values
  },
  'big-values-nothing': async (page, theme, wide) => {
    const values = await campaign(page, theme, wide)
    await values.getByRole('textbox', { name: 'Search the values of Campaign' }).fill('norwy black')
    await expect(values.getByText(/^Did you mean/)).toBeVisible()
    return values
  },
  'add-row-clash': async (page, theme) => {
    await page.goto(`/definitions/Channel?theme=${theme}`)
    const values = page.getByRole('region', { name: /^Values/ })
    await values.getByRole('button', { name: 'Add value' }).click()
    const form = values.getByRole('form', { name: 'Add a value' })
    await form.getByRole('textbox', { name: 'Name', exact: true }).fill('Newsletter')
    const also = form.getByRole('textbox', { name: 'Also called optional' })
    await also.fill('Mail,')
    await also.fill('email')
    await expect(form.getByText('Channel has Email already.')).toBeVisible()
    return values.getByRole('table')
  },
  'paste-fixes': async (page, theme) => {
    await page.goto(`/definitions/Channel?theme=${theme}`)
    const values = page.getByRole('region', { name: /^Values/ })
    await values.getByRole('button', { name: 'Paste a list' }).click()
    const box = values.getByRole('textbox', { name: 'Values to add, one per line' })
    await box.fill('Affiliate, Partners\nNewsletter, Email\nReferral\nReferral\nOrganic')
    await box.blur()
    await expect(values.getByRole('group', { name: 'What goes in' })).toContainText('2 new values')
    return values
  },
  'paste-columns': async (page, theme) => {
    await page.goto(`/definitions/Platform?theme=${theme}`)
    const values = page.getByRole('region', { name: /^Values/ })
    await values.getByRole('button', { name: 'Paste a list' }).click()
    const box = values.getByRole('textbox', { name: 'Values to add, one per line' })
    await box.fill('web\tWeb\nmac\tmacOS\tMac\nwin\tWindows')
    await box.blur()
    await expect(
      values.getByText('Two columns: the first is read as the code in your data.'),
    ).toBeVisible()
    return values
  },
  'value-form': async (page, theme) => {
    await page.goto(`/definitions/Channel?theme=${theme}`)
    const values = page.getByRole('region', { name: /^Values/ })
    await values.getByRole('button', { name: 'Add value' }).click()
    await values.getByRole('textbox', { name: 'Name', exact: true }).fill('Paid social')
    await values.getByRole('textbox', { name: 'Also called optional' }).fill('Social ads,')
    await values.getByRole('button', { name: 'Your data stores a code for it' }).click()
    await values.getByRole('textbox', { name: 'Code in your data' }).fill('paid_social')
    await expect(values.getByText(/^An agent that filters Channel by/)).toBeVisible()
    return values.locator('form')
  },
}

/** Channel's values as Ravi, an admin, sees them: signed in on a desktop, then at `width`. */
async function channelAsAdmin(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(widths[0].viewport)
  await page.goto('/inbox')
  await signInAs(page, 'Ravi Kapoor')
  await page.setViewportSize(viewport)
  await go(page, '/definitions/Channel')
  return page.getByRole('table', { name: 'Values of Channel' })
}

const adminShots: Record<
  string,
  (page: Page, viewport: { width: number; height: number }) => Promise<unknown>
> = {
  'edit-row': async (page, viewport) => {
    const table = await channelAsAdmin(page, viewport)
    await table.getByRole('button', { name: 'Edit or merge Email' }).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    const form = table.getByRole('form', { name: 'Edit Email' })
    const also = form.getByRole('textbox', { name: 'Also called optional' })
    await also.fill('Newsletter,')
    await also.fill('organic')
    await expect(form.getByText('Channel has Organic already.')).toBeVisible()
    await form.getByRole('button', { name: 'Your data stores a code for it' }).click()
    await form.getByRole('textbox', { name: 'Code in your data' }).fill('mail')
    await page.mouse.move(0, 0)
    return table
  },
  'merge-row': async (page, viewport) => {
    const table = await channelAsAdmin(page, viewport)
    await table.getByRole('button', { name: 'Edit or merge Organic' }).click()
    await page.getByRole('menuitem', { name: 'Merge into…' }).click()
    await table.getByRole('combobox', { name: 'Find the value to merge Organic into' }).fill('em')
    await page.keyboard.press('Enter')
    await expect(table.getByRole('button', { name: 'Merge into Email' })).toBeEnabled()
    // The pointer leaves the menu's place, so nothing under it shows as hovered.
    await page.mouse.move(0, 0)
    return table
  },
}

for (const { name: width, viewport } of widths)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${width}, ${theme}, as an admin`, () => {
      test.use({ colorScheme: theme })
      for (const [id, open] of Object.entries(adminShots))
        test(id, async ({ page }, info) => {
          const shot = `${id}-${width}-${theme}.png`
          const update = info.config.updateSnapshots
          test.skip(
            !existsSync(info.snapshotPath(shot)) && update !== 'all' && update !== 'changed',
            `No baseline of ${shot} for ${process.platform} yet: write one with --update-snapshots`,
          )
          const part = (await open(page, viewport)) as ReturnType<Page['locator']>
          await page.evaluate(() => document.fonts.ready)
          await expect(part).toHaveScreenshot(shot, {
            animations: 'disabled',
            caret: 'hide',
            maxDiffPixelRatio: 0.01,
          })
        })
    })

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
