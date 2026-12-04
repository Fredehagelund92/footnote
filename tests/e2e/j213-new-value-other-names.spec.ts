import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, moveTo, newContext, test } from './go.ts'

// J213, other names for a value added where an item is written (the dimension values scout, slice
// 2): the picker's form for a new value takes Also called as chips, says at the field when another
// value of the dimension, or another value the item adds, has the word already, and the value is
// published with the item with its other names, so the dimension's page lists them. Jon owns
// Sales, so his item and its value are published at once.

/** axe on the page as it stands, as the suite checks every place (accessibility.md). */
async function violations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return results.violations.map(
    (v) => `${v.impact}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  )
}

/** Applies to, opened inside Channel by the arrows: down to its row, then Right. */
async function inChannel(page: Page) {
  await page.getByRole('button', { name: /^Applies to/ }).click()
  const box = page.getByRole('combobox', { name: 'Search Applies to' })
  await box.fill('Channel')
  const row = await page.getByRole('option', { name: 'Channel: any value' }).getAttribute('id')
  await expect(async () => {
    if ((await box.getAttribute('aria-activedescendant')) !== row)
      await page.keyboard.press('ArrowDown')
    await expect(box).toHaveAttribute('aria-activedescendant', row!, { timeout: 100 })
  }).toPass()
  await page.keyboard.press('ArrowRight')
  const search = page.getByRole('combobox', { name: 'Search the values of Channel' })
  await expect(search).toBeFocused()
  return { search, list: page.getByRole('listbox', { name: 'Values of Channel' }) }
}

/** The form for a new value of Channel, opened with the words as its name. */
async function newValue(page: Page, words: string) {
  const { search } = await inChannel(page)
  await search.fill(words)
  await expect(page.getByRole('option', { name: `Add “${words}” to Channel` })).toBeVisible()
  await page.keyboard.press('Alt+Enter')
  const form = page.getByRole('form', { name: 'New value in Channel' })
  await expect(form.getByRole('textbox', { name: 'Name' })).toHaveValue(words)
  return { form, also: form.getByRole('textbox', { name: 'Also called optional' }) }
}

/** Send with the button, answering "Unrelated" to every live item the service asks about first. */
async function publishAnswering(page: Page) {
  const send = page.getByRole('button', { name: 'Publish', exact: true })
  const before = page.getByRole('region', { name: 'Before it can be published' })
  const left = () => !/\/(new|edit)(\?|$)/.test(page.url())
  for (let round = 0; round < 3 && !left(); round++) {
    await send.click()
    await expect(async () => {
      expect(left() || (await before.getByRole('alert').isVisible())).toBe(true)
    }).toPass()
    if (left()) break
    for (const answer of await before
      .getByRole('button', { name: /^How this relates to / })
      .all()) {
      const name = (await answer.getAttribute('aria-label'))!
      await answer.click()
      await page
        .getByRole('menu', { name })
        .getByRole('menuitemradio', { name: 'Unrelated' })
        .click()
    }
  }
  await expect(page).toHaveURL(/\/context\/(?!new)[^/?]+$/)
}

test('a new value takes other names in the picker, and is published with them', async ({
  page,
}) => {
  await newContext(page)
  await page.getByRole('button', { name: /^Kind/ }).click()
  await page.getByRole('option', { name: /^Rule/ }).click()
  await page.getByRole('textbox', { name: 'Title' }).fill('Affiliate orders count when paid out')
  await page.getByRole('textbox', { name: 'What agents should know' }).click()
  await page.keyboard.insertText('An affiliate order counts once the partner is paid for it.')

  const { form, also } = await newValue(page, 'Affiliate')
  // Enter and a comma each make a chip, and x takes one out.
  await also.fill('Partners')
  await page.keyboard.press('Enter')
  await also.fill('Affiliates, Referrals,')
  await expect(form.getByRole('button', { name: /^Remove the other name / })).toHaveCount(3)
  await form.getByRole('button', { name: 'Remove the other name Referrals' }).click()
  // A word another value of Channel has is said at the field, and holds Add.
  await also.fill('email')
  await expect(form.getByText('Channel has Email already.')).toBeVisible()
  await expect(also).toHaveAttribute('aria-invalid', 'true')
  await expect(form.getByRole('button', { name: 'Add to Channel' })).toBeDisabled()
  await also.fill('')
  await expect(form.getByText('Words people say for it. A comma or Enter adds one.')).toBeVisible()
  await form.getByRole('button', { name: 'Add to Channel' }).click()
  await expect(
    page.getByTitle('Channel: Affiliate (new value, also Partners, Affiliates)'),
  ).toBeVisible()

  // The list says the other names of the value the item adds.
  const search = page.getByRole('combobox', { name: 'Search the values of Channel' })
  await search.fill('affil')
  await expect(page.getByRole('option', { name: /^Affiliate/ })).toContainText(
    'also Partners, Affiliates',
  )
  // Another new value may not take a word the first one has.
  await search.fill('Partner network')
  await page.keyboard.press('Alt+Enter')
  await also.fill('partners')
  await expect(
    form.getByText('“partners” names Affiliate, which this item adds already.'),
  ).toBeVisible()
  await expect(form.getByRole('button', { name: 'Add to Channel' })).toBeDisabled()
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(search).toBeFocused()
  await page.keyboard.press('Escape')
  await page.getByRole('combobox', { name: 'Search Applies to' }).fill('Gross margin')
  await page
    .getByRole('option', { name: /^Gross margin/ })
    .first()
    .click()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: /Add a source/ }).click()
  await page.locator('#fact-source').fill('https://wiki.example.com/marketing/affiliates')
  await page.locator('#fact-quote').fill('Affiliate orders count once paid out.')
  await page.keyboard.press('Escape')
  await publishAnswering(page)

  // Published with the item, Affiliate is on Channel's page with its other names.
  await moveTo(page, '/definitions/Channel')
  const values = page.getByRole('region', { name: /^Values/ })
  await expect(values.locator('li', { hasText: 'Affiliate' })).toContainText(
    'also Partners, Affiliates',
  )
})

for (const { name, width, height } of [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the form with other names passes axe at ${name}, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: theme })
      await newContext(page)
      const { form, also } = await newValue(page, 'Affiliate')
      await also.fill('Partners,')
      await also.fill('email')
      await expect(form.getByText('Channel has Email already.')).toBeVisible()
      expect(await violations(page)).toEqual([])
      const [scroll, client] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.clientWidth,
      ])
      expect(scroll).toBeLessThanOrEqual(client)
    })
  }
}
