import type { Page } from '@playwright/test'
import { expect, go, test } from './go.ts'

// J195: a value is found in the search. Press Cmd K and type a few letters of a market: its row
// is under Values, with the dimension it belongs to, and Enter or a click opens it the way a click
// on the value does anywhere else: its dimension's definition in the side panel at the value's row,
// lit. A value has no page of its own, so that is where it goes. One letter finds no value.

const search = (page: Page) => page.getByRole('dialog', { name: 'Search' })

/**
 * Opens the search with `press`. It is drawn once the shell holds the vocabulary, which the service
 * can take a moment to answer, so the key is pressed again until the search is there; a press
 * before then finds nothing to open.
 */
const openSearch = (page: Page, press: () => Promise<unknown>) =>
  expect(async () => {
    await press()
    await expect(search(page)).toBeVisible({ timeout: 1000 })
  }).toPass()

test.describe('1440', () => {
  test('Enter on a value found opens its dimension at its row, lit', async ({ page }) => {
    await go(page, '/context')
    await openSearch(page, () => page.keyboard.press('ControlOrMeta+k'))
    const input = search(page).getByPlaceholder('Search context, or type a place…')
    await input.fill('norw')
    await expect(search(page).getByRole('option').first()).toHaveText(/^Norway/)
    await expect(search(page).getByRole('option', { name: 'Integrations' })).toHaveCount(0)
    await input.fill('norway')
    const values = search(page).getByRole('group', { name: 'Values' })
    const norway = values.getByRole('option', { name: /^Norway Value of Market/ })
    await expect(norway).toContainText('Value of Market')
    // It is the first row, so Enter takes it: letters of the words scattered over the tools'
    // names do not find Integrations ahead of it.
    await expect(search(page).getByRole('option', { name: 'Integrations' })).toHaveCount(0)
    await expect(norway).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Enter')
    await expect(search(page)).toHaveCount(0)
    await expect(page).toHaveURL(/dock=def\.Market&value=Norway/)
    const row = page.getByRole('region', { name: 'Definition' }).locator('tr[aria-current="true"]')
    await expect(row).toHaveAttribute('data-value', 'Norway')
    await expect(row).toBeInViewport()
  })

  test('a click on a found value opens it the same way, and one letter finds none', async ({
    page,
  }) => {
    await go(page, '/context')
    await openSearch(page, () => page.keyboard.press('ControlOrMeta+k'))
    const input = search(page).getByPlaceholder('Search context, or type a place…')
    await input.fill('n')
    await expect(search(page).getByRole('group', { name: 'Values' })).toHaveCount(0)
    // A tool's name still finds Integrations, whole.
    await input.fill('metricflow')
    await expect(search(page).getByRole('option', { name: 'Integrations' })).toBeVisible()
    await input.fill('spain')
    await search(page).getByRole('option', { name: 'Spain Value of Market' }).click()
    await expect(page).toHaveURL(/dock=def\.Market&value=Spain/)
    await expect(
      page.getByRole('region', { name: 'Definition' }).locator('tr[aria-current="true"]'),
    ).toHaveAttribute('data-value', 'Spain')
  })
})

test.describe('390', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test('on a phone a found value opens its dimension at its row', async ({ page }) => {
    await go(page, '/context')
    await openSearch(page, () =>
      page.evaluate(() =>
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true })),
      ),
    )
    await search(page).getByPlaceholder('Search context, or type a place…').fill('norway')
    // The dimension's name is on a wide screen only: the row is just its name here.
    await search(page)
      .getByRole('group', { name: 'Values' })
      .getByRole('option', { name: 'Norway', exact: true })
      .click()
    await expect(page).toHaveURL(/dock=def\.Market&value=Norway/)
  })
})
