import type { Page } from '@playwright/test'
import { expect, test } from './go.ts'

// J244, one shared read that fails: the screen that shows it says so in its own frame, with Try
// again, and the rest of the app stays up. Only the session check stops the app, and says so with
// Try again. The mock fails a shared read by name (?shared=fail&read=, api/mock/scenario.ts), at
// 1440 and 390 wide.

const widths = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
]

const appStaysUp = async (page: Page) => {
  // Nothing but the session takes the app down: the sidebar's places, or the phone's menu, stay.
  await expect(page.getByRole('heading', { name: "Your workspace didn't open" })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'This page hit an error' })).toHaveCount(0)
}

for (const { name, width, height } of widths) {
  test.describe(`at ${name} wide`, () => {
    test.use({ viewport: { width, height } })

    test('the Inbox feed failing says so in the Inbox, and Try again brings it back', async ({
      page,
    }) => {
      await page.goto('/inbox?shared=fail&read=inbox')
      const alert = page.getByRole('alert').filter({ hasText: "couldn't load this page." })
      await expect(alert).toBeVisible()
      // The request id waits for a second failure.
      await expect(alert).not.toContainText('req_01SHAREDFAIL')
      await appStaysUp(page)
      // The sidebar shows the Inbox without its count, or the phone's bar its menu.
      if (width >= 768) await expect(page.locator('[data-sidebar="menu-badge"]')).toHaveText('-')
      // On a phone the failed page still has the way to the menu.
      if (width < 768)
        await expect(page.getByRole('button', { name: 'Open the menu' })).toBeVisible()
      await alert.getByRole('button', { name: 'Try again' }).click()
      await expect(page.getByRole('textbox', { name: 'Search the Inbox' })).toBeVisible()
      await expect(alert).toHaveCount(0)
    })

    test('the library failing says so on Context, and Try again brings the rows back', async ({
      page,
    }) => {
      await page.goto('/context?shared=fail&read=library')
      const alert = page.getByRole('alert').filter({ hasText: "couldn't load this page." })
      await expect(alert).toBeVisible()
      await appStaysUp(page)
      await alert.getByRole('button', { name: 'Try again' }).click()
      await expect(page.getByRole('heading', { name: 'Context', level: 1 })).toBeVisible()
      await expect(page.locator('tbody tr').first()).toBeVisible()
    })

    test('the comments failing never says the item does not exist', async ({ page }) => {
      await page.goto('/context/itm_norway_stop?shared=fail&read=comments')
      await expect(page.getByText('There is no context item here')).toHaveCount(0)
      await appStaysUp(page)
      // The item is there, and the comments say they did not load, in their own place.
      await expect(
        page.getByRole('heading', { name: 'Online sales to Norway stopped on 4 August 2026' }),
      ).toBeVisible()
      const alert = page.getByRole('alert').filter({ hasText: "couldn't load the comments." })
      await expect(alert).toBeVisible()
      await alert.getByRole('button', { name: 'Try again' }).click()
      await expect(alert).toHaveCount(0)
      await expect(page.getByRole('region', { name: /^Comments/ })).toBeVisible()
    })

    test('the session check failing is not a skeleton for ever: the app says it did not open', async ({
      page,
    }) => {
      await page.goto('/inbox?shared=fail&read=session')
      await expect(page.getByRole('heading', { name: "Your workspace didn't open" })).toBeVisible()
      await expect(page.getByText('req_01SHAREDFAIL')).toBeVisible()
      await page.getByRole('button', { name: 'Try again' }).click()
      await expect(page.getByRole('textbox', { name: 'Search the Inbox' })).toBeVisible()
    })

    test('a session check that is slow says it is still connecting after six seconds', async ({
      page,
    }) => {
      await page.clock.install()
      await page.goto('/inbox?shared=hold&read=session')
      await expect(page.getByRole('status', { name: 'Loading' })).toBeAttached()
      await expect(page.getByText('Still connecting to Footnote')).toHaveCount(0)
      await page.clock.fastForward(6500)
      await expect(page.getByText('Still connecting to Footnote…')).toBeVisible()
    })
  })
}
