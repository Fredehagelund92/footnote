import type { Page } from '@playwright/test'
import { expect, go, test, topicId } from './go.ts'

// J165: Shift and Esc clear a page's filters and search, on every page that has them, from the page
// and from its own search field. A bare Esc keeps its meaning and never clears a filter. The key does
// nothing when nothing narrows the list, while someone types in another field, or with a menu, a
// dialog or the side panel open. The Clear buttons show the key, and the ? sheet lists it.

/** The address's query, without the range Overview keeps. */
const query = (page: Page) => {
  const q = new URL(page.url()).searchParams
  q.delete('range')
  return q.toString()
}
/** The side panel, from the address. */
const dock = (page: Page) => new URL(page.url()).searchParams.get('dock')

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
})

test('On Overview, Shift and Esc clear every chip and the days, and a bare Esc never does', async ({
  page,
}) => {
  await go(page, '/observability?range=30&answer=missing&d.market=norway')
  await expect(page.getByRole('heading', { name: 'Topics' })).toBeVisible()
  const market = page.getByRole('button', { name: /^Market is Norway\./ })
  await expect(market).toBeVisible()

  // Clear all shows the key in its tooltip and to a screen reader.
  const clearAll = page.getByRole('button', { name: 'Clear all' })
  await expect(clearAll).toHaveAttribute('aria-keyshortcuts', 'Shift+Escape')
  await clearAll.hover()
  await expect(page.locator('[data-slot=tooltip-content]')).toContainText('Clear every filter')
  await expect(page.locator('[data-slot=tooltip-content]')).toContainText('⇧Esc')
  await page.mouse.move(0, 0)

  // A bare Esc from the page keeps the filters.
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Escape')
  await expect(market).toBeVisible()
  expect(query(page)).toContain('answer=missing')

  // With the picker open, Shift and Esc clear nothing.
  await page.keyboard.press('f')
  await expect(page.getByRole('combobox', { name: /^Filter by/ })).toBeFocused()
  await page.keyboard.press('Shift+Escape')
  await expect(market).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('combobox', { name: /^Filter by/ })).toHaveCount(0)

  // With a topic open in the side panel, Shift and Esc clear nothing.
  await go(
    page,
    `/observability?range=30&answer=missing&d.market=norway&dock=topic.${topicId('orders-spain')}`,
  )
  await expect(page.locator('[data-slot=dock]')).toBeVisible()
  await page.keyboard.press('Shift+Escape')
  await expect(market).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => dock(page)).toBeNull()

  // From the page, Shift and Esc clear every chip; Back brings them back, as one step.
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Shift+Escape')
  await expect(market).toHaveCount(0)
  await expect.poll(() => query(page)).not.toMatch(/answer=|d\.market=/)
  await expect(page.getByText('Cleared every filter')).toBeAttached()
  await page.goBack()
  await expect(market).toBeVisible()

  // The days chosen on the chart go with them.
  await go(page, '/observability?range=30&answer=missing')
  await page.keyboard.press('b')
  await page.keyboard.press('Shift+ArrowLeft')
  await expect(page).toHaveURL(/[?&]days=/)
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Shift+Escape')
  await expect.poll(() => query(page)).not.toMatch(/answer=|days=/)

  // With nothing on, the key does nothing at all.
  const before = page.url()
  await page.keyboard.press('Shift+Escape')
  expect(page.url()).toBe(before)
})

test('On Context, Shift and Esc clear the search and filters, from the page and its search field', async ({
  page,
}) => {
  await go(page, '/context?status=live')
  const chip = page.getByRole('button', { name: 'Remove the filter: Status is Live' })
  await expect(chip).toBeVisible()
  const search = page.getByRole('textbox', { name: 'Search context' })

  // Typed into the search field, a bare Esc clears the words only, as before.
  await search.fill('orders')
  await expect.poll(() => query(page)).toContain('q=orders')
  await search.press('Escape')
  await expect.poll(() => query(page)).not.toContain('q=')
  await expect(chip).toBeVisible()

  // In the search field, Shift and Esc clear the words and every filter.
  await search.fill('orders')
  await expect.poll(() => query(page)).toContain('q=orders')
  await search.press('Shift+Escape')
  await expect(chip).toHaveCount(0)
  await expect.poll(() => query(page)).not.toMatch(/q=|status=/)
  await expect(search).toHaveValue('')

  // With the filter open, Shift and Esc clear nothing: Esc shuts it.
  await go(page, '/context?status=live&kind=note')
  await page
    .getByRole('button', { name: /^Filter(?! by)/ })
    .first()
    .click()
  const picker = page.getByRole('combobox', { name: /^Filter by/ })
  await expect(picker).toBeVisible()
  await page.keyboard.press('Shift+Escape')
  await expect(picker).toHaveCount(0)
  await expect(chip).toBeVisible()

  // With a row open in the side panel, Shift and Esc clear nothing.
  await page.locator('main [data-row-open]').first().click()
  await expect.poll(() => dock(page)).toMatch(/^context\./)
  await page.keyboard.press('Shift+Escape')
  await expect(chip).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => dock(page)).toBeNull()

  // A bare Esc from the page never clears a filter.
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Escape')
  await expect(chip).toBeVisible()

  // Clear all shows the key, and still clears the filters alone.
  const clearAll = page.getByRole('button', { name: 'Clear all' })
  await expect(clearAll).toHaveAttribute('aria-keyshortcuts', 'Shift+Escape')
  await clearAll.hover()
  await expect(page.locator('[data-slot=tooltip-content]')).toContainText(
    'Clear the filters and the search',
  )
  await clearAll.click()
  await expect(chip).toHaveCount(0)

  // With nothing on, the key does nothing.
  const before = page.url()
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Shift+Escape')
  expect(page.url()).toBe(before)
})

test('On the Inbox, Shift and Esc clear the search, but not from a field that is not the filter', async ({
  page,
}) => {
  await go(page, '/inbox')
  const search = page.getByRole('textbox', { name: 'Search the Inbox' })
  await search.fill('zzzz no card has these words')
  await expect(page.getByText(/^No cards match/)).toBeVisible()

  // From the page, the key clears it.
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Shift+Escape')
  await expect(search).toHaveValue('')
  await expect(page.getByText(/^No cards match/)).toHaveCount(0)

  // A bare Esc from the page leaves the search.
  await search.fill('zzzz')
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('zzzz')

  // While someone types in the command menu, the key is not the page's.
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog')
  await expect(palette).toBeVisible()
  await page.keyboard.type('orders')
  await page.keyboard.press('Shift+Escape')
  await expect(search).toHaveValue('zzzz')
})

test('The ? sheet lists Shift and Esc', async ({ page }) => {
  await go(page, '/context')
  await expect(page.getByRole('textbox', { name: 'Search context' })).toBeVisible()
  await page.keyboard.press('?')
  const sheet = page.getByTestId('shortcuts')
  await expect(sheet).toBeVisible()
  await expect(sheet.getByText('Clear the search and filters')).toBeVisible()
})
