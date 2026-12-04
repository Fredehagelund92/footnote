import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// Screenshot baselines of a name's card (name-card.tsx), over a context item's Details in the
// quick view: a metric's card pointed at, at 1440, and a value's card tapped, with its Open full
// width, at 390 on a touch screen; light and dark. Each platform keeps its own baselines, as
// visual-inbox-pane.spec.ts says; where a platform has none yet the check skips, and
// `--update-snapshots` on that platform writes them.

const item = 'itm_gift_card_only'
const cases = [
  { name: 'metric-1440', viewport: { width: 1440, height: 900 }, touch: false, chip: 'Orders' },
  { name: 'value-390', viewport: { width: 390, height: 844 }, touch: true, chip: 'Norway' },
] as const

for (const { name, viewport, touch, chip } of cases)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${name}, ${theme}`, () => {
      test.use({ viewport, colorScheme: theme, hasTouch: touch })
      test(chip, async ({ page }, info) => {
        const shot = `${name}-${theme}.png`
        const update = info.config.updateSnapshots
        test.skip(
          !existsSync(info.snapshotPath(shot)) && update !== 'all' && update !== 'changed',
          `No baseline of ${shot} for ${process.platform} yet: write one with --update-snapshots`,
        )
        await page.goto(`/context?dock=context.${item}&theme=${theme}`)
        const dock = page.getByRole('region', { name: 'Context' })
        await dock.getByRole('button', { name: 'Details', exact: true }).click()
        const named = dock.getByRole('button', { name: chip, exact: true })
        if (touch) await named.tap()
        else await named.hover()
        const card = page.getByRole('dialog', { name: chip })
        await expect(card.getByRole('button', { name: /^Open / })).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await expect(card).toHaveScreenshot(shot, {
          animations: 'disabled',
          caret: 'hide',
          maxDiffPixelRatio: 0.01,
        })
      })
    })
