import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// Screenshot baselines of the search with a value found (command-palette.tsx): "norw" typed, its
// Values group over the context found, at 1440 and at 390; light and dark. Each platform keeps its
// own baselines, as visual-inbox-pane.spec.ts says; where a platform has none yet the check skips,
// and `--update-snapshots` on that platform writes them.

const cases = [
  { name: 'values-1440', viewport: { width: 1440, height: 900 } },
  { name: 'values-390', viewport: { width: 390, height: 844 } },
] as const

for (const { name, viewport } of cases)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${name}, ${theme}`, () => {
      test.use({ viewport, colorScheme: theme })
      test('norw', async ({ page }, info) => {
        const shot = `${name}-${theme}.png`
        const update = info.config.updateSnapshots
        test.skip(
          !existsSync(info.snapshotPath(shot)) && update !== 'all' && update !== 'changed',
          `No baseline of ${shot} for ${process.platform} yet: write one with --update-snapshots`,
        )
        await page.goto(`/context?theme=${theme}&open=palette`)
        const search = page.getByRole('dialog', { name: 'Search' })
        await search.getByPlaceholder('Search context, or type a place…').fill('norw')
        await expect(search.getByRole('group', { name: 'Values' })).toBeVisible()
        // The service's rows load behind the typing: wait for the context group too.
        await expect(search.getByRole('group', { name: 'Context' })).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await expect(search).toHaveScreenshot(shot, {
          animations: 'disabled',
          caret: 'hide',
          maxDiffPixelRatio: 0.01,
        })
      })
    })
