import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// Screenshot baselines of Context by time (design contract 9, Screenshots), at 1440 and 390 wide,
// light and dark: the view on the demo, with its Always lines, asked marks, overview strip and the
// legend in its foot; and what agents asked, open in the side panel. Each platform keeps its own
// baselines; where a platform has none yet the check skips, and `npx playwright test
// tests/e2e/visual-context-by-time.spec.ts --update-snapshots` on that platform writes them.

const shots = [
  { id: 'view', path: '/context?view=time' },
  { id: 'asked', path: '/context?view=time&dock=asked.7f0c8f8e-4f0b-4d1c-9a51-5d2f3c1a0001' },
] as const
const widths = [
  { name: '1440', viewport: { width: 1440, height: 900 } },
  { name: '390', viewport: { width: 390, height: 844 } },
] as const

for (const { name: width, viewport } of widths)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${width}, ${theme}`, () => {
      test.use({ viewport, colorScheme: theme })
      for (const { id, path } of shots)
        test(id, async ({ page }, info) => {
          const shot = `by-time-${id}-${width}-${theme}.png`
          const update = info.config.updateSnapshots
          test.skip(
            !existsSync(info.snapshotPath(shot)) && update !== 'all' && update !== 'changed',
            `No baseline of ${shot} for ${process.platform} yet: write one with --update-snapshots`,
          )
          await page.goto(`${path}&theme=${theme}`)
          const time = page.getByRole('region', { name: /^Items by time/ })
          await expect(time.locator('[data-asked]').first()).toBeAttached()
          if (id === 'asked')
            await expect(
              page.getByRole('heading', { name: 'Orders in Spain, October 2026' }),
            ).toBeVisible()
          await page.evaluate(() => document.fonts.ready)
          await expect(page).toHaveScreenshot(shot, {
            animations: 'disabled',
            caret: 'hide',
            maxDiffPixelRatio: 0.01,
          })
        })
    })
