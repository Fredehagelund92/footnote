import { expect, go, inMockUntil, onMockOnly, test } from './go.ts'

// J30: topics as the real key has them. A topic is an exact scope with its month; grouping only joins
// rows for reading; a month under 5 is never given away; a gap counts across a month edge; calls
// that could not be read, or were read only in part, are counted, never their words.

test('Overview groups topics by metric and values, opens to the months, and never gives a small month away', async ({
  page,
}) => {
  await go(page, '/observability')
  await expect(page.getByRole('button', { name: /Group Metric and values/ })).toBeVisible()
  const orders = page
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: /^Orders in Norway/ }) })
  await expect(orders).toContainText('31')
  // The browser's own short September ("Sep" or "Sept", by its ICU data), as the page writes it.
  const sept = await page.evaluate(() =>
    new Intl.DateTimeFormat(navigator.language, { month: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 8, 15)),
    ),
  )
  await expect(orders).toContainText(`${sept}, Oct 2026`)
  await onMockOnly("record of an agent's fields and words disagreeing", () =>
    expect(orders).toContainText('Agent and words disagree'),
  )
  await orders.getByRole('button', { name: /^Orders in Norway/ }).click()
  await expect(page.getByRole('row').filter({ hasText: 'September 2026' }).first()).toContainText(
    '7',
  )
  // Net revenue in Norway: October 13, September 4. The total would give September away, so it reads 13+.
  const revenue = page
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: /^Net revenue in Norway/ }) })
  await expect(revenue).toContainText('13+')
  await revenue.getByRole('button', { name: /^Net revenue in Norway/ }).click()
  await expect(page.getByRole('row').filter({ hasText: 'September 2026' }).last()).toContainText(
    'Fewer than 5',
  )
  await expect(page.getByRole('row').filter({ hasText: 'Norway, no metric named' })).toContainText(
    'No metric named',
  )
  await expect(
    page.getByRole('row').filter({ hasText: 'Revenue in Norway' }).filter({ hasNotText: 'Net' }),
  ).toContainText('Metric group')
  await expect(page.getByRole('row').filter({ hasText: 'Could not be read' })).toContainText(
    '9 calls',
  )
  // Calls with words left over are one line of their own, never a row of the topic they resemble
  // (the service's in tests/integration/partly-read.test.ts).
  await onMockOnly('partly read calls, which the demo week does not seed', () =>
    expect(page.getByRole('row').filter({ hasText: 'Partly read' })).toContainText('9 calls'),
  )
})

test('Overview shows each exact topic, or a domain at a time, and filters by month', async ({
  page,
}) => {
  await go(page, '/observability?group=none')
  await expect(page.getByRole('button', { name: 'Orders in Norway, September 2026' })).toBeVisible()
  await expect(
    page.getByRole('row').filter({ hasText: 'Orders in Germany, November 2026' }),
  ).toContainText('Fewer than 5')
  await go(page, '/observability?group=domain')
  const table = page
    .locator('table')
    .filter({ has: page.getByRole('columnheader', { name: /Topic/ }) })
  await expect(table.getByRole('button', { name: /^Sales/ })).toContainText('96 asked')
  await expect(table.getByRole('button', { name: /^No domain/ })).toBeVisible()
  await go(page, '/observability?group=none&month=2026-09')
  await expect(
    page.getByRole('button', { name: /^Month asked about is September 2026\./ }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /, September 2026$/ })).toHaveCount(2)
  await expect(page.getByRole('button', { name: /, October 2026$/ })).toHaveCount(0)
})

test('a gap counts across a month edge: Overview, Alerts and the Inbox', async ({ page }) => {
  // Overview's Not found view: what found nothing, its months counted together.
  await go(page, '/observability?view=not-covered')
  const germany = page
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: /^Orders in Germany/ }) })
  await expect(germany).toContainText('Oct, Nov 2026')
  await expect(germany).toContainText('Counted across two months')
  // Calls that could not be read have no topic, so only the whole list says them.
  await expect(page.getByRole('row').filter({ hasText: 'Could not be read' })).toHaveCount(0)
  await expect(page.getByRole('row').filter({ hasText: 'Partly read' })).toHaveCount(0)
  await go(page, '/observability')
  await expect(page.getByRole('row').filter({ hasText: 'Could not be read' })).toContainText(
    '9 calls',
  )
  // The alert it raises, and its Nothing written yet card in the Inbox, come with P12b.
  await inMockUntil(
    'P12b',
    'alerts and the Nothing written yet card across a month edge',
    async () => {
      await go(page, '/observability/alerts')
      await expect(
        page.getByText('or more times in 7 days about the same thing, even across two months'),
      ).toBeVisible()
      await page
        .getByRole('link', { name: 'Orders in Germany: not found, 6 times across two months' })
        .click()
      await expect(page).toHaveURL(/card=gap-germany/)
      await expect(
        page.getByText('3 about 30 October and 3 about 1 November, counted together').first(),
      ).toBeVisible()
      await page.getByRole('button', { name: 'Write context' }).click()
      await expect(page).toHaveURL(/context\/new\?.*metric=Orders.*about=Germany/)
    },
  )
})
