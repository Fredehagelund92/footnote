import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// Screenshot baselines of Try it beside the editor (design contract 9, Screenshots), at 1440 and
// 390 wide, light and dark: a new item for a topic with nothing written, and a change to a
// published item that moves saved questions. Each platform keeps its own baselines, as
// visual-inbox-pane.spec.ts says; where a platform has none yet the check skips, and
// `--update-snapshots` on that platform writes them.

const drafts = [
  { name: 'new-item', route: '/context/new?gap=gap-spain&dock=try.editor' },
  { name: 'change', route: '/context/itm_norway_stop/edit?dock=try.editor' },
]
const widths = [
  { name: '1440', viewport: { width: 1440, height: 1100 } },
  { name: '390', viewport: { width: 390, height: 1100 } },
] as const

for (const { name: width, viewport } of widths)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${width}, ${theme}`, () => {
      test.use({ viewport, colorScheme: theme })
      for (const draft of drafts)
        test(draft.name, async ({ page }, info) => {
          const shot = `${draft.name}-${width}-${theme}.png`
          const update = info.config.updateSnapshots
          test.skip(
            !existsSync(info.snapshotPath(shot)) && update !== 'all' && update !== 'changed',
            `No baseline of ${shot} for ${process.platform} yet: write one with --update-snapshots`,
          )
          await page.goto(`${draft.route}&theme=${theme}`)
          const tryIt = page.getByRole('region', { name: 'Try it' })
          // The dock's code loads on demand, then reads the draft: a busy machine takes a while.
          await expect(tryIt.getByRole('region', { name: 'After you publish' })).toBeVisible({
            timeout: 15_000,
          })
          await page.evaluate(() => document.fonts.ready)
          await expect(tryIt).toHaveScreenshot(shot, {
            animations: 'disabled',
            caret: 'hide',
            maxDiffPixelRatio: 0.01,
          })
        })
    })
