import type { Page } from '@playwright/test'
import { expect, go, newContext, onMockOnly, test } from './go.ts'

// J204, Try it, for real: beside the editor, Try it reads the words being written as the review
// does, with no model. What agents get today and after the draft is published, how many questions
// agents asked this week would get it, and the saved questions it touches. It says what agents are
// handed, never what an agent will write from it; it follows the words as they change, asks a
// question in words, and keeps nothing.

const tryIt = (page: Page) => page.getByRole('region', { name: 'Try it' })
const today = (page: Page) => tryIt(page).getByRole('region', { name: 'Agents get today' })
const after = (page: Page) => tryIt(page).getByRole('region', { name: 'After you publish' })
const HANDED = 'This is what agents are handed. Each agent still writes its own reply from it.'

/** Writes at the start of the first paragraph, the words agents read first. */
async function lead(page: Page, words: string) {
  await page
    .getByRole('textbox', { name: 'What agents should know' })
    .locator('p')
    .first()
    .click({ position: { x: 1, y: 4 } })
  await page.keyboard.insertText(words)
}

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

async function openTryIt(page: Page) {
  await page.getByRole('button', { name: 'Try it', pressed: false }).click()
  await expect(tryIt(page)).toBeVisible()
}

test('a new item for a topic with nothing written: agents get it only after it is published', async ({
  page,
}) => {
  await newContext(page)
  await openTryIt(page)
  await expect(tryIt(page)).toContainText('Nothing to try yet')
  await page
    .getByRole('textbox', { name: 'Title' })
    .fill('Card payments in Spain failed in October')
  await page.getByRole('textbox', { name: 'What agents should know' }).click()
  await page.keyboard.insertText('Card payments failed for most webshop orders in Spain.')
  await pick(page, 'Orders', /^Orders/)
  await pick(page, 'Spain', /Spain/)
  await expect(tryIt(page)).toContainText('Agents asking about Orders in Spain')
  await expect(today(page)).not.toContainText('Card payments failed')
  await expect(after(page)).toContainText('Card payments in Spain failed in October (this draft)')
  await expect(after(page)).toContainText('Card payments failed for most webshop orders in Spain.')
  await expect(after(page)).not.toContainText('Checked')
  await expect(tryIt(page)).toContainText(/\d+ questions? agents asked this week would get this/)
  await onMockOnly('demo week', async () => {
    await expect(today(page)).toContainText('Not found')
    await expect(after(page)).toContainText('Based on this draft')
  })
  // It never says what an agent will write: only what agents are handed.
  await expect(tryIt(page)).toContainText(HANDED)

  // Try it follows the words agents read first as they are written.
  await lead(page, 'Only webshop orders were hit. ')
  await expect(after(page)).toContainText('Only webshop orders were hit.')
  await expect(today(page)).not.toContainText('Only webshop orders were hit.')

  // A question in words, then back to the draft's own topic.
  const ask = tryIt(page).getByRole('textbox', { name: 'Ask another question' })
  await ask.fill('What should I know about orders in Spain?')
  await ask.press('Enter')
  await expect(tryIt(page)).toContainText('“What should I know about orders in Spain?”')
  await expect(after(page)).toContainText('(this draft)')
  await expect(ask).toHaveValue('')
  await tryIt(page).getByRole('button', { name: 'Back to its own topic' }).click()
  await expect(tryIt(page)).toContainText('Agents asking about Orders in Spain')

  // Pressed again, the toggle goes back to writing; nothing was published.
  await page.getByRole('button', { name: 'Try it', pressed: true }).click()
  await expect(tryIt(page)).toHaveCount(0)
  await expect(page.getByText('Not published yet')).toBeVisible()
})

test('a change to a published item: the same answer until the words change, and the saved questions it moves', async ({
  page,
}) => {
  await go(page, '/context/itm_norway_stop/edit')
  await openTryIt(page)
  await expect(tryIt(page)).toContainText('Agents asking about Orders in Norway')
  await expect(today(page)).toContainText('Online sales to Norway stopped on 4 August 2026')
  await onMockOnly('demo week', async () => {
    await expect(today(page)).toContainText('Checked')
  })
  await expect(tryIt(page)).toContainText('Same answer before and after.')
  await onMockOnly('saved questions of the demo', async () => {
    await expect(tryIt(page)).toContainText('Saved questions. 6 of 6 still answer the same.')
  })

  await lead(page, 'Since 4 August 2026 nothing can be sold online in Norway. ')
  await expect(after(page)).toContainText('Since 4 August 2026 nothing can be sold online')
  await expect(tryIt(page)).not.toContainText('Same answer before and after.')
  await onMockOnly('saved questions of the demo', async () => {
    await expect(tryIt(page)).toContainText(/Saved questions\. \d of 6 still answers? the same\./)
    // Its name says Hide once open, so the row is held by its place.
    const moved = tryIt(page).locator('button[aria-expanded]').first()
    await expect(moved).toContainText('Before and now')
    await moved.click()
    await expect(moved).toHaveAttribute('aria-expanded', 'true')
    await expect(moved).toContainText('Hide')
    await expect(tryIt(page).getByRole('link', { name: 'Open in Quality' })).toHaveAttribute(
      'href',
      '/observability/quality',
    )
  })
})

test('with nothing written, Try it says what it needs', async ({ page }) => {
  await go(page, '/context/new?dock=try.editor')
  await expect(tryIt(page)).toContainText('Nothing to try yet')
  await expect(tryIt(page)).toContainText(
    'Write what agents should know and choose what it applies to.',
  )
})
