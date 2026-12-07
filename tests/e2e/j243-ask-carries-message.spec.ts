import type { Page } from '@playwright/test'
import { expect, go, test } from './go.ts'

/*
  J243, Ask's Write context carries what the person wrote. A message to Ask that says what is
  happening, then asks for it to be written down ("Orders are currently not being processed due to
  a vendor issue. lets create context around that", ?example=loop-help-write-said, as the service
  answered it on the demo week), opens the editor with that sentence waiting in writing help's box:
  the request left out, nothing of it in the address, and nothing sent until the person says it.
  Saying it fills the draft in, for them to check. With no model, Draft from text's box holds it the
  same way. A question (?example=loop-help-write) carries nothing, and the box starts empty. The
  words are kept in the browser's memory for the page: opened again, the box is empty.
*/

const SAID = 'Orders are currently not being processed due to a vendor issue.'

const dock = (page: Page) => page.getByRole('region', { name: 'Writing help', exact: true })
const box = (page: Page) =>
  dock(page).getByRole('textbox', { name: 'Say something to writing help' })
const title = (page: Page) => page.getByRole('textbox', { name: 'Title' })

/** Write context under the answer of the example, pressed as a person presses it. */
async function writeContext(page: Page, example: string, also = '') {
  await go(page, `/ask?example=${example}${also}`)
  const write = page
    .getByRole('log')
    .locator('[data-actions]')
    .getByRole('button', { name: 'Write context', exact: true })
  await expect(write).toBeVisible({ timeout: 20_000 })
  await write.click()
  await expect(page).toHaveURL(/\/context\/new\?/)
}

for (const theme of ['light', 'dark'] as const)
  test(`${theme}: what the person wrote waits in writing help's box, and fills the draft once said`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await writeContext(page, 'loop-help-write-said', `&theme=${theme}`)
    // The address names what it is about, never the person's words.
    await expect(page).toHaveURL('/context/new?from=ask&about=Orders&kind=note&dock=write')
    await expect(
      dock(page).getByText('From Ask: nothing is published about Orders yet.'),
    ).toBeVisible()
    await expect(box(page)).toHaveValue(SAID)
    await expect(box(page)).toBeFocused()
    // Nothing is sent for them: the draft is empty until they say it.
    await expect(title(page)).toHaveValue('')
    await expect(dock(page).getByRole('log')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(dock(page).getByRole('status')).toHaveText('Writing help is done.')
    await expect(dock(page).getByRole('log')).toContainText(SAID)
    await expect(title(page)).not.toHaveValue('')
    await expect(box(page)).toHaveValue('')
    await expect(page.getByRole('button', { name: 'Publish' })).toBeVisible()
  })

test('with no model, Draft from text holds the words the same way', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await writeContext(page, 'loop-help-write-said', '&model=none')
  const rule = page
    .getByRole('region', { name: 'Draft from text', exact: true })
    .getByRole('textbox', { name: 'Paste or say what happened' })
  await expect(rule).toHaveValue(SAID)
  await expect(title(page)).toHaveValue('')
  await rule.press('Enter')
  await expect(title(page)).not.toHaveValue('')
})

test('a question carries nothing, and the words go no further than the page they opened', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await writeContext(page, 'loop-help-write')
  await expect(page).toHaveURL('/context/new?dock=write')
  await expect(box(page)).toBeVisible()
  await expect(box(page)).toHaveValue('')

  await writeContext(page, 'loop-help-write-said')
  await expect(box(page)).toHaveValue(SAID)
  // Opened again, the page has no words of the person's: they were kept for the visit only.
  await page.reload()
  await expect(box(page)).toBeVisible()
  await expect(box(page)).toHaveValue('')
  // Nor does the next new item, opened from Context.
  await go(page, '/context/new')
  await expect(box(page)).toHaveValue('')
})
