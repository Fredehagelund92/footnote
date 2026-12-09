import type { Page } from '@playwright/test'
import { expect, go, onMockOnly, test } from './go.ts'

// J247: Inbox rows say why they are there. A Nothing written yet row says how often agents asked
// after its title, the most asked come first, and a gap nobody asked about this week waits behind
// one quiet line on Needs me while All lists it as any other. The domain is a dot on a list under
// 512 px, with its name for a screen reader.

const row = (page: Page, title: string) => page.locator('[data-row]').filter({ hasText: title })

test('a Nothing written yet row says how often agents asked, and the most asked is first', async ({
  page,
}) => {
  await go(page, '/inbox')
  const gaps = page.locator('[data-row]').filter({ hasText: /(under 5|\d+\+?) asks?/ })
  await expect(gaps.first()).toBeVisible()
  await onMockOnly('the mock’s three gaps', async () => {
    await expect(row(page, 'Orders in Spain, October 2026')).toContainText('20+ asks')
    await expect(row(page, 'Orders in Germany, 30 Oct to 1 Nov 2026')).toContainText('6 asks')
    const spain = await row(page, 'Orders in Spain').boundingBox()
    const germany = await row(page, 'Orders in Germany').boundingBox()
    expect(spain!.y).toBeLessThan(germany!.y)
  })
})

test('a gap nobody asked about this week waits behind one quiet line, and All lists it', async ({
  page,
}) => {
  await go(page, '/inbox')
  await expect(page.locator('[data-row-open]').first()).toBeVisible()
  await onMockOnly('a gap with no asks this week', async () => {
    const title = 'Returns in United Kingdom, August 2026'
    await expect(row(page, title)).toHaveCount(0)
    await page.getByRole('button', { name: 'Show 1 not asked about this week' }).click()
    await expect(row(page, title)).toBeVisible()
    await expect(row(page, title)).toContainText('27+ asks')
    await expect(page.getByRole('button', { name: /not asked about this week/ })).toHaveCount(0)
  })
})

test('the domain is a dot on a narrow list, and its name stays for a screen reader', async ({
  page,
}) => {
  await go(page, '/inbox')
  const first = page.locator('[data-row]').first()
  await expect(first).toBeVisible()
  const name = first.locator('.truncate').last()
  const box = await name.boundingBox()
  // The list is 476 px at 1440: under 512, so the name is read out, not drawn.
  expect(box!.width).toBeLessThanOrEqual(2)
  await expect(first.locator('span.rounded-full.size-2')).toBeVisible()
})
