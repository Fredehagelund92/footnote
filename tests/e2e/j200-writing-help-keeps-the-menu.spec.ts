import type { Page } from '@playwright/test'
import { expect, onMockOnly, signInAs, test } from './go.ts'

// J200, writing help never takes the keyboard from an open menu: its dock can arrive a moment after
// the person opened the editor's More menu, and its box would take the focus and close the menu.
// With no menu open, it still takes the focus as it arrives.

const box = (page: Page) => page.getByRole('textbox', { name: 'Say something to writing help' })

/** Write context, then the dock closed and brought back by the browser's Back, as it arrives late. */
async function withDockAway(page: Page) {
  await signInAs(page, 'Ines Duarte')
  await page.getByRole('link', { name: 'Context' }).first().click()
  await page.getByRole('button', { name: 'Write context' }).first().click()
  await expect(box(page)).toBeFocused()
  await page.getByRole('button', { name: 'Writing help', exact: true }).click()
  await expect(box(page)).toHaveCount(0)
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
})

test('the dock arriving while More is open leaves the menu open and keeps the focus in it', async ({
  page,
}) => {
  await onMockOnly('Ines Duarte, with Claude connected', async () => {
    await withDockAway(page)
    // The menu is open and its button still holds the focus, as in the frame before the list takes it.
    const more = page.getByRole('button', { name: 'More' })
    await more.click()
    await expect(page.getByRole('menuitem', { name: 'Write with Claude' })).toBeVisible()
    await more.evaluate((button) => button.focus())
    await expect(more).toHaveAttribute('aria-expanded', 'true')
    await page.goBack()
    const item = page.getByRole('menuitem', { name: 'Write with Claude' })
    await expect(box(page)).toBeVisible()
    await expect(item).toBeVisible()
    await expect(box(page)).not.toBeFocused()
  })
})

test('the dock arriving with no menu open takes the focus', async ({ page }) => {
  await onMockOnly('Ines Duarte, with Claude connected', async () => {
    await withDockAway(page)
    await page.goBack()
    await expect(box(page)).toBeFocused()
  })
})
