import { existsSync } from 'node:fs'
import { expect, test, type Page, type TestInfo } from '@playwright/test'

// Screenshot baselines of the Inbox as a person shows it (design contract 9, Screenshots), at 1440
// and 390 wide, light and dark: the list narrowed by two chips, grouped by how long cards waited,
// the oldest first, each row saying how long; and Display open over it (a sheet on a phone), each
// choice a dropdown. Each platform keeps its own baselines, as the pane's do
// (visual-inbox-pane.spec.ts): where a platform has none yet the check says so and skips;
// `--update-snapshots` on that platform writes them.

const VIEW = '/inbox?domain=sales&kind=suggestion,gap&group=waited&sort=oldest&time=waited'
const widths = [
  { name: '1440', viewport: { width: 1440, height: 900 } },
  { name: '390', viewport: { width: 390, height: 844 } },
] as const

/** The list's cell: its heading, Filter and Display, the chips, the search and the rows. */
const list = (page: Page) =>
  page
    .locator('[data-slot=card]')
    .filter({ has: page.getByRole('textbox', { name: 'Search the Inbox' }) })

for (const { name: width, viewport } of widths)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${width}, ${theme}`, () => {
      test.use({ viewport, colorScheme: theme })
      const skipWithout = (shot: string, info: TestInfo) => {
        const update = info.config.updateSnapshots
        test.skip(
          !existsSync(info.snapshotPath(shot)) && update !== 'all' && update !== 'changed',
          `No baseline of ${shot} for ${process.platform} yet: write one with --update-snapshots`,
        )
      }
      const shoot = { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.01 } as const

      test('a view', async ({ page }, info) => {
        const shot = `view-${width}-${theme}.png`
        skipWithout(shot, info)
        await page.goto(`${VIEW}&theme=${theme}`)
        await expect(page.getByRole('button', { name: /^Kind is any of / })).toBeVisible()
        await expect(page.getByRole('button', { name: /^Over a week \d+/ })).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await expect(list(page)).toHaveScreenshot(shot, shoot)
      })

      test('Display', async ({ page }, info) => {
        const shot = `display-${width}-${theme}.png`
        skipWithout(shot, info)
        await page.goto(`${VIEW}&theme=${theme}`)
        await page.getByRole('button', { name: 'Display, changed' }).click()
        // A popover beside the list, or a sheet on a phone: a dialog named Display either way.
        const display = page.getByRole('dialog', { name: 'Display' })
        await expect(display.getByRole('combobox', { name: 'Group by' })).toHaveText('Waiting')
        await page.evaluate(() => document.fonts.ready)
        await expect(display).toHaveScreenshot(shot, shoot)
      })
    })
