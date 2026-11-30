import { expect, test } from '@playwright/test'
import { go, signOut, userMenu } from './go.ts'

// The app's addresses are paths (/inbox), each with its search params checked, and a link inside
// the app moves without loading the page again.

test('the app opens on the Inbox for someone with something to decide, and an unknown address says it is not found', async ({
  page,
}) => {
  await go(page, '/')
  await expect(page).toHaveURL(/\/inbox$/)
  await go(page, '/nowhere')
  await expect(page).toHaveURL(/\/nowhere$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found')
})

test('someone with nothing to decide opens on Ask, with the Inbox in the sidebar', async ({
  page,
}) => {
  // Ines owns no domain and is no admin, so no domain's card is hers, and nothing waits on her.
  await go(page, '/inbox')
  await signOut(page)
  await page.getByRole('button', { name: /Ines Duarte/ }).click()
  await expect(page).toHaveURL(/\/ask$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Ask' })).toBeVisible()
  await expect(userMenu(page)).toContainText('Ines Duarte')
  const sidebar = page.locator('[data-sidebar=sidebar]').first()
  await expect(sidebar.getByRole('link', { name: 'Inbox', exact: true })).toBeVisible()
  // Opened again, the app opens on Ask; /signin opened again leads there too.
  await go(page, '/')
  await expect(page).toHaveURL(/\/ask$/)
  await go(page, '/signin')
  await expect(page).toHaveURL(/\/ask$/)
  // The Inbox is a click away, and Back from it returns to Ask, not to the app's opening.
  await sidebar.getByRole('link', { name: 'Inbox', exact: true }).click()
  await expect(page).toHaveURL(/\/inbox$/)
  await expect(page.getByText('Nothing needs you')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/ask$/)
})

test('a link inside the app moves without loading the page again', async ({ page }) => {
  await go(page, '/inbox')
  await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true))
  await page
    .locator('[data-sidebar=sidebar]')
    .first()
    .getByRole('link', { name: 'Context' })
    .click()
  await expect(page).toHaveURL(/\/context$/)
  await expect(page.locator('tbody tr').first()).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true)
  await page.goBack()
  await expect(page).toHaveURL(/\/inbox$/)
})
