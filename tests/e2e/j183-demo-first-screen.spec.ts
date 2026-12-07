import type { Page } from '@playwright/test'
import { expect, go, signInAs, test } from './go.ts'
import { PRODUCT } from '../../src/web/lib/brand.ts'

// J183: the demo's first screen says what it is and gives a first thing to try. On the Inbox and
// on Ask, under the header, one line says this is a demo, that Larchwood Outdoor is invented and
// where to start; it closes with a press, and a reload remembers that in this browser, on both
// pages. Ask offers no questions to try of its own: the note names the first, and the page stays
// short enough that a laptop shows Connect your AI without a scroll. An install with its own data
// shows no note. At 1440 and 390.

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

    test('Ask offers no questions to try of its own', async ({ page }) => {
      await go(page, '/ask?site=demo')
      await expect(note(page)).toBeVisible()
      await expect(page.getByRole('region', { name: 'Asked this week' })).toBeVisible()
      await expect(page.getByRole('group', { name: 'Questions to try' })).toHaveCount(0)
    })

    test('an install with its own data shows no note', async ({ page }) => {
      await go(page, '/inbox')
      await expect(page.getByRole('heading', { name: 'Inbox', exact: true })).toBeVisible()
      await expect(note(page)).toHaveCount(0)
      await go(page, '/ask')
      await expect(page.getByRole('heading', { name: 'What do you want to know' })).toBeVisible()
      await expect(note(page)).toHaveCount(0)
    })
  })

test.describe('a laptop', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("shows Connect your AI on the demo's Ask without a scroll", async ({ page }) => {
    // The demo first, then Tomas Eriksen, who has no agent of his own, so the line is his to see.
    await go(page, '/inbox?site=demo')
    await signInAs(page, 'Tomas Eriksen')
    await go(page, '/ask')
    await expect(note(page)).toBeVisible()
    await expect(page.getByRole('region', { name: 'Asked this week' })).toBeVisible()
    const bar = page.getByRole('region', { name: 'Connect your AI' })
    await expect(bar).toBeVisible()
    const box = (await bar.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(900)
  })
})
