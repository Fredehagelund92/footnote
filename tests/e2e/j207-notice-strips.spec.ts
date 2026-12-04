import { domainId, expect, go, signInAs, test } from './go.ts'

// J207: notice strips by kind, kept in the browser for each person. A nudge (Connect your AI)
// closes for good, for the person who closed it. A live count ("12 of 30 have no context yet")
// closes until something new joins it. A reason a thing is read-only ("From Cube - change them
// there") has no close. On Definitions every strip keeps the same side padding.

test('Connect your AI closes for good, for the person who closed it', async ({ page }) => {
  await signInAs(page, 'Tomas Eriksen')
  await go(page, '/definitions')
  const bar = page.getByRole('region', { name: 'Connect your AI' })
  await expect(bar).toBeVisible()

  // Its last control keeps the 24 px the strips above it keep at the right.
  const edge = await bar.boundingBox()
  const close = bar.getByRole('button', { name: 'Close. Connect an agent stays in your menu' })
  const last = await close.boundingBox()
  expect(Math.round(edge!.x + edge!.width - (last!.x + last!.width))).toBe(24)

  await close.click()
  await expect(bar).toHaveCount(0)
  await page.reload()
  await expect(page.getByPlaceholder('Search definitions')).toBeVisible()
  await expect(bar).toHaveCount(0)
  await go(page, '/ask')
  await expect(
    page.getByRole('heading', { name: 'What do you want to know about your metrics?' }),
  ).toBeVisible()
  await expect(bar).toHaveCount(0)

  // Someone else in the same browser still meets it.
  await signInAs(page, 'Ravi Kapoor')
  await go(page, '/definitions')
  await expect(bar).toBeVisible()
})

test('a count closes until another definition has no context, and a read-only reason stays', async ({
  page,
}) => {
  await go(page, '/definitions')
  const count = page.getByText(/^\d+ of \d+ have no context yet\./)
  await expect(count).toBeVisible()
  // Why the definitions cannot be changed here has no close.
  const reason = page.getByText(/ - change them there\./)
  await expect(reason).toBeVisible()

  await page.getByRole('button', { name: 'Close until another one has no context' }).click()
  await expect(count).toHaveCount(0)
  await page.reload()
  await expect(reason).toBeVisible()
  await expect(count).toHaveCount(0)

  // One more definition with no context than when it was closed: it comes back.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.includes('notice:definitions-no-context'))!
    const kept = JSON.parse(localStorage.getItem(key)!) as string[]
    localStorage.setItem(key, JSON.stringify(kept.slice(1)))
  })
  await page.reload()
  await expect(count).toBeVisible()
})

test('a closed count stays closed whatever the filter, and a new one still brings it back', async ({
  page,
}) => {
  const count = page.getByText(/^\d+ of \d+ have no context yet\./)
  const closeCount = page.getByRole('button', { name: 'Close until another one has no context' })

  // Closed under a filter, then the filter cleared: nothing joined, so it stays away.
  await go(page, `/definitions?domain=${domainId('sales')}`)
  await expect(count).toBeVisible()
  await closeCount.click()
  await expect(count).toHaveCount(0)
  await go(page, '/definitions')
  await expect(page.getByPlaceholder('Search definitions')).toBeVisible()
  await expect(count).toHaveCount(0)

  // Closed unfiltered, then a narrower filter: still away.
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage))
      if (k.includes('notice:definitions-no-context')) localStorage.removeItem(k)
  })
  await page.reload()
  await expect(count).toBeVisible()
  await closeCount.click()
  await go(page, `/definitions?domain=${domainId('marketing')}`)
  await expect(page.getByPlaceholder('Search definitions')).toBeVisible()
  await expect(count).toHaveCount(0)

  // One more with no context than when it was closed: it comes back.
  await go(page, '/definitions')
  await expect(page.getByPlaceholder('Search definitions')).toBeVisible()
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.includes('notice:definitions-no-context'))!
    const kept = JSON.parse(localStorage.getItem(key)!) as string[]
    localStorage.setItem(key, JSON.stringify(kept.slice(1)))
  })
  await page.reload()
  await expect(count).toBeVisible()
})
