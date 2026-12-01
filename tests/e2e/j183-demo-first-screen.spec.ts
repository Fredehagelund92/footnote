import type { Page } from '@playwright/test'
import { expect, go, test } from './go.ts'
import { PRODUCT } from '../../src/web/lib/brand.ts'

// J183: the demo's first screen says what it is and gives a first thing to try. On the Inbox and
// on Ask, under the header, one line says this is a demo, that Larchwood Outdoor is invented and
// where to start; it closes with a press, and a reload remembers that in this browser, on both
// pages. On Ask, under the badges line, two questions to try: one with an answer and one nobody
// wrote about. A press on one asks it, as typing would. An install with its own data shows
// neither. At 1440 and 390.

const note = (page: Page) => page.locator('[data-demo-note]')

for (const { name, viewport } of [
  { name: '1440', viewport: { width: 1440, height: 900 } },
  { name: '390', viewport: { width: 390, height: 844 } },
] as const)
  test.describe(name, () => {
    test.use({ viewport })

    test('the Inbox and Ask say it is a demo with invented data, and a press closes it for good', async ({
      page,
    }) => {
      await go(page, '/inbox?site=demo')
      await expect(note(page)).toContainText(
        `This is the ${PRODUCT} demo. Larchwood Outdoor is an invented company, so every name and number here is made up. Start with Ask: try How did orders in Norway change in October 2026?`,
      )
      await go(page, '/ask?site=demo')
      await expect(note(page)).toBeVisible()
      await note(page).getByRole('button', { name: 'Close this note' }).click()
      await expect(note(page)).toHaveCount(0)

      // Remembered in this browser: a reload, and the other page, stay without it.
      await go(page, '/ask?site=demo')
      await expect(page.getByRole('heading', { name: 'What do you want to know' })).toBeVisible()
      await expect(note(page)).toHaveCount(0)
      await go(page, '/inbox?site=demo')
      await expect(page.getByRole('heading', { name: 'Inbox', exact: true })).toBeVisible()
      await expect(note(page)).toHaveCount(0)
    })

    test('Ask offers two questions to try, and a press asks one', async ({ page }) => {
      await go(page, '/ask?site=demo')
      const chips = page.getByRole('group', { name: 'Questions to try' })
      await expect(chips.getByRole('button')).toHaveText([
        'Try: How did orders in Norway change in October 2026?',
        'Then try one nobody wrote about: Why did returns in Sweden jump in March 2023?',
      ])
      await chips.getByRole('button', { name: /^Then try one nobody wrote about/ }).click()
      const log = page.getByRole('log')
      await expect(log).toContainText('Why did returns in Sweden jump in March 2023?')
      await expect(log.getByText('Not found', { exact: true })).toBeVisible({ timeout: 20_000 })
      // Once asked, the chips are not under the answer.
      await expect(chips).toHaveCount(0)
    })

    test('an install with its own data shows neither the note nor the questions', async ({
      page,
    }) => {
      await go(page, '/inbox')
      await expect(page.getByRole('heading', { name: 'Inbox', exact: true })).toBeVisible()
      await expect(note(page)).toHaveCount(0)
      await go(page, '/ask')
      await expect(page.getByRole('heading', { name: 'What do you want to know' })).toBeVisible()
      await expect(note(page)).toHaveCount(0)
      await expect(page.getByRole('group', { name: 'Questions to try' })).toHaveCount(0)
    })
  })
