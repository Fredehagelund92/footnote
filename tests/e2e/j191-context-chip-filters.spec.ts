import type { Page } from '@playwright/test'
import { expect, go, test } from './go.ts'

// J191: Context narrows to one metric, one market, or both, with Observability's chip bar. F opens
// Filter; typing finds a value in any dimension with its count, the arrows and Enter add it, and a
// field's step ticks its values. The chips are the address in Observability's words, so a reload
// keeps them; "is" flips to "is not"; a name in a row's Applies to adds itself as a chip, and so
// does the count on Definitions. A list the chips empty says which chip keeps what out. On a phone
// Filter is a sheet.

const rows = (page: Page) => page.locator('tbody [data-row-open]')
const count = (page: Page) => page.getByText(/ of [\d,]+ context items$/)
/** How many items the count under the bar says are shown. */
const shown = async (page: Page) =>
  Number((await count(page).innerText()).split(' of ')[0]!.replace(/,/g, ''))
const chip = (page: Page, said: RegExp) => page.getByRole('button', { name: said })
/** The number an option of the picker counts, from what a screen reader hears of it. */
const counted = async (page: Page, name: RegExp) => {
  const said = (await page.getByRole('option', { name }).textContent()) ?? ''
  return Number(said.match(/([\d,]+) context items?/)![1]!.replace(/,/g, ''))
}

test('F, a few letters and Enter narrow Context to a market, then to a metric in it', async ({
  page,
}) => {
  await go(page, '/context')
  await expect(rows(page).first()).toBeVisible()

  // F opens Filter, ready to type; three letters find Norway in Market, with what it counts.
  await page.keyboard.press('f')
  const box = page.getByRole('combobox', { name: /^Filter by/ })
  await expect(box).toBeFocused()
  await page.keyboard.type('nor')
  await expect(page.getByRole('option', { name: /^Norway/ })).toBeVisible()
  const norway = await counted(page, /^Norway/)
  await page.keyboard.press('Enter')
  await expect(box).toHaveCount(0)
  await expect(page).toHaveURL(/[?&]d\.market=norway(&|$)/)
  await expect(chip(page, /^Market is Norway\./)).toBeVisible()
  await expect.poll(() => shown(page)).toBe(norway)

  // Filter's first row is Metric: Enter opens it, its values counted within Norway, the most first.
  await page.keyboard.press('f')
  await expect(page.getByRole('option', { name: /^Metric/ })).toHaveAttribute('data-active', 'true')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('listbox', { name: 'Search the values of Metric' })).toBeVisible()
  const first = page.getByRole('option').first()
  const metric = (await first.innerText()).split('\n')[0]!.trim()
  const both = await counted(page, new RegExp(`^${metric}`))
  expect(both).toBeLessThanOrEqual(norway)
  // Space ticks it, and the list follows at once.
  await page.keyboard.press(' ')
  await expect(first).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(new RegExp(`[?&]metric=${encodeURIComponent(metric)}(&|$)`))
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(chip(page, new RegExp(`^Metric is ${metric}\\.`))).toBeVisible()
  await expect.poll(() => shown(page)).toBe(both)
  // Each row shows what the chips chose first in its Applies to.
  for (const row of await page.locator('tbody tr:has([data-row-open])').all())
    await expect(
      row.getByRole('button', { name: /^Add the filter / }).first(),
    ).toHaveAccessibleName(/^Add the filter Market is Norway$|^Add the filter Metric is /)

  // The address holds both, so a reload keeps them.
  await page.reload()
  await expect(chip(page, /^Market is Norway\./)).toBeVisible()
  await expect.poll(() => shown(page)).toBe(both)

  // "is" flips to "is not": the same market, every other metric.
  await page.locator('li:has([data-chip="metric"]) [title="Leave these out instead"]').click()
  await expect(chip(page, new RegExp(`^Metric is not ${metric}\\.`))).toBeVisible()
  await expect(page).toHaveURL(/[?&]metric=(!|%21)/)
  await expect.poll(() => shown(page)).toBe(norway - both)

  // Backspace on a chip takes it off, and its cross does too.
  await chip(page, /^Metric is not /).focus()
  await page.keyboard.press('Backspace')
  await expect(chip(page, /^Metric is/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove the filter: Market is Norway' }).click()
  await expect(page).not.toHaveURL(/d\.market=/)
})

test("a name in a row's Applies to, and Definitions' count, are ways in", async ({ page }) => {
  await go(page, '/context?metric=Orders')
  await expect(rows(page).first()).toBeVisible()
  const market = page.getByRole('button', { name: /^Add the filter Market is / }).first()
  const name = (await market.getAttribute('aria-label'))!.replace('Add the filter Market is ', '')
  await market.click()
  await expect(chip(page, new RegExp(`^Market is ${name}\\.`))).toBeVisible()
  await expect(chip(page, /^Metric is Orders\./)).toBeVisible()
  await expect(page).toHaveURL(/[?&]d\.market=/)

  // Definitions counts the context about Orders; the count opens Context, filtered to it.
  await go(page, '/definitions')
  const orders = page.locator('tr', {
    has: page.getByRole('button', { name: 'Orders', exact: true }),
  })
  const link = orders.getByRole('link', { name: /^\d+$/ })
  const about = Number(await link.innerText())
  await link.click()
  await expect(page).toHaveURL(/\/context\?metric=Orders$/)
  await expect(chip(page, /^Metric is Orders\./)).toBeVisible()
  await expect(rows(page).first()).toBeVisible()
  expect(await shown(page)).toBeGreaterThanOrEqual(about)
})

test('a list the chips empty says what each one keeps out, and takes it off', async ({ page }) => {
  await go(page, '/context?metric=Orders&d.market=norway&kind=issue')
  await expect(page.getByText('No context matches')).toBeVisible()
  await expect(
    page.getByText(
      'Metric is Orders, Kind is Warning, Market is Norway. Take one off to see some.',
    ),
  ).toBeVisible()
  const off = page.getByRole('list', { name: 'Filters to take off' })
  const without = off.getByRole('button', { name: /^Without Kind is Warning/ })
  await expect(without).toBeVisible()
  const n = Number((await without.innerText()).match(/([\d,]+) context items?/)![1])
  await without.click()
  await expect(page).not.toHaveURL(/kind=/)
  await expect(rows(page)).toHaveCount(n)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('Filter is a sheet, and its chips wrap without a sideways scroll', async ({ page }) => {
    await go(page, '/context?d.market=norway,sweden')
    await expect(chip(page, /^Market is any of Norway, Sweden\./)).toBeVisible()
    await page.getByRole('button', { name: /^Filter/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Filter' })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('option', { name: /^Kind/ }).click()
    await sheet.getByRole('option', { name: /^Event/ }).click()
    await sheet.getByRole('button', { name: 'Done' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(chip(page, /^Kind is Event\./)).toBeVisible()
    await expect(page).toHaveURL(/[?&]kind=event(&|$)/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})
