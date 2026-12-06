import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// Screenshot baselines of What moves it, the tree a demo visitor meets on a metric's page, at 1440
// and 390 wide, light and dark: Net revenue, whose three parts and the two metrics it moves show,
// and Gross margin, whose tree opens a step deeper through Net revenue. The drivers are the demo's
// (db/seed/fixtures/drivers.ts), which ?demo=drivers tells the same in the mock. Each platform keeps
// its own baselines, as visual-inbox-pane.spec.ts says; where a platform has none yet the check
// skips, and `--update-snapshots` on that platform writes them.

const metrics = ['Net revenue', 'Gross margin']
const widths = [
  { name: '1440', viewport: { width: 1440, height: 900 } },
  { name: '390', viewport: { width: 390, height: 844 } },
] as const

for (const { name: width, viewport } of widths)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${width}, ${theme}`, () => {
      test.use({ viewport, colorScheme: theme })
      for (const metric of metrics)
        test(metric, async ({ page }, info) => {
          const shot = `${metric.toLowerCase().replace(' ', '-')}-${width}-${theme}.png`
          const update = info.config.updateSnapshots
          test.skip(
            !existsSync(info.snapshotPath(shot)) && update !== 'all' && update !== 'changed',
            `No baseline of ${shot} for ${process.platform} yet: write one with --update-snapshots`,
          )
          await page.goto(`/definitions/${encodeURIComponent(metric)}?demo=drivers&theme=${theme}`)
          const moves = page.getByRole('main').getByRole('region', { name: 'What moves it' })
          await expect(moves.getByRole('tree', { name: `What moves ${metric}` })).toBeVisible()
          await page.evaluate(() => document.fonts.ready)
          await expect(moves).toHaveScreenshot(shot, {
            animations: 'disabled',
            caret: 'hide',
            maxDiffPixelRatio: 0.01,
          })
        })
    })
