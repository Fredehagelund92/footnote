import { expect, go, test } from './go.ts'

// J124, Context by time at 5,000 items over 40 markets (the mock's ?demo=many adds them to the
// demo's own). Groups start folded to one line each. With every group open the page still draws
// only the rows and the stretch of time near the screen, so a few hundred bars stand in for
// thousands, and the last group is a scroll away. A metric and a channel narrow it to a few, and a
// narrow enough search opens every group. A folded group says how many need a recheck and draws a
// band of where its items start and end; the overview strip shows the whole span and where the
// screen is, Fit shows it all, and Cmd and the wheel zoom between the steps.

test('By time holds 5,000 items: folded groups, a bounded drawing, filters that narrow', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await go(page, '/context?demo=many&view=time')
  const time = page.getByRole('region', { name: /^Items by time/ })
  await expect(page.getByText(/^[1-5],\d{3} context items$/)).toBeVisible()

  // Many items: every group starts folded.
  const sales = time.getByRole('button', { name: /^Sales [\d,]+ [\d,]+$/ })
  await expect(sales).toHaveAttribute('aria-expanded', 'false')
  await expect(sales).toHaveAccessibleDescription(/^[\d,]+ needing a recheck$/)
  // Its line is a band of greys where its items start and end, never a height.
  await expect(time.locator('.time-group .time-band-run').first()).toBeVisible()

  // By market: 40 groups, Every value first, A to Z after it.
  await page.getByRole('button', { name: 'Domain', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Market' }).click()
  await expect(time.getByRole('button', { name: /^Every value( [\d,]+)+$/ })).toBeVisible()

  // Every group open: thousands of bars, of which only those near the screen are drawn.
  await time.click({ position: { x: 600, y: 10 } })
  const opened = await page.evaluate(() => performance.now())
  await page.keyboard.press(']')
  await expect(time.getByRole('button', { name: /^Every value( [\d,]+)+$/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  const took = (await page.evaluate(() => performance.now())) - opened
  expect(took).toBeLessThan(3000)
  const drawn = await time.locator('[data-item]').count()
  expect(drawn).toBeGreaterThan(20)
  expect(drawn).toBeLessThan(1500)

  // The last group, United States, is a scroll away, and the drawing stays as small there.
  await time.evaluate((el) => el.scrollTo({ top: el.scrollHeight }))
  await expect(time.getByRole('button', { name: / in United States/ }).last()).toBeInViewport()
  expect(await time.locator('[data-item]').count()).toBeLessThan(1500)

  // A metric and a channel: Orders sold through the marketplace, a handful of 5,000.
  await page.keyboard.press('f')
  await page.getByRole('menuitem', { name: 'Metric' }).click()
  await page.getByRole('menuitemcheckbox', { name: /^Orders/ }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('menuitem', { name: 'Channel' }).click()
  await page.getByRole('menuitemcheckbox', { name: /^Marketplace/ }).click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByText('Metric is Orders')).toBeVisible()
  await expect(page.getByText('Channel is Marketplace')).toBeVisible()
  await expect(page.getByText(/^\d{1,3} of [1-5],\d{3} context items$/)).toBeVisible()
})

test('By time at scale: the overview, Fit, Cmd and the wheel, and a search that opens groups', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await go(page, '/context?demo=many&view=time')
  const time = page.getByRole('region', { name: /^Items by time/ })
  await expect(page.getByText(/^[1-5],\d{3} context items$/)).toBeVisible({ timeout: 30_000 })
  const zoom = page.getByRole('radiogroup', { name: 'Zoom' })

  // The overview strip says which stretch of the span is on screen, and moves the view.
  const strip = page.getByRole('slider', { name: 'Where the view is in time' })
  await expect(strip).toHaveAttribute('aria-valuetext', /^\w+ \d{4} to \w+ \d{4}$/)
  const before = await strip.getAttribute('aria-valuetext')
  await strip.focus()
  await page.keyboard.press('Home')
  await expect(strip).not.toHaveAttribute('aria-valuetext', before!)

  // Fit: every year on one screen.
  await time.click({ position: { x: 600, y: 10 } })
  await page.keyboard.press('0')
  await expect(zoom.getByRole('radio', { name: 'Fit' })).toHaveAttribute('aria-checked', 'true')
  await expect(strip).toHaveAttribute('aria-valuetext', /^Jan 2024 to /)

  // Cmd and the wheel zoom in about the pointer, between the steps.
  const box = (await time.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + 200)
  await page.keyboard.down('Meta')
  await page.mouse.wheel(0, -200)
  await page.keyboard.up('Meta')
  await expect(zoom.getByRole('radio', { name: 'Fit' })).toHaveAttribute('aria-checked', 'false')
  await expect(zoom.getByRole('radio', { checked: true })).toHaveCount(0)

  // A search that leaves a few hundred or fewer opens every group.
  await page.getByRole('textbox', { name: 'Search context' }).fill('payment outage norway')
  await expect(page.getByText(/^\d{1,3} of [1-5],\d{3} context items$/)).toBeVisible()
  const groups = time.locator('[aria-expanded]')
  await expect(groups.first()).toHaveAttribute('aria-expanded', 'true')
  await expect(time.locator('[aria-expanded="false"]')).toHaveCount(0)
})
