import type { Page } from '@playwright/test'
import { expect, go, test } from './go.ts'

// J206: the Inbox your way. Filter (F) is Context's chip bar over the Inbox's fields: its domain,
// its kind and how long a card has waited, each value with what it would show. A filter only
// narrows: Needs me keeps its count, and a line under the list says how many cards need you
// outside the filters, with the way back. Display groups the list by kind, domain or how long,
// orders it oldest or newest first, lays rows on one line or two, and has each row say how long
// it waited, each choice a dropdown; Show as it comes puts it back. The address keeps both, so a
// reload and a link do. Needs me and All, Filter and Display stay where they are between the tabs,
// however long either tab's line under the heading is.

const rows = (page: Page) => page.locator('[data-row-open]')
const needsMe = (page: Page) => page.getByRole('radio', { name: /^Needs me \d+$/ })
const count = async (page: Page) =>
  Number(((await needsMe(page).textContent()) ?? '').match(/\d+/)![0])
const choice = (page: Page, group: string) => page.getByRole('combobox', { name: group })
/** Opens Display's dropdown for one choice and picks an answer in it. */
const pick = async (page: Page, group: string, name: string) => {
  await choice(page, group).click()
  await page.getByRole('option', { name, exact: true }).click()
}

test('F narrows the Inbox to one kind, and a line says what needs you outside it', async ({
  page,
}) => {
  await go(page, '/inbox')
  await expect(rows(page).first()).toBeVisible()
  const all = await count(page)

  // F opens Filter, ready to type: a few letters find a kind, with how many cards it would show.
  // The view bar is a lazy chunk (compiled on demand in http mode); F is only live once it is up.
  await expect(page.getByRole('button', { name: /^Filter/ })).toBeVisible()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('f')
  const box = page.getByRole('combobox', { name: 'Filter by a field or a value' })
  await expect(box).toBeFocused()
  await page.keyboard.type('sugg')
  const option = page.getByRole('option', { name: /Suggestions/ })
  await expect(option).toBeVisible()
  const shown = Number(((await option.textContent()) ?? '').match(/(\d+) cards?/)![1])
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/[?&]kind=suggestion(&|$)/)
  await expect(page.getByRole('button', { name: /^Kind is Suggestions\./ })).toBeVisible()
  await expect(rows(page)).toHaveCount(Math.min(shown, 6))

  // A filter only narrows: Needs me still counts every card, and the rest are said under the list.
  await expect.poll(() => count(page)).toBe(all)
  const outside = page.getByText(/more cards? needs? you outside these filters\./)
  await expect(outside).toContainText(`${all - shown} more`)

  // The address keeps the chip, so a reload does.
  await page.reload()
  await expect(page.getByRole('button', { name: /^Kind is Suggestions\./ })).toBeVisible()

  // Show them takes the filters off, and the whole of Needs me is back.
  await page.getByRole('button', { name: /^Show (them|it)$/ }).click()
  await expect(page).not.toHaveURL(/kind=/)
  await expect(outside).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Kind is / })).toHaveCount(0)
})

test('Display groups by domain, oldest first, one line each, and Show as it comes puts it back', async ({
  page,
}) => {
  await go(page, '/inbox')
  await expect(rows(page).first()).toBeVisible()

  await page.getByRole('button', { name: 'Display' }).click()
  await pick(page, 'Group by', 'Domain')
  await expect(page).toHaveURL(/[?&]group=domain(&|$)/)
  await pick(page, 'Order', 'Oldest first')
  await pick(page, 'Rows', 'One line')
  await pick(page, 'Each row says', 'How long it waited')
  await expect(page).toHaveURL(/sort=oldest/)
  await expect(page).toHaveURL(/rows=one/)
  await expect(page).toHaveURL(/time=waited/)
  await page.keyboard.press('Escape')

  // A header for each domain, A to Z with No domain last, and each row says how long it has waited.
  const heads = page.locator('ul:has([data-row-open]) > li > button[aria-expanded]')
  const names = (await heads.allInnerTexts()).map((t) => t.replace(/\s*\d+.*$/s, '').trim())
  const named = names.filter((n) => n !== 'No domain')
  expect(named).toEqual([...named].sort((a, b) => a.localeCompare(b)))
  if (names.includes('No domain')) expect(names.at(-1)).toBe('No domain')
  await expect(rows(page).first()).toContainText(/Today|\d+ days?|\d+ weeks/)

  // The address keeps Display, and the button says the list is shown its own way.
  await page.reload()
  await expect(page.getByRole('button', { name: /^Filter/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Display, changed' })).toBeVisible()
  await page.getByRole('button', { name: 'Display, changed' }).click()
  await expect(choice(page, 'Group by')).toHaveText('Domain')
  await page.getByRole('button', { name: 'Show as it comes' }).click()
  await expect(page).not.toHaveURL(/group=|sort=|rows=|time=/)
  await expect(choice(page, 'Group by')).toHaveText('Kind')
})

test('on a phone Filter and Display are sheets over the list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await go(page, '/inbox')
  await expect(rows(page).first()).toBeVisible()
  await page.getByRole('button', { name: 'Display' }).click()
  const sheet = page.getByRole('dialog', { name: 'Display' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('combobox', { name: 'Group by' }).click()
  await page.getByRole('option', { name: 'None', exact: true }).click()
  await expect(page).toHaveURL(/[?&]group=none(&|$)/)
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  // With no grouping the list has no headers.
  await expect(page.locator('ul:has([data-row-open]) > li > button[aria-expanded]')).toHaveCount(0)
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
])
  test(`at ${viewport.width} wide the bar stays where it is between Needs me and All`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await go(page, '/inbox')
    await expect(rows(page).first()).toBeVisible()
    const display = page.getByRole('button', { name: 'Display' })
    await expect(display).toBeVisible()
    // Needs me says what agents asked this week, All a short line: the bar is under the longer.
    const at = async () => (await display.boundingBox())?.y
    const needs = await at()
    await page.getByRole('radio', { name: /^All \d+$/ }).click()
    await expect(page).toHaveURL(/[?&]tab=all(&|$)/)
    expect(await at()).toBe(needs)
    await needsMe(page).click()
    await expect(page).not.toHaveURL(/tab=all/)
    expect(await at()).toBe(needs)
  })
