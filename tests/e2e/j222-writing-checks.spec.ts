import type { Page } from '@playwright/test'
import { expect, go, newContext, test } from './go.ts'

// J222, writing checks: beside the editor, Before agents read it reads the words as they are
// written, by rule and with no model, against the meanings in Definitions and the values the
// workspace knows. Its count sits at the editor's foot. Pressing a check lights the words it means;
// one adds a value to Applies to, one goes to When. They advise, and Publish never waits on them.

const TEXT =
  'Orders is the value of orders customers completed and paid for, in euros. It went up recently when Spain moved to a new payment provider. For now, refunds are counted late.'

const lit = (page: Page) => page.locator('[data-lit]')
const check = (page: Page, name: RegExp) => page.getByRole('button', { name })

/** Picks a metric or a value in Applies to, as a person does. */
async function pick(page: Page, words: string, name: RegExp) {
  await page.getByRole('button', { name: /^Applies to/ }).click()
  await page.getByRole('combobox', { name: 'Search Applies to' }).fill(words)
  await page
    .getByRole('listbox', { name: 'Applies to' })
    .getByRole('option', { name })
    .first()
    .click()
  await page.keyboard.press('Escape')
}

test('a new item: the checks light what they mean, and Publish never waits on them', async ({
  page,
}) => {
  await newContext(page)
  // Nothing written, nothing to look at.
  await expect(page.getByRole('button', { name: /to look at$/ })).toHaveCount(0)
  await page.getByRole('textbox', { name: 'Title' }).fill('Refunds in Spain are counted late')
  await page.getByRole('textbox', { name: 'What agents should know' }).click()
  await page.keyboard.insertText(TEXT)
  await pick(page, 'Orders', /^Orders/)

  // The foot says how many are worth a look, and opens them.
  await page.getByRole('button', { name: 'Before agents read it: 4 to look at' }).click()
  const definition = check(page, /Reads like a definition/)
  await expect(definition).toBeFocused()
  await expect(definition).toHaveAccessibleName(/repeats what Orders means in/)
  await expect(page.getByText('First sentence fits what agents read first')).toBeVisible()
  await expect(page.getByText(/can't tell you it is true/)).toBeVisible()

  // Pressing a check lights the words it means; another moves the light; pressed again, it goes.
  await definition.click()
  await expect(definition).toHaveAttribute('aria-pressed', 'true')
  await expect(lit(page)).toHaveText([
    'Orders is the value of orders customers completed and paid for, in euros.',
  ])
  const time = check(page, /“Recently” has no date/)
  await time.click()
  await expect(lit(page)).toHaveText(['recently'])
  await expect(definition).toHaveAttribute('aria-pressed', 'false')
  await time.click()
  await expect(lit(page)).toHaveCount(0)
  await check(page, /No date to check it again/).click()
  await expect(lit(page)).toHaveText(['For now'])

  // A value the text names goes into Applies to in one press.
  await check(page, /Names Spain, but Applies to doesn’t/).click()
  await expect(lit(page)).toHaveText(['Spain'])
  await page.getByRole('button', { name: 'Add Spain to Applies to' }).click()
  await expect(
    page.getByRole('button', { name: 'Remove Market: Spain', exact: true }),
  ).toBeVisible()
  await expect(page.getByText('Applies to has every value it names')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Before agents read it: 3 to look at' }),
  ).toBeVisible()

  // A check about time goes to When; a date there settles the vague word.
  await page.getByRole('button', { name: 'Set When', exact: true }).first().click()
  const when = page.getByRole('button', { name: /^When/ })
  await expect(when).toBeFocused()
  await when.click()
  await page.getByRole('radio', { name: 'From a date' }).click()
  await page.getByRole('textbox', { name: 'Type a date' }).fill('3 November 2026')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('Its time words have a date')).toBeVisible()

  // With checks still worth a look, Publish goes once what the service needs is there.
  await page.getByRole('button', { name: /Add a source/ }).click()
  await page.locator('#fact-source').fill('https://reports.example/refunds')
  await page.locator('#fact-quote').fill('Refunds in Spain are booked a day late.')
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('button', { name: 'Before agents read it: 2 to look at' }),
  ).toBeVisible()
  const publish = page.getByRole('button', { name: 'Publish', exact: true })
  await expect(publish).not.toHaveAttribute('aria-disabled', 'true')
  await publish.click()
  await expect(page).toHaveURL(/\/context\/(?!new)[^/?]+$/)
})

test('a change to a published item says when it is checked again', async ({ page }) => {
  await go(page, '/context/itm_norway_stop/edit')
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeVisible()
  // Nothing in it is worth a look, so the foot says nothing.
  await expect(page.getByRole('button', { name: /to look at$/ })).toHaveCount(0)
  // The side panel opens by itself only for an overlap; else from the More menu.
  if (!(await page.getByRole('complementary', { name: 'What agents get' }).isVisible())) {
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Show what agents get' }).click()
  }
  await expect(page.getByText(/^Checked again on \d{1,2} \w{3} \d{4}$/)).toBeVisible()
  await expect(page.getByText('Says more than a definition')).toBeVisible()

  // Words that say it will pass, with no last day: worth knowing, never in the way.
  await page.getByRole('textbox', { name: 'What agents should know' }).locator('p').last().click()
  await page.keyboard.press('End')
  await page.keyboard.insertText(' This holds for now.')
  await expect(
    page.getByRole('button', { name: 'Before agents read it: 1 to look at' }),
  ).toBeVisible()
  await expect(check(page, /No date to check it again/)).toHaveAccessibleName(
    /If not, its owner checks it again on \d{1,2} \w{3} \d{4}\./,
  )
})
