import { expect, test } from './go.ts'

// J245, a page whose load fails says what failed in the service's own terms, never "check the
// connection" when the service answered with an error, in one centred message with one verb, Try
// again, which brings the page back. The mock fails a page's first load (?state=failed), at 1440
// and 390 wide.

const pages = [
  { path: '/inbox', what: 'the Inbox', back: 'Search the Inbox' },
  { path: '/context', what: 'the context', back: 'Search context' },
  { path: '/definitions', what: 'the definitions', back: 'Search definitions' },
]

for (const width of [1440, 390]) {
  test.describe(`at ${width} wide`, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 } })

    for (const { path, what, back } of pages) {
      test(`${path} failing says what failed, centred, and Try again brings it back`, async ({
        page,
      }) => {
        await page.goto(`${path}?state=failed`)
        const alert = page.getByRole('alert').filter({ hasText: `couldn't load ${what}.` })
        await expect(alert).toBeVisible()
        await expect(alert).toContainText('The service hit an error. Nothing is lost.')
        await expect(alert).not.toContainText('connection')
        await expect(alert.getByRole('button', { name: 'Try again' })).toBeVisible()
        await expect(alert.getByRole('button', { name: 'Retry' })).toHaveCount(0)
        // Centred in its region, not a line at the top of an empty frame.
        const box = (await alert.boundingBox())!
        const text = (await alert.locator('p').first().boundingBox())!
        expect(box.height).toBeGreaterThan(190)
        const middle = box.y + box.height / 2
        expect(Math.abs(text.y - middle)).toBeLessThan(box.height / 2)
        expect(text.x + text.width).toBeLessThanOrEqual(width)
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true)
        await alert.getByRole('button', { name: 'Try again' }).click()
        await expect(
          page.getByPlaceholder(back).or(page.getByRole('textbox', { name: back })),
        ).toBeVisible()
      })
    }
  })
}
