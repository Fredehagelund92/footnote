import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, go, mode, newContext, signInAs, test } from './go.ts'

// J248, dates that start after the time the words speak of: a note about September dated from today
// is never found by a question about September, so the editor says it under When once the writer
// pauses, and it goes once the text or the dates fit. It never changes a date by itself and never
// holds back Publish. The owner who reviews a suggestion reads it too.
// Today is 23 October 2026 in the demo.

const TITLE = 'Parcel strike in Norway'
const FELL =
  'Orders in Norway fell by a third in September because a parcel strike stopped deliveries.'
const SAYS = 'This says September, but your dates start on 23 October.'

const text = (page: Page) => page.getByRole('textbox', { name: 'What agents should know' })
const when = (page: Page) => page.getByRole('button', { name: /^When/ })
const says = (page: Page) => page.getByRole('status').filter({ hasText: 'your dates start on' })

/** Picks From a date, as a person does who means "as of then". */
async function fromDay(page: Page, day: string) {
  await when(page).click()
  await page.getByRole('radio', { name: 'From a date' }).click()
  await page.getByRole('textbox', { name: 'Type a date' }).fill(day)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
}

/** A new note about September, dated from today. */
async function write(page: Page, words = FELL) {
  await newContext(page)
  await page.getByRole('textbox', { name: 'Title' }).fill(TITLE)
  await fromDay(page, '23 October 2026')
  await expect(when(page)).toHaveAccessibleName(/From 23 Oct 2026/)
  await text(page).click()
  await page.keyboard.insertText(words)
}

/** What it applies to and its source: the rest of what Publish asks for. */
async function complete(page: Page) {
  await page.getByRole('button', { name: /^Applies to/ }).click()
  await page.getByRole('combobox', { name: 'Search Applies to' }).fill('Orders')
  await page
    .getByRole('listbox', { name: 'Applies to' })
    .getByRole('option', { name: /^Orders/ })
    .first()
    .click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Add a source/ }).click()
  await page.locator('#fact-source').fill('https://reports.example/strike')
  await page.locator('#fact-quote').fill('The strike stopped deliveries in September.')
  await page.keyboard.press('Escape')
}

test('it says so once the writer pauses, changes no date, and goes when the person sets them', async ({
  page,
}) => {
  await write(page)
  await expect(says(page)).toHaveText(SAYS)
  await expect(when(page)).toHaveAccessibleName(/From 23 Oct 2026/)
  await fromDay(page, '1 September 2026')
  await expect(when(page)).toHaveAccessibleName(/From 1 Sept 2026/)
  await expect(says(page)).toHaveCount(0)
})

test('it goes by itself when the text or the dates fit, and says nothing of a time named to compare', async ({
  page,
}) => {
  await write(page, 'Orders in Norway were lower than they had been in September.')
  // Longer than the pause it waits for.
  await page.waitForTimeout(1500)
  await expect(says(page)).toHaveCount(0)

  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(FELL)
  await expect(says(page)).toHaveText(SAYS)
  await when(page).click()
  await page.getByRole('radio', { name: 'Always' }).click()
  await page.keyboard.press('Escape')
  await expect(says(page)).toHaveCount(0)
})

test('it does not hold back Publish while it shows', async ({ page }) => {
  await write(page)
  await complete(page)
  await expect(says(page)).toHaveText(SAYS)
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await expect(page).toHaveURL(/\/context\/(?!new)[^/]+$/)
})

test('the owner reads it in the review of a suggestion', async ({ page }) => {
  test.skip(mode === 'mock', "the mock's suggestions are fixed, and none is dated wrong")
  await signInAs(page, 'Ines Duarte')
  await write(page)
  await complete(page)
  await page.getByRole('button', { name: /^Send/ }).first().click()
  await expect(page).not.toHaveURL(/\/context\/new/)
  await signInAs(page, 'Jon Abara')
  await go(page, '/inbox')
  await page.getByRole('button', { name: new RegExp(`${TITLE} Ines Duarte suggests`) }).click()
  // The demo week has an item about the same thing, which the button to the review says.
  await page.getByRole('button', { name: /^(Review|Compare with what's published)$/ }).click()
  await expect(page.getByRole('region', { name: 'Its dates' })).toContainText(
    'This says September, but its dates start on 23 October.',
  )
})

for (const { name, width, height } of [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the line passes axe and fits at ${name}, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: theme })
      await write(page)
      await expect(says(page)).toHaveText(SAYS)
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(results.violations.map((v) => `${v.impact}: ${v.id}`)).toEqual([])
      // All of it is on the page: nothing is cut off or runs out at the side.
      const box = (await says(page).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    })
  }
}
