import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { expect, go, test } from './go.ts'

// J242, a big dimension's values, search first (the big values scout, way A, slices 1 and 2):
// Campaign has 2,400 values, which the browser never reads whole. Its page opens on a search field
// and the values context names, then one line for the rest, with Browse A to Z, 50 at a time and
// Show 50 more. Words find values as Applies to finds them, the matched words in bold, and the
// count is said once typing rests; the arrows go from the field into the rows and back. A search
// that finds nothing offers the words a near miss meant, and to add what was typed. On a phone the
// tag icon stays beside a long name, and nothing scrolls sideways.

const rowsOf = (values: Locator) =>
  values.locator('tr[data-value]').evaluateAll((rows) => rows.map((r) => r.dataset.value))

/** What the focus is on: a row's key or a field's name. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement as HTMLElement | null
    return at?.dataset.stop ?? at?.getAttribute('aria-label') ?? ''
  })

async function violations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return results.violations.map(
    (v) => `${v.impact}: ${v.id} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  )
}

test('a big dimension opens on its search, with what context names, and pages the rest A to Z', async ({
  page,
}) => {
  await go(page, '/definitions?show=dimensions&dock=def.Campaign')
  const values = page.getByRole('region', { name: /^Values/ })
  await expect(values.getByRole('heading', { name: 'Values 2,400' })).toBeVisible()
  const field = values.getByRole('textbox', { name: 'Search the values of Campaign' })
  await expect(field).toHaveAttribute('placeholder', 'Search 2,400 values by name or code')
  // The rest is one line, never the whole list.
  const rest = values.getByText(/^[\d,]+ more values? (is|are) not named by any context item yet\./)
  await expect(rest).toBeVisible()
  const left = Number((await rest.innerText()).match(/^[\d,]+/)![0].replace(/,/g, ''))
  expect(left).toBeGreaterThan(2000)
  expect((await rowsOf(values)).length).toBeLessThan(60)

  await values.getByRole('button', { name: 'Browse A to Z' }).click()
  await expect(
    values.getByRole('rowheader', {
      name: `Not named yet, A to Z ${left.toLocaleString('en-GB')}`,
    }),
  ).toBeVisible()
  // The focus goes on to the first value it lists, and End reaches the row that shows more.
  await expect.poll(() => focused(page)).toBe('val:campaign/canada_autumn_gear_up_2023_display')
  // A to Z from the first.
  const drawn = await rowsOf(values)
  const browsed = drawn.slice(drawn.indexOf('Canada Autumn Gear Up 2023 Display'))
  expect(browsed.length).toBeGreaterThan(10)
  expect(browsed).toEqual(browsed.toSorted((a, b) => a!.localeCompare(b!, 'en')))
  await page.keyboard.press('End')
  const more = values.getByRole('button', { name: /^Show 50 more/ })
  await expect(more).toContainText(`${(left - 50).toLocaleString('en-GB')} left`)
  await more.click()
  await expect(more).toContainText(`${(left - 100).toLocaleString('en-GB')} left`)
})

test('words find values as Applies to does, in bold, and the arrows go from the field to the rows', async ({
  page,
}) => {
  await go(page, '/definitions/Campaign')
  const values = page.getByRole('region', { name: /^Values/ })
  const field = values.getByRole('textbox', { name: 'Search the values of Campaign' })
  await expect(field).toBeVisible()
  // "/" goes to the field.
  await page.locator('body').press('/')
  await expect(field).toBeFocused()
  await page.keyboard.type('norway black 2025')
  await expect
    .poll(() => rowsOf(values))
    .toEqual([
      'Norway Black Friday 2025 Display',
      'Norway Black Friday 2025 Email',
      'Norway Black Friday 2025 Search',
      'Norway Black Friday 2025 Social',
      'Norway Black Friday 2025 Video',
    ])
  await expect(values.getByText('5 values match')).toBeAttached()
  await expect(values.locator('tr[data-value="Norway Black Friday 2025 Email"] mark')).toHaveText([
    'Norway',
    'Black',
    '2025',
  ])

  // Down from the field into the rows, End and Home, and Up from the first back to the field.
  await field.press('ArrowDown')
  await expect.poll(() => focused(page)).toBe('val:campaign/norway_black_friday_2025_display')
  await page.keyboard.press('End')
  await expect.poll(() => focused(page)).toBe('val:campaign/norway_black_friday_2025_video')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowUp')
  await expect(field).toBeFocused()
  // Typing on the rows goes back to the field.
  await field.press('ArrowDown')
  await page.keyboard.type(' e')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('norway black 2025 e')
  await expect.poll(() => rowsOf(values)).toEqual(['Norway Black Friday 2025 Email'])
  // Escape clears the words, then leaves the field.
  await field.press('Escape')
  await expect(field).toHaveValue('')
  await expect(values.getByRole('button', { name: 'Browse A to Z' })).toBeVisible()
})

test('a search that finds nothing offers the words meant, and adds what was typed', async ({
  page,
}) => {
  await go(page, '/definitions/Campaign')
  const values = page.getByRole('region', { name: /^Values/ })
  const field = values.getByRole('textbox', { name: 'Search the values of Campaign' })
  await field.fill('norwy black')
  await expect(values.getByText('No value of Campaign matches “norwy black”.')).toBeVisible()
  await expect(values.getByText('No value matches', { exact: true })).toBeAttached()
  await expect(values).toContainText('Did you mean Norway Black? 20 values')
  await values.getByRole('button', { name: 'Norway Black' }).click()
  await expect(field).toHaveValue('Norway Black')
  await expect(values.getByText('20 values match')).toBeAttached()

  await field.fill('Lofoten Winter 2026 Email')
  await values.getByRole('button', { name: 'Add “Lofoten Winter 2026 Email”' }).click()
  const form = values.getByRole('form', { name: 'Add a value' })
  await expect(form.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
    'Lofoten Winter 2026 Email',
  )
  // A word another value has is said at the word: the service holds the 2,400.
  await form
    .getByRole('textbox', { name: 'Name', exact: true })
    .fill('norway black friday 2025 email')
  await expect(form).toContainText('Campaign has Norway Black Friday 2025 Email already.')
})

test('a value elsewhere opens its dimension found and lit, by another name too', async ({
  page,
}) => {
  await go(page, '/definitions?show=dimensions&dock=def.Market&value=Norway')
  const values = page.getByRole('region', { name: /^Values/ })
  await expect(values.getByRole('textbox', { name: 'Search the values of Market' })).toHaveValue(
    'Norway',
  )
  await expect(values.locator('tr[data-value="Norway"]')).toHaveAttribute('aria-current', 'true')
  await values.getByRole('textbox', { name: 'Search the values of Market' }).fill('norge')
  await expect.poll(() => rowsOf(values)).toEqual(['Norway'])
  // Found by another name, the name is shown in bold where it is.
  await expect(values.locator('tr[data-value="Norway"] mark').first()).toHaveText('Norge')
})

test('on a phone the tag icon stays beside a long name, and nothing scrolls sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await go(page, '/definitions/Campaign')
  const values = page.getByRole('region', { name: /^Values/ })
  const field = values.getByRole('textbox', { name: 'Search the values of Campaign' })
  // 16 px words: a phone does not zoom in on the field.
  await expect(field).toHaveCSS('font-size', '16px')
  await field.fill('united kingdom festival 2026 display')
  const row = values.locator('tr[data-value="United Kingdom Festival Season 2026 Display"]')
  await expect(row).toBeVisible()
  const [icon, name] = await Promise.all([
    row.locator('svg').first().boundingBox(),
    row
      .getByRole('button', { name: 'United Kingdom Festival Season 2026 Display', exact: true })
      .boundingBox(),
  ])
  // The name wraps, but the icon sits on its first line, not above it.
  expect(name!.height).toBeGreaterThan(30)
  expect(Math.abs(icon!.y + icon!.height / 2 - (name!.y + 12))).toBeLessThan(6)
  expect(icon!.x + icon!.width).toBeLessThan(name!.x)
  const [scroll, client] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ])
  expect(scroll).toBeLessThanOrEqual(client)
})

for (const { name, width, height } of [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the values, browsed and searched, pass axe at ${name}, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: theme })
      await go(page, `/definitions/Campaign?theme=${theme}`)
      const values = page.getByRole('region', { name: /^Values/ })
      await values.getByRole('button', { name: 'Browse A to Z' }).click()
      await expect(values.getByRole('rowheader', { name: /^Not named yet/ })).toBeVisible()
      expect(await violations(page)).toEqual([])
      await values.getByRole('textbox', { name: 'Search the values of Campaign' }).fill('norwy')
      await expect(values.getByText(/^No value of Campaign matches/)).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
}
