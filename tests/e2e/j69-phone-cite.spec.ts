import { devices } from '@playwright/test'
import { expect, go, test } from './go.ts'

// J69, a citation on a phone: the first tap on a source's number shows its card (who owns the item,
// when it was checked), whose Open is full width; Open then opens the item in the Context quick view,
// which fills the screen, and the card closes rather than sitting on top of the item's first lines.

test.use({ ...devices['iPhone 13'], browserName: 'chromium' })

test('a tap on a source shows its card first, and Open opens the quick view with no card over it', async ({
  page,
}) => {
  await go(page, '/ask?example=loop-checked')
  const log = page.getByRole('log')
  await log
    .getByRole('button', { name: /^Source 1: / })
    .first()
    .tap()
  const peek = page.getByRole('region', { name: 'Context' })
  await expect(peek).toHaveCount(0)
  const card = page.getByRole('dialog')
  await expect(card.getByText('Checked', { exact: true })).toBeVisible()
  const open = card.getByRole('button', { name: 'Open it' })
  expect((await open.boundingBox())!.height).toBeGreaterThan(40)
  await open.tap()
  await expect(peek.getByRole('button', { name: /^Details/ })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a tap on a metric shows its card, and Open in the card opens its definition with no card over it', async ({
  page,
}) => {
  await go(page, '/ask?example=loop-checked')
  const log = page.getByRole('log')
  await log
    .getByRole('button', { name: /^Orders ?, metric/ })
    .first()
    .tap()
  await expect(page.getByRole('region', { name: 'Definition' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Open Orders' }).tap()
  await expect(page.getByRole('region', { name: 'Definition' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
