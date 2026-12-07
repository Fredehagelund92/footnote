import type { Page } from '@playwright/test'
import { domain, expect, go, signInAs, test } from './go.ts'

// J9, domains for every role: anyone in the workspace opens Domains and owners, and a domain's own
// page, to read. Its owners and admins change it; for anyone else the controls, the invites and
// the writing help are not drawn, and no email address shows. People stays with owners and admins.

const list = (page: Page) => page.getByRole('list', { name: 'Domains' })
const addCell = (page: Page) => list(page).getByRole('listitem').filter({ hasText: 'Add a domain' })
const settingsNav = (page: Page) => page.getByRole('navigation', { name: 'Settings' })

/** What a domain's page draws only for someone who changes it. */
async function expectNoControls(page: Page) {
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveAttribute('readonly', '')
  await expect(page.getByText('Its owners and admins change it')).toBeVisible()
  await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Owners/ })).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Owners' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Invited' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Invite someone/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Let an agent publish|Turn off/ })).toHaveCount(0)
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  await expect(page.getByText(/@/)).toHaveCount(0)
}

test('a member reads the domains and each one, with nothing to change and no People', async ({
  page,
}) => {
  await signInAs(page, 'Ines Duarte')
  await go(page, '/settings')
  await expect(page.getByRole('heading', { name: 'Agents and access', level: 1 })).toBeVisible()
  await expect(settingsNav(page).getByRole('link', { name: 'Domains and owners' })).toBeVisible()
  await expect(settingsNav(page).getByRole('link', { name: 'People' })).toHaveCount(0)

  // The list: each domain with its owners and how much it holds, and nobody adds one.
  await go(page, '/settings/domains')
  await expect(page.getByRole('heading', { name: 'Domains and owners', level: 1 })).toBeVisible()
  await expect(page.getByText('Settings are for admins')).toHaveCount(0)
  const sales = list(page).getByRole('listitem').filter({ hasText: 'Sales' })
  await expect(sales.getByLabel(/^Owners: /)).toBeVisible()
  await expect(sales).toContainText(/\d+ items?/)
  await expect(addCell(page)).toHaveCount(0)
  await expect(list(page).getByText(/^An admin adds a domain/)).toBeVisible()

  // A domain's page reads, and its controls are not there.
  await sales.click()
  await expect(page).toHaveURL(new RegExp(`/settings/domains/${domain('sales')}$`))
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Sales')
  await expect(page.getByRole('link', { name: /\d+ items?/ })).toBeVisible()
  await expectNoControls(page)

  // The new domain's page and People are not a member's.
  for (const path of ['/settings/domains/new', '/settings/people']) {
    await go(page, path)
    await expect(page.getByText('Settings are for admins')).toBeVisible()
  }
})

test("an owner changes their own domain and reads another's", async ({ page }) => {
  await signInAs(page, 'Tomas Eriksen')
  await go(page, '/settings/domains')
  await expect(settingsNav(page).getByRole('link', { name: 'People' })).toBeVisible()
  await expect(addCell(page)).toHaveCount(0)
  await expect(list(page).getByText(/^An admin adds a domain/)).toBeVisible()

  // Another owner's domain is read only.
  await go(page, '/settings/domains/sales')
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Sales')
  await expectNoControls(page)

  // Their own is theirs to change: its owners open, and More is there.
  await go(page, '/settings/domains/marketing')
  await expect(page.getByRole('textbox', { name: 'Name' })).not.toHaveAttribute('readonly', '')
  await expect(page.getByRole('button', { name: /Owners/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'More' })).toBeVisible()
  await expect(page.getByText('Its owners and admins change it')).toHaveCount(0)

  await go(page, '/settings/domains/new')
  await expect(page.getByText('Settings are for admins')).toBeVisible()
})

test('an admin adds a domain and changes any', async ({ page }) => {
  await go(page, '/settings/domains')
  await expect(addCell(page)).toBeVisible()
  await go(page, '/settings/domains/sales')
  await expect(page.getByRole('textbox', { name: 'Name' })).not.toHaveAttribute('readonly', '')
  await expect(page.getByRole('button', { name: /Owners/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'More' })).toBeVisible()
})
