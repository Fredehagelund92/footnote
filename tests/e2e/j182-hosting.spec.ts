import type { Page } from '@playwright/test'
import { hostingGroups, hostingVariables } from '../../src/domain/hosting.ts'
import { expect, go, onMockOnly, signInAs, test } from './go.ts'

// J182: an Admin reads what the person who hosts the app set where it runs, in Settings, Hosting,
// read only. Each group of the configuration is a section, each variable a row: its name, the
// variable, its value, where it came from and when a change applies. A key or a password says only
// Set or Not set. Someone who is not an Admin has no Hosting in the menu, and its address says who
// to ask.

/** A row of the page, by its variable. */
const row = (page: Page, key: string) =>
  page.locator('[data-slot=setting-row]').filter({ has: page.getByText(key, { exact: true }) })

test('an Admin reads every hosting value, read only, and never a secret', async ({ page }) => {
  await go(page, '/settings/general')
  await page
    .getByRole('navigation', { name: 'Settings' })
    .getByRole('link', { name: 'Hosting' })
    .click()
  await expect(page).toHaveURL(/\/settings\/hosting$/)
  await expect(page.getByRole('heading', { name: 'Hosting', level: 1 })).toBeVisible()
  const main = page.getByRole('main')
  await expect(main.getByText(/^Read only: nothing here changes in the app\./)).toBeVisible()
  await expect(
    main.getByText(/^\d+ of \d+ are set where it runs\. The rest are defaults\.$/),
  ).toBeVisible()

  // Each group is a section with a way to its guide, and no control anywhere.
  for (const group of hostingGroups)
    await expect(
      main.getByRole('heading', { name: group.title, level: 3, exact: true }),
    ).toBeVisible()
  await expect(main.getByRole('link', { name: /^Set up company sign-in/ })).toHaveAttribute(
    'href',
    /\/docs\/company-sign-in\/$/,
  )
  await expect(main.getByRole('textbox')).toHaveCount(0)
  await expect(main.getByRole('switch')).toHaveCount(0)

  // The database is always set where it runs, and only that shows.
  const database = row(page, 'DATABASE_URL')
  await expect(database).toContainText("The app's own database role")
  await expect(database.locator('dd > div')).toHaveText('Set')
  await expect(database).toContainText('Set in a file or variable. Changes after a restart.')
  for (const v of hostingVariables.filter((v) => v.secret))
    await expect(row(page, v.key).locator('dd > div')).toHaveText(/^(Set|Not set)$/)
  await expect(main).not.toContainText('postgres://')

  // A value the host did not set reads as the default, with when a change would apply.
  await expect(row(page, 'LOG_LEVEL')).toContainText('Default. Changes after a restart.')
  // The support address is the web app's own: a change needs a new build.
  await expect(row(page, 'FOOTNOTE_SUPPORT_EMAIL')).toContainText(
    'Changes when the app is built again.',
  )

  await onMockOnly('company install with a model', async () => {
    await expect(row(page, 'FOOTNOTE_AUTH').locator('dd code')).toHaveText('oidc')
    const model = row(page, 'FOOTNOTE_MODEL')
    await expect(model.locator('dd code')).toHaveText('anthropic:claude-sonnet-5-5')
    await expect(model).toContainText(
      "Started from a file or variable. An Admin's change wins over it.",
    )
    await expect(row(page, 'ANTHROPIC_API_KEY').locator('dd > div')).toHaveText('Set')
    await expect(row(page, 'OPENAI_API_KEY').locator('dd > div')).toHaveText('Not set')
  })
})

test('an install with no model says so, and an owner has no Hosting', async ({ page }) => {
  await onMockOnly('install with no model', async () => {
    await go(page, '/settings/hosting?model=none')
    await expect(row(page, 'MODELS').locator('dd code')).toHaveText('mock')
    await expect(row(page, 'ANTHROPIC_API_KEY').locator('dd > div')).toHaveText('Not set')
    await expect(row(page, 'FOOTNOTE_MODEL').locator('dd > div')).toHaveText('Not set')
  })

  await signInAs(page, 'Tomas Eriksen')
  await go(page, '/settings/domains')
  await expect(
    page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name: 'Hosting' }),
  ).toHaveCount(0)
  await go(page, '/settings/hosting')
  await expect(page.getByText('Settings are for admins')).toBeVisible()
  await expect(page.locator('[data-slot=setting-row]')).toHaveCount(0)
})
