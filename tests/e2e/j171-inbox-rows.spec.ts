import { card, expect, go, mode, onMockOnly, test } from './go.ts'

// J171: the Inbox at a size people can read. A card is one 36 px line on a wide list and folds
// under a finger; a long group shows its first six and a Show more, and J walks past the six
// without it; after a decision the next card comes from the list on screen, so a search keeps
// the walk among its results.

const rows = '[data-row-open]'
const showMore = /^Show \d+ more/

test('a card is one 36 px line on a wide list', async ({ page }) => {
  await go(page, '/inbox')
  await expect(page.locator(rows).first()).toBeVisible()
  const heights = await page
    .locator(rows)
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
  expect(new Set(heights)).toEqual(new Set([36]))
})

test('a long group shows six, then Show more, and J goes past the six', async ({ page }) => {
  await go(page, '/inbox')
  await expect(page.locator(rows).first()).toBeVisible()
  const more = page.getByRole('button', { name: showMore }).first()
  if (mode === 'http' && !(await more.count())) {
    test.info().annotations.push({ type: 'skipped step', description: 'No group over six' })
    return
  }
  await expect(more).toBeVisible()
  // The last card drawn before the Show more: J from it draws the next and moves the focus there.
  const sixth = more
    .locator('xpath=ancestor::li[1]/preceding-sibling::li[@data-row][1]')
    .locator(rows)
  const before = await page.locator(rows).count()
  const id = await sixth.getAttribute('data-row-open')
  await sixth.click()
  await expect(sixth).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('j')
  await expect(page.locator(rows)).toHaveCount(before + 1)
  const seventh = page.locator(`${rows}:focus`)
  await expect(seventh).toHaveAttribute('aria-current', 'true')
  expect(await seventh.getAttribute('data-row-open')).not.toBe(id)
  // Show more draws the rest of the group, up to ten at a time.
  const shown = await page.locator(rows).count()
  const label = (await page.getByRole('button', { name: showMore }).first().innerText()).trim()
  const next = Number(/^Show (\d+) more/.exec(label)![1])
  await page.getByRole('button', { name: showMore }).first().click()
  await expect(page.locator(rows)).toHaveCount(shown + next)
})

test('after a decision the next card is one the search shows', async ({ page }) => {
  await onMockOnly('search words', async () => {
    await go(page, '/inbox')
    await page.getByRole('textbox', { name: 'Search the Inbox' }).fill('check date')
    // Jon is an admin: the checks of every domain are his, Marketing's too.
    await expect(page.locator(rows)).toHaveCount(3)
    await page.locator(`[data-row-open="${card('check-italy')}"]`).click()
    await page.locator('button[data-primary]').click()
    // Nothing below it: the first above, not the mention at the top of Needs me, which the search leaves out.
    await expect(page).toHaveURL(new RegExp(`card=${card('look-sales')}`))
    await expect(page.locator(rows)).toHaveCount(2)
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('a card folds under its title, a finger high', async ({ page }) => {
    await go(page, '/inbox')
    await expect(page.locator(rows).first()).toBeVisible()
    const heights = await page
      .locator(rows)
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
    for (const h of heights) {
      expect(h).toBeGreaterThanOrEqual(44)
      // A title and who it is from, two lines each at most.
      expect(h).toBeLessThanOrEqual(92)
    }
  })
})
