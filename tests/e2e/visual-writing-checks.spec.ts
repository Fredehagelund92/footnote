import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// Screenshot baselines of Before agents read it beside a new item (design contract 9, Screenshots),
// at 1440 and 390 wide, light and dark: the checks, one of them pressed, and the words it lights in
// the text. Each platform keeps its own baselines, as visual-inbox-pane.spec.ts says; where a
// platform has none yet the check skips, and `--update-snapshots` on that platform writes them.

const TEXT =
  'Orders is the value of orders customers completed and paid for, in euros. It went up recently when Spain moved to a new payment provider. For now, refunds are counted late.'

const widths = [
  { name: '1440', viewport: { width: 1440, height: 1100 } },
  { name: '390', viewport: { width: 390, height: 1100 } },
] as const

for (const { name: width, viewport } of widths)
  for (const theme of ['light', 'dark'] as const)
    test.describe(`${width}, ${theme}`, () => {
      test.use({ viewport, colorScheme: theme })
      test('checks', async ({ page }, info) => {
        const shots = [`checks-${width}-${theme}.png`, `lit-${width}-${theme}.png`]
        const update = info.config.updateSnapshots
        test.skip(
          shots.some((shot) => !existsSync(info.snapshotPath(shot))) &&
            update !== 'all' &&
            update !== 'changed',
          `No baselines of ${shots.join(', ')} for ${process.platform} yet: write them with --update-snapshots`,
        )
        await page.goto(`/context/new?metric=Orders&theme=${theme}`)
        if (viewport.width >= 1100)
          await page
            .getByRole('region', { name: 'Writing help' })
            .getByRole('button', { name: 'Close the panel' })
            .click()
        const text = page.getByRole('textbox', { name: 'What agents should know' })
        await text.click()
        await page.keyboard.insertText(TEXT)
        await page.getByRole('button', { name: 'Before agents read it: 4 to look at' }).click()
        await page.getByRole('button', { name: /“Recently” has no date/ }).click()
        await expect(page.locator('[data-lit]')).toHaveText(['recently'])
        // The caret and the hover stay out of the picture.
        await page.mouse.move(0, 0)
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
        await page.evaluate(() => document.fonts.ready)
        const style = { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.01 } as const
        await expect(page.locator('div[id$="-checks"]')).toHaveScreenshot(shots[0]!, style)
        await expect(text).toHaveScreenshot(shots[1]!, style)
      })
    })
