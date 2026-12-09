import { expect, onMockOnly, test, go } from './go.ts'

// J246, a publish that fails is said at the button: the header says Not published, and a strip
// right under it says what failed, that the text is kept, with Try again and Save as draft, in
// reach on a phone too. A suggestion the review refuses to publish says so in a toast whose
// reason keeps the toast's width, its title cut at a whole word, and Open on its own line.

for (const width of [1440, 390]) {
  test.describe(`at ${width} wide`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 } })

    test('a failed publish is said under the header, with Try again in reach', async ({ page }) => {
      await onMockOnly('?state=failed fails the first Publish', async () => {
        await go(page, '/context/new?draft=norway&state=failed')
        await page.getByRole('button', { name: 'Publish', exact: true }).click()
        const strip = page.getByRole('alert').filter({ hasText: "Couldn't publish." })
        await expect(strip).toBeVisible()
        await expect(strip).toContainText('The service hit an error. Your text is kept here.')
        await expect(page.getByText('Not published', { exact: true }).first()).toBeVisible()
        // Right under the header, not at the foot of the page.
        const box = (await strip.boundingBox())!
        expect(box.y).toBeLessThan(160)
        const retry = strip.getByRole('button', { name: 'Try again' })
        // Save as draft is in the header on a wide screen, and in the strip on a phone.
        const draft = strip.getByRole('button', { name: 'Save as draft' })
        await expect(draft).toHaveCount(width === 390 ? 1 : 0)
        const buttons = width === 390 ? [retry, draft] : [retry]
        for (const button of buttons) {
          const at = (await button.boundingBox())!
          expect(at.x).toBeGreaterThanOrEqual(0)
          expect(at.x + at.width).toBeLessThanOrEqual(width - 8)
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true)
        await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(
          'Online sales to Norway stopped on 4 August 2026',
        )
        await retry.click()
        await expect(page).toHaveURL(/\/context\/itm_new_/)
      })
    })
  })
}

test.describe('the review refuses a publish', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("the toast keeps the reason's width, with Open under it", async ({ page }) => {
    await onMockOnly('?publish=fail, a refusal on demand', async () => {
      await go(page, '/inbox/sug-ines-link/review?publish=fail')
      await page
        .getByRole('complementary', { name: 'Try it and decide' })
        .getByRole('button', { name: 'Publish', exact: true })
        .click()
      const toast = page.locator('[data-sonner-toast]').filter({ hasText: "Couldn't publish" })
      await expect(toast).toBeVisible()
      await expect(toast).toContainText('“Returns changed definition on 28 April…”')
      // The toast slides in, so the three boxes are read in one synchronous pass, and again until
      // they hold: read one by one they straddle the move.
      await expect
        .poll(() =>
          toast.evaluate((el) => {
            const box = (node: Element | null | undefined) => node!.getBoundingClientRect()
            const reason = box(
              [...el.querySelectorAll('p')].find((p) =>
                p.textContent?.includes('Another owner is already reviewing this suggestion.'),
              ),
            )
            const open = box(
              [...el.querySelectorAll('button')].find((b) => b.textContent === 'Open'),
            )
            return {
              // Open is on its own line under the reason.
              under: open.y > reason.y + reason.height - 1,
              // The toast is no taller than a few lines.
              short: box(el).height < 200,
              wide: reason.width > 200,
            }
          }),
        )
        .toEqual({ under: true, short: true, wide: true })
    })
  })
})
