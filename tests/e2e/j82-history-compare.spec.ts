import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, go, onMockOnly, test } from './go.ts'

async function axe(page: Page) {
  // A fold opening and a theme changing are still moving: axe reads the colours and boxes at rest.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return results.violations.map(
    (violation) =>
      `${violation.impact}: ${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join(', ')})`,
  )
}

// J82, History shows a version as agents read it (the Notion way): pressing a row of an item's
// history opens a window with the whole item at that version, drawn as its page draws it, and the
// versions beside it. A check opens the version it confirmed. A line on top says when agents read
// it; Show changes marks what the version changed; the arrow keys move through the versions; an
// owner restores an earlier one as a draft; Escape gives the focus back to the row. On a phone the
// window is the whole screen, with Earlier and Later.

/** The rows of the item's history, the closed row opened first when the history is long. */
async function historyRows(page: Page) {
  const fold = page.getByRole('button', { name: /^\d+ changes?/ })
  const rows = page.getByRole('region', { name: /\w+ \d{4}$/ }).getByRole('button')
  await expect(fold.or(rows.first())).toBeVisible()
  if (await fold.count()) await fold.click()
  return rows
}

test('a version opens as agents read it, beside the versions, and the arrow keys move', async ({
  page,
}) => {
  await go(page, '/context/itm_norway_stop')
  const rows = await historyRows(page)
  const newest = await rows.first().textContent()
  await rows.first().click()
  const window = page.getByRole('dialog')
  await expect(window.getByRole('heading', { name: /^Version \d+ of \d+/ })).toBeVisible()
  await expect(window.getByRole('navigation', { name: 'Versions' })).toBeVisible()
  await expect(window.getByText(/^Agents read this (now, since|from) /)).toBeVisible()
  // The Fields table and the Text card are the review's, not History's.
  await expect(window.getByRole('region', { name: 'Fields' })).toHaveCount(0)

  await onMockOnly('the demo history of the Norway item', async () => {
    // The newest row is a check: it opens the version it confirmed, the one agents get now.
    expect(newest).toContain('Jon checked it: still true')
    await expect(window.getByRole('heading', { name: /^Version 5 of 5/ })).toContainText(
      'What agents get now',
    )
    await expect(
      window.getByText('Agents read this now, since 1 Oct 2026.', { exact: false }),
    ).toBeVisible()
    const versions = window.getByRole('navigation', { name: 'Versions' }).getByRole('button')
    await expect(versions).toHaveCount(5)
    await expect(versions.first()).toBeFocused()
    await expect(versions.first()).toHaveAttribute('aria-current', 'true')
    await expect(window.getByText('Checked by Jon, 3 Oct')).toBeVisible()
    // The one agents get now has nothing to restore.
    await expect(window.getByRole('button', { name: 'Restore as a draft' })).toHaveCount(0)

    // Down: version 4 published Ella's suggestion, which ended the first sentence with a full stop.
    await page.keyboard.press('ArrowDown')
    await expect(window.getByRole('heading', { name: /^Version 4 of 5/ })).toBeVisible()
    await expect(versions.nth(1)).toBeFocused()
    await expect(window).toContainText('From a suggestion by Ella Voss.')
    await expect(window).toContainText(
      'Agents read this from 20 Sept 2026 until 1 Oct 2026. Marked: what this version changed.',
    )
    const doc = window.locator('[data-slot="item-document"]')
    await expect(doc.locator('ins')).toHaveText(['[added: .]'])
    await expect(doc.locator('del')).toHaveCount(0)
    const marks = window.getByRole('switch', { name: 'Show changes' })
    await expect(marks).toBeChecked()
    await marks.click()
    await expect(doc.locator('ins')).toHaveCount(0)
    await expect(window).not.toContainText('Marked: what this version changed.')
    await marks.click()

    // Down again: version 3 changed the link; up comes back.
    await versions.nth(1).focus()
    await page.keyboard.press('ArrowDown')
    await expect(window.getByRole('heading', { name: /^Version 3 of 5/ })).toBeVisible()
    await expect(doc.locator('ins')).toHaveText(['[added: 2026-08-04]'])
    await expect(doc.locator('del')).toHaveText(['[removed: old]'])
    await page.keyboard.press('ArrowUp')
    await expect(window.getByRole('heading', { name: /^Version 4 of 5/ })).toBeVisible()

    // The first version has nothing to mark: it says it was new.
    await page.keyboard.press('End')
    await expect(window.getByRole('heading', { name: /^Version 1 of 5/ })).toBeVisible()
    await expect(window).toContainText('The first version: everything here was new.')
    await expect(window.getByRole('switch', { name: 'Show changes' })).toHaveCount(0)
    expect(await axe(page)).toEqual([])

    // Escape gives the focus back to the row pressed.
    await page.keyboard.press('Escape')
    await expect(window).toHaveCount(0)
    await expect(rows.first()).toBeFocused()

    // An owner restores an earlier version as a draft.
    await rows.nth(3).click()
    await expect(window.getByRole('heading', { name: /^Version 3 of 5/ })).toBeVisible()
    await window.getByRole('button', { name: 'Restore as a draft' }).click()
    await expect(page.getByText('Version 3 restored as a draft')).toBeVisible()
  })
})

test('the window in dark, and on a phone with Earlier and Later', async ({ page }) => {
  await onMockOnly('the demo history of the Norway item', async () => {
    await go(page, '/context/itm_norway_stop?theme=dark')
    const rows = await historyRows(page)
    await rows.nth(2).click()
    const window = page.getByRole('dialog')
    await expect(window.getByRole('heading', { name: /^Version 4 of 5/ })).toBeVisible()
    expect(await axe(page)).toEqual([])
    await page.keyboard.press('Escape')

    await page.setViewportSize({ width: 390, height: 844 })
    await go(page, '/context/itm_norway_stop')
    const phoneRows = await historyRows(page)
    await phoneRows.nth(1).click()
    await expect(window.getByRole('heading', { name: /^Version 5 of 5/ })).toBeVisible()
    // The whole screen: no list beside it, Earlier and Later at the bottom.
    await expect(window.getByRole('navigation', { name: 'Versions' })).toHaveCount(0)
    expect(await window.evaluate((el) => el.getBoundingClientRect().width)).toBe(390)
    const later = window.getByRole('button', { name: 'Later' })
    await expect(later).toBeDisabled()
    await window.getByRole('button', { name: 'Earlier' }).click()
    await expect(window.getByRole('heading', { name: /^Version 4 of 5/ })).toBeVisible()
    await expect(later).toBeEnabled()
    await later.click()
    await expect(window.getByRole('heading', { name: /^Version 5 of 5/ })).toBeVisible()
    expect(await axe(page)).toEqual([])
    await window.getByRole('button', { name: 'Back to the item' }).click()
    await expect(window).toHaveCount(0)
    await expect(phoneRows.nth(1)).toBeFocused()
  })
})

test('a long history is a closed row, a short one is the rail, and the version agents get says so', async ({
  page,
}) => {
  await onMockOnly('the demo histories of two items', async () => {
    // 60 changes: the faces, the count and the last change in a closed row; nothing else yet.
    await go(page, '/context/itm_gift_card_only')
    const fold = page.getByRole('button', { name: /^60 changes/ })
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await expect(fold).toHaveAccessibleName('60 changes Last checked by Sofia Brandt, 2 Oct')
    const rows = page.getByRole('region', { name: /\w+ \d{4}$/ }).getByRole('button')
    await expect(rows).toHaveCount(0)

    // Opened: the newest five, two months named, Show earlier for the rest, and one row marked.
    await fold.click()
    await expect(rows).toHaveCount(5)
    await expect(page.getByRole('heading', { level: 3, name: /^\w+ \d{4}$/ })).toHaveCount(2)
    await expect(page.getByText('What agents get now')).toHaveCount(1)
    // A check is one line, and never what agents get: it confirmed the version before it.
    await expect(rows.first()).toHaveText(
      /^Sofia checked it: still true2 OctFriday, 2 October 2026$/,
    )
    await expect(rows.filter({ hasText: 'What agents get now' })).not.toContainText('checked it')
    await page.getByRole('button', { name: /^Show 10 earlier/ }).click()
    await expect(rows).toHaveCount(15)
    expect(await axe(page)).toEqual([])

    // Four changes: no closed row, and no month named while every row is in one.
    await go(page, '/context/itm_0tmqp7o1')
    await expect(page.getByRole('button', { name: /^\d+ changes?/ })).toHaveCount(0)
    await expect(rows).toHaveCount(4)
    await expect(page.getByRole('heading', { level: 3, name: /^\w+ \d{4}$/ })).toHaveCount(0)
    await expect(rows.first()).toContainText('Sofia checked it: still true')
    await expect(rows.first()).not.toContainText('What agents get now')
    await expect(page.getByText('What agents get now')).toHaveCount(1)
    expect(await axe(page)).toEqual([])
    await go(page, '/context/itm_0tmqp7o1?theme=dark')
    await expect(rows).toHaveCount(4)
    expect(await axe(page)).toEqual([])
  })
})
