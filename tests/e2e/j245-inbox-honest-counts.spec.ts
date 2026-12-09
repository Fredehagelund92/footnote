import type { Page } from '@playwright/test'
import { expect, go, test } from './go.ts'

// J245: the Inbox's numbers say one thing. The pane's place in the list counts what the tab counts
// (folded groups too), so folding a group leaves it unchanged; Go through carries no count of its
// own; and a group never hides a single row behind a Show more.

const bar = (page: Page) => page.locator('section h2').first()
const needsMe = (page: Page) => page.getByRole('radio', { name: /^Needs me \d+$/ })
const header = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name} \\d+( in (all|your) domains)?$`) })

test('folding a group leaves the pane’s count unchanged', async ({ page }) => {
  await go(page, '/inbox')
  const suggestions = header(page, 'Suggestions')
  await expect(suggestions).toHaveAttribute('aria-expanded', 'true')
  const total = Number((await needsMe(page).innerText()).replace(/\D/g, ''))
  // A card further down the list, so the group folded above it moves its place if the count lies.
  await page.locator('[data-row-open]').last().click()
  await expect(bar(page)).toHaveText(new RegExp(`^\\d+ of ${total} in Needs me$`))
  const before = await bar(page).innerText()
  expect(Number(before.split(' ')[0])).toBeGreaterThan(1)

  await suggestions.click()
  await expect(suggestions).toHaveAttribute('aria-expanded', 'false')
  await expect(bar(page)).toHaveText(before)
  await suggestions.click()
  await expect(suggestions).toHaveAttribute('aria-expanded', 'true')
  await expect(bar(page)).toHaveText(before)
})

test('Go through says its words and no count, and the tab keeps the number', async ({ page }) => {
  await go(page, '/inbox')
  const goThrough = page.getByRole('button', { name: 'Go through', exact: true })
  await expect(goThrough).toBeVisible()
  await expect(goThrough).toHaveText('Go through')
  await expect(needsMe(page)).toBeVisible()
})

test('no group hides a single row behind a Show more', async ({ page }) => {
  await go(page, '/inbox')
  await expect(page.locator('[data-row-open]').first()).toBeVisible()
  await expect(page.getByRole('button', { name: /^Show 1 more\b/ })).toHaveCount(0)
})
