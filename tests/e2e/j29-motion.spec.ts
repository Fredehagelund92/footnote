/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test'
import { go, moveTo } from './go.ts'

// J29: motion and loading (docs/design/motion.md). Decisions do not wait, loading waits before it shows and
// takes the page's shape, and nothing moves that the person did not ask for.

test('an Inbox decision shows at once, Undo brings it back, and a failed save takes it back by itself', async ({
  page,
}) => {
  await go(page, '/inbox?demo=week&card=check-returns')
  const row = page.locator('[data-row="check-returns"]')
  await expect(row).toBeVisible()
  await page.getByRole('button', { name: 'Still true', exact: true }).click()
  // The row goes before the save (600 ms) could have finished: no spinner, no wait.
  await expect(row).toHaveCount(0, { timeout: 450 })
  await expect(page.getByText('Checked: still true')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row).toBeVisible()

  await go(page, '/inbox?demo=week&card=check-returns&decide=fail')
  await page.getByRole('button', { name: 'Still true', exact: true }).click()
  await expect(row).toHaveCount(0, { timeout: 450 })
  await expect(page.getByText("Couldn't save that decision")).toBeVisible()
  await expect(row).toBeVisible()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(row).toHaveCount(0, { timeout: 450 })
})

/** Counts the frames in which the page's first row moved, over 700ms after `act`. */
async function framesMoved(page: Page, act: () => Promise<unknown>) {
  await page.evaluate(() => {
    const w = window as unknown as { __mv: { moved: number; done: boolean } }
    const probe = () =>
      document.querySelector('[data-slot="sidebar-inset"] tbody tr')?.getBoundingClientRect() ??
      null
    w.__mv = { moved: 0, done: false }
    let prev = probe()
    const t0 = performance.now()
    const tick = () => {
      const r = probe()
      if (r && prev && Math.abs(r.width - prev.width) + Math.abs(r.left - prev.left) > 0.5)
        w.__mv.moved++
      prev = r ?? prev
      if (performance.now() - t0 < 700) requestAnimationFrame(tick)
      else w.__mv.done = true
    }
    requestAnimationFrame(tick)
  })
  await act()
  await page.waitForFunction(() => (window as unknown as { __mv: { done: boolean } }).__mv.done)
  return page.evaluate(() => (window as unknown as { __mv: { moved: number } }).__mv.moved)
}

test('opening and closing a peek moves the page once, not frame after frame', async ({ page }) => {
  await go(page, '/context')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  await page.waitForTimeout(300)
  expect(
    await framesMoved(page, () => moveTo(page, '/context?dock=context.itm_ra39ow6c')),
  ).toBeLessThanOrEqual(2)
  await expect(page.getByRole('region', { name: /Context/ }).last()).toBeVisible()
  expect(await framesMoved(page, () => moveTo(page, '/context'))).toBeLessThanOrEqual(2)
})

test("a slow load waits, shows the page's shape, then the content, without the layout jumping", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __shift: number }
    w.__shift = 0
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & {
        value: number
        hadRecentInput: boolean
      })[])
        if (!e.hadRecentInput) w.__shift += e.value
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await go(page, '/observability/usage?slow=1')
  // Nothing for 150ms, then the page's own skeleton, then the content.
  await expect(page.getByRole('status', { name: 'Loading' }).first()).toBeAttached()
  await expect(page.getByRole('heading', { name: 'Tools' })).toBeVisible()
  await page.waitForTimeout(400)
  expect(
    await page.evaluate(() => (window as unknown as { __shift: number }).__shift),
  ).toBeLessThanOrEqual(0.02)
})

test('the skeleton rows sit where the rows will be, under the same table head', async ({
  page,
}) => {
  await go(page, '/context?state=loading')
  await expect(page.getByRole('heading', { name: 'Context', level: 1 })).toBeVisible()
  const first = page.locator('main tbody [data-skeleton-row]').first()
  await expect(first).toBeVisible()
  const sk = (await first.boundingBox())!
  const skHead = (await page.locator('thead tr').boundingBox())!
  await go(page, '/context')
  // The rows are measured once they are drawn and the skeleton has gone: until then the first
  // row may be attached without a box.
  await expect(page.locator('main tbody [data-skeleton-row]')).toHaveCount(0)
  const firstRow = page.locator('main tbody tr').first()
  await expect(firstRow).toBeVisible()
  const head = (await page.locator('thead tr').boundingBox())!
  const row = (await firstRow.boundingBox())!
  expect(Math.abs(skHead.y - head.y)).toBeLessThanOrEqual(1)
  expect(Math.abs(skHead.height - head.height)).toBeLessThanOrEqual(1)
  expect(Math.abs(sk.y - row.y)).toBeLessThanOrEqual(8)
  expect(Math.abs(sk.height - row.height)).toBeLessThanOrEqual(8)
})

test('a slow Context load shows nothing under 150ms, then the rows as a skeleton, never an empty table', async ({
  page,
}) => {
  await go(page, '/context?slow=1')
  const frame = page.getByPlaceholder('Search context')
  await expect(frame).toBeVisible()
  await expect(page.locator('main tbody [data-skeleton-row]').first()).toBeVisible({
    timeout: 1500,
  })
  await expect(page.locator('main tbody tr:not([data-skeleton-row])').first()).toBeVisible()
  await expect(page.locator('main tbody [data-skeleton-row]')).toHaveCount(0)
})

test('once a page is still, nothing loops or moves', async ({ page }) => {
  for (const route of ['/inbox?demo=week', '/observability', '/ask?example=grounded', '/context']) {
    await go(page, route)
    await page.waitForTimeout(2600)
    const running = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .map((a) => ({
          name: (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty,
          infinite: a.effect?.getTiming().iterations === Infinity,
        })),
    )
    expect(
      running.filter((a) => a.infinite),
      route,
    ).toEqual([])
  }
})

test('J and K move between cards without any animation', async ({ page }) => {
  await go(page, '/inbox?demo=week')
  await page.waitForTimeout(500)
  await page.locator('body').click({ position: { x: 5, y: 450 } })
  const started = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let n = 0
        const seen = new Set<Animation>()
        const t0 = performance.now()
        const tick = () => {
          for (const a of document.getAnimations()) {
            const el = (a.effect as KeyframeEffect | null)?.target as Element | null
            if (
              !seen.has(a) &&
              el?.closest('main, [data-slot=sidebar-inset]') &&
              !(a as CSSTransition).transitionProperty?.match(/color|background/)
            ) {
              seen.add(a)
              n++
            }
          }
          if (performance.now() - t0 < 400) requestAnimationFrame(tick)
          else resolve(n)
        }
        requestAnimationFrame(tick)
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }))
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }))
      }),
  )
  expect(started).toBe(0)
})

test('the Slow network switch in Help makes a page wait on its first visit', async ({ page }) => {
  await go(page, '/help')
  const slow = page.getByRole('switch', { name: 'Slow network' })
  await expect(slow).toHaveAttribute('aria-checked', 'false')
  await slow.click()
  await expect(slow).toHaveAttribute('aria-checked', 'true')
  await go(page, '/definitions')
  await expect(page.getByRole('status', { name: 'Loading' }).first()).toBeAttached()
  await expect(page.locator('tbody tr').first()).toBeVisible()
  await go(page, '/help')
  await page.getByRole('switch', { name: 'Slow network' }).click()
})

/** Whether reduced motion is on for this run (the reduced-motion project runs this file again). */
const reduced = (page: Page) =>
  page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)

/** The first transition duration on `selector`, in ms. */
const transitionMs = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration) * 1000)

/** The transitions `target` starts on `act`, with the duration each runs for, in ms. */
async function transitions(page: Page, target: Locator, act: () => Promise<unknown>) {
  await target.evaluate((el) => {
    const w = window as unknown as { __runs: string[] }
    w.__runs = []
    // One handler, replaced on each call.
    ;(el as HTMLElement).ontransitionrun = (e) => {
      if (e.target === el)
        w.__runs.push(
          `${e.propertyName} ${parseFloat(getComputedStyle(el).transitionDuration) * 1000}`,
        )
    }
  })
  await act()
  await page.waitForTimeout(400)
  return page.evaluate(() => (window as unknown as { __runs: string[] }).__runs)
}

test('a fold opens in 220ms and shuts in 150ms, and with reduced motion at once', async ({
  page,
}) => {
  // A peek's Details: its panel stays in the page while shut, so it can be watched both ways.
  await go(page, '/context?dock=context.itm_ra39ow6c')
  const fold = page.getByRole('button', { name: 'Details', exact: true })
  await expect(fold).toBeVisible()
  const panel = fold.locator('xpath=following-sibling::*[1]')
  const opening = await transitions(page, panel, () => fold.click())
  await expect(panel).toBeVisible()
  const shutting = await transitions(page, panel, () => fold.click())
  await expect(panel).toBeHidden()
  if (await reduced(page)) {
    expect(opening).toEqual([])
    expect(shutting).toEqual([])
  } else {
    expect(opening).toEqual(['height 220'])
    expect(shutting).toEqual(['height 150'])
  }
})

test('a copy turns its icon into a tick for a moment, and two toasts both arrive on the tokens', async ({
  page,
}) => {
  await go(page, '/ask?example=grounded')
  const copies = page.getByRole('button', { name: 'Copy', exact: true })
  await expect(copies).toHaveCount(2)
  await copies.last().click({ force: true })
  const tick = copies.last().locator('[data-slot=copied-icon]')
  await expect(tick).toHaveAttribute('data-done')
  // The swap takes 90ms, so the tick is read until it shows rather than on the first frame.
  await expect
    .poll(() =>
      tick
        .locator('svg')
        .last()
        .evaluate((el) => parseFloat(getComputedStyle(el).opacity)),
    )
    .toBeGreaterThan(0)
  // The question's copy too: two toasts at once, each on the toast tokens.
  await copies.first().click({ force: true })
  const toasts = page.locator('[data-sonner-toast]')
  await expect(toasts).toHaveCount(2)
  for (const t of await toasts.all())
    expect(await t.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe(
      (await reduced(page)) ? '0s' : '0.22s',
    )
  // The tick goes back to the copy icon by itself.
  await expect(tick).not.toHaveAttribute('data-done', { timeout: 2500 })
})

test("an answer's badge opens its card after a short wait, fades in on the tokens, and goes when left", async ({
  page,
}) => {
  await go(page, '/ask?example=grounded')
  const badge = page.getByRole('log').getByRole('button', { name: 'Checked', exact: true })
  await expect(badge).toBeVisible()
  // When the pointer arrives and when the card is in, measured in the page.
  await badge.evaluate((el) => {
    const w = window as unknown as { entered?: number; shown?: number }
    el.addEventListener('pointerenter', () => (w.entered ??= performance.now()))
    new MutationObserver(() => {
      if (document.querySelector('[role=dialog][aria-label="What Checked means"]'))
        w.shown ??= performance.now()
    }).observe(document.body, { childList: true, subtree: true })
  })
  await badge.hover()
  const card = page.getByRole('dialog', { name: 'What Checked means' })
  await expect(card).toBeVisible()
  // A pointer passing over the badge opens nothing: the card waits about 120 ms.
  const waited = await page.evaluate(() => {
    const w = window as unknown as { entered: number; shown: number }
    return w.shown - w.entered
  })
  expect(waited).toBeGreaterThanOrEqual(100)
  // The duration is read once the card has settled in: while it opens, its style is still moving.
  await expect
    .poll(() => card.evaluate((el) => getComputedStyle(el).transitionDuration.split(',')[0]))
    .toBe((await reduced(page)) ? '0s' : '0.15s')
  await page.mouse.move(0, 0)
  await expect(card).toBeHidden()
})

test('a sheet comes in from its edge on the panel curve', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await go(page, '/inbox')
  await page.getByRole('button', { name: 'Open the menu' }).click()
  // The phone's sidebar is a sheet from the left.
  const sheet = '[data-mobile=true][data-side=left]'
  await expect(page.locator(sheet)).toBeVisible()
  expect(
    await page.locator(sheet).evaluate((el) => getComputedStyle(el).transitionTimingFunction),
  ).toBe('cubic-bezier(0.32, 0.72, 0, 1)')
  // It settles where it sits: nothing left of the 16px it came in by.
  await expect
    .poll(() => page.locator(sheet).evaluate((el) => getComputedStyle(el).translate))
    .toBe('none')
  expect(await transitionMs(page, sheet)).toBe((await reduced(page)) ? 0 : 220)
})

/**
 * The transitions that start on anything matching `selector` while `act` runs, as "property ms",
 * once each. A transition of no length never starts, so none is listed with reduced motion.
 */
async function runsOn(page: Page, selector: string, act: () => Promise<unknown>) {
  await page.evaluate((sel) => {
    const w = window as unknown as { __seen: Set<string>; __off?: () => void }
    w.__off?.()
    w.__seen = new Set()
    const on = (e: TransitionEvent) => {
      const el = e.target as HTMLElement
      if (!el.matches?.(sel)) return
      const css = getComputedStyle(el)
      const props = css.transitionProperty.split(', ')
      const times = css.transitionDuration.split(', ')
      const at = props.indexOf(e.propertyName)
      const ms = parseFloat(times[(at < 0 ? 0 : at) % times.length]!) * 1000
      w.__seen.add(`${e.propertyName} ${ms}`)
    }
    document.addEventListener('transitionrun', on, true)
    w.__off = () => document.removeEventListener('transitionrun', on, true)
  }, selector)
  await act()
  await page.waitForTimeout(450)
  return page.evaluate(() => [...(window as unknown as { __seen: Set<string> }).__seen])
}

test('a person in Settings opens and closes on the sheet motion, as the keyboard and a press both ask', async ({
  page,
}) => {
  await go(page, '/settings/people')
  const row = page.getByRole('button', { name: /^TE Tomas Eriksen/ })
  await expect(row).toBeVisible()
  const sheet = '[role=dialog]'
  const opening = await runsOn(page, sheet, () => row.click())
  await expect(page.getByRole('dialog', { name: 'Tomas Eriksen' })).toBeVisible()
  const closing = await runsOn(page, sheet, () => page.keyboard.press('Escape'))
  await expect(page.getByRole('dialog', { name: 'Tomas Eriksen' })).toBeHidden()
  if (await reduced(page)) {
    expect(opening).toEqual([])
    expect(closing).toEqual([])
  } else {
    expect(opening).toEqual(expect.arrayContaining(['translate 220', 'opacity 220']))
    expect(closing).toEqual(expect.arrayContaining(['translate 150', 'opacity 150']))
  }
  // The sheet is still there for the next person, with that person's words.
  await row.click()
  await expect(page.getByRole('dialog', { name: 'Tomas Eriksen' })).toBeVisible()
})

test('folding an Inbox group with the pointer shuts its rows in 150ms; a key folds and opens it at once', async ({
  page,
}) => {
  await go(page, '/inbox')
  const group = page.getByRole('button', { name: /^Nothing written yet/ }).first()
  await expect(group).toBeVisible()
  const rows = 'li[data-row]'
  const slow = !(await reduced(page))
  const shut = await runsOn(page, rows, () => group.click())
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  const open = await runsOn(page, rows, () => group.click())
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  if (slow) {
    expect(shut).toContain('grid-template-rows 150')
    expect(open).toContain('grid-template-rows 220')
  } else {
    expect(shut).toEqual([])
    expect(open).toEqual([])
  }
  // A key does it at once, in both directions.
  await group.focus()
  expect(await runsOn(page, rows, () => page.keyboard.press('Enter'))).toEqual([])
  await expect(group).toHaveAttribute('aria-expanded', 'false')
  expect(await runsOn(page, rows, () => page.keyboard.press('Enter'))).toEqual([])
  await expect(group).toHaveAttribute('aria-expanded', 'true')
})

test('Search in the Inbox shows and removes rows at once, typing and clearing alike', async ({
  page,
}) => {
  await go(page, '/inbox')
  const search = page.getByRole('textbox', { name: 'Search the Inbox' })
  await expect(search).toBeVisible()
  await page.waitForTimeout(300)
  expect(await runsOn(page, 'li[data-row]', () => search.fill('Norway'))).toEqual([])
  expect(await runsOn(page, 'li[data-row]', () => search.fill(''))).toEqual([])
  await expect(page.locator('li[data-row]').nth(5)).toBeVisible()
})

test('a deleted row fades out before it goes, and does not come back on its way', async ({
  page,
}) => {
  await go(page, '/definitions')
  const row = page.locator('tbody tr').filter({ hasText: /^\s*Test account/ })
  await expect(row).toBeVisible()
  await row.getByRole('checkbox').click()
  await page
    .getByRole('region', { name: 'Selected definitions' })
    .getByRole('button', { name: /^Delete/ })
    .click()
  // Watch the row from the press: once it has started to leave, it must not come back. (That it
  // stays gone while a slow save is on its way is held in tests/web/lib/presence.test.ts.)
  await page.evaluate(() => {
    const w = window as unknown as { __row: { left: boolean; back: boolean } }
    w.__row = { left: false, back: false }
    const find = () =>
      [...document.querySelectorAll('tbody tr')].find((tr) =>
        tr.textContent?.trim().startsWith('Test account'),
      )
    const tick = () => {
      const tr = find()
      if (tr?.hasAttribute('data-leaving')) w.__row.left = true
      else if (tr && w.__row.left) w.__row.back = true
      if (tr) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page
    .getByRole('dialog', { name: /^Delete 1 term/ })
    .getByRole('button', { name: /^Delete 1 term/ })
    .click()
  await expect(page.getByText('1 term deleted')).toBeVisible()
  await expect(row).toHaveCount(0)
  const seen = await page.evaluate(
    () => (window as unknown as { __row: { left: boolean; back: boolean } }).__row,
  )
  expect(seen.back).toBe(false)
  expect(seen.left).toBe(!(await reduced(page)))
})

test('Overview: a changed number counts to its new value, and the bars move to theirs', async ({
  page,
}) => {
  await go(page, '/observability')
  const asked = page.locator('[data-slot=kpi]').first().locator('[data-slot=count-up]')
  await expect(asked).toContainText('142')
  // Shown the first time, a number is simply there: it does not count up from nothing.
  expect(await asked.evaluate((el) => getComputedStyle(el).getPropertyValue('--count'))).toBe('142')
  // A filter (the Not found cell): what the number and the tallest bar show, each frame for 700ms.
  const seen = await page.evaluate(async () => {
    const count = () =>
      Number(
        getComputedStyle(document.querySelector('[data-slot=kpi] [data-slot=count-up]')!)
          .getPropertyValue('--count')
          .trim(),
      )
    const bar = () =>
      Math.max(
        ...[...document.querySelectorAll('figure svg rect.bar-move')].map((r) =>
          Number.parseFloat(getComputedStyle(r).height),
        ),
      )
    const counts: number[] = []
    const bars: number[] = []
    // A filter keeps the same days, so the bars that are there move instead of being drawn anew.
    ;[...document.querySelectorAll('a')]
      .find((a) => a.textContent?.startsWith('Not found'))!
      .click()
    const t0 = performance.now()
    await new Promise<void>((done) => {
      const tick = () => {
        counts.push(count())
        bars.push(bar())
        if (performance.now() - t0 < 700) requestAnimationFrame(tick)
        else done()
      }
      requestAnimationFrame(tick)
    })
    return { counts, bars }
  })
  const end = seen.counts.at(-1)!
  expect(end).toBeLessThan(142)
  await expect(asked).toContainText(String(end))
  const between = seen.counts.filter((n) => n < 142 && n > end)
  // Once it has counted, each place draws its own digit, and a place above the number takes no room.
  await expect
    .poll(() =>
      asked.evaluate((el) =>
        [...el.querySelectorAll('.count-digit')]
          .map((d) => ({
            digit: getComputedStyle(d).counterReset.replace('digit ', ''),
            width: d.getBoundingClientRect().width,
          }))
          .filter((d) => d.width > 0)
          .map((d) => d.digit)
          .join(''),
      ),
    )
    .toBe(String(end))
  const hidden = await asked.evaluate(
    (el) =>
      [...el.querySelectorAll('.count-digit')]
        .map((d) => d.getBoundingClientRect().width)
        .filter((w) => w === 0).length,
  )
  expect(hidden).toBe(Math.max(0, 3 - String(end).length))
  const moving = new Set(seen.bars).size
  if (await reduced(page)) {
    // With reduced motion the number is there at once, and so are the bars.
    expect(between).toEqual([])
    expect(moving).toBeLessThanOrEqual(2)
    expect(await asked.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s')
  } else {
    // It counts through numbers between (how many frames land in 320ms depends on the machine),
    // and the bars move there.
    expect(between.length).toBeGreaterThanOrEqual(1)
    expect(moving).toBeGreaterThan(3)
    expect(await asked.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.32s')
  }
})

for (const { name, address } of [
  { name: 'Usage', address: '/observability/usage?slow=1' },
  { name: 'Feedback', address: '/observability/feedback?slow=1' },
])
  test(`${name}: another range keeps the page on screen, and the first number counts to its new value`, async ({
    page,
  }) => {
    await go(page, address)
    const first = page.locator('[data-slot=kpi]').first().locator('[data-slot=count-up]')
    await expect(first).toBeVisible()
    const was = await first.evaluate((el) => getComputedStyle(el).getPropertyValue('--count'))
    // Each frame from the press until the slow read has come: no skeleton, and what the first
    // number shows on the way.
    const seen = await page.evaluate(async () => {
      const count = () =>
        Number(
          getComputedStyle(document.querySelector('[data-slot=kpi] [data-slot=count-up]')!)
            .getPropertyValue('--count')
            .trim(),
        )
      const counts: number[] = []
      let skeleton = 0
      ;[...document.querySelectorAll<HTMLElement>('[role=radio]')]
        .find((r) => r.textContent?.trim() === '30 days')!
        .click()
      const t0 = performance.now()
      await new Promise<void>((done) => {
        const tick = () => {
          if (document.querySelector('[role=status][aria-busy=true]')) skeleton++
          if (document.querySelector('[data-slot=kpi] [data-slot=count-up]')) counts.push(count())
          else skeleton++
          if (performance.now() - t0 < 2500) requestAnimationFrame(tick)
          else done()
        }
        requestAnimationFrame(tick)
      })
      return { counts, skeleton }
    })
    expect(seen.skeleton).toBe(0)
    await expect(page).toHaveURL(/[?&]range=30/)
    const end = seen.counts.at(-1)!
    expect(end).not.toBe(Number(was))
    const between = seen.counts.filter(
      (n) => n > Math.min(end, Number(was)) && n < Math.max(end, Number(was)),
    )
    if (await reduced(page)) expect(between).toEqual([])
    else expect(between.length).toBeGreaterThanOrEqual(1)
  })

test('moving between places never blanks the page on the way', async ({ page }) => {
  await go(page, '/inbox')
  await expect(page.locator('main').getByRole('heading').first()).toBeVisible()
  // The other places' code arrives while the browser is idle after the first page.
  await page.waitForLoadState('networkidle')
  for (const to of ['/context', '/definitions', '/observability', '/ask', '/inbox']) {
    const blank = await page.evaluate(async (path) => {
      const link = [...document.querySelectorAll('a')].find((a) => a.getAttribute('href') === path)
      link?.click()
      let frames = 0
      const t0 = performance.now()
      await new Promise<void>((done) => {
        const tick = () => {
          const inset = document.querySelector<HTMLElement>('[data-slot=sidebar-inset]')
          if (!inset?.innerText.trim()) frames++
          if (performance.now() - t0 < 600) requestAnimationFrame(tick)
          else done()
        }
        requestAnimationFrame(tick)
      })
      return frames
    }, to)
    expect(blank, to).toBe(0)
  }
})

test('a list opened from the sidebar draws its page and its first rows in one frame: no skeleton, no empty table', async ({
  page,
}) => {
  await go(page, '/inbox')
  await expect(page.locator('main').getByRole('heading').first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  for (const to of ['/context', '/definitions']) {
    const seen = await page.evaluate(async (path) => {
      const link = [...document.querySelectorAll('a')].find((a) => a.getAttribute('href') === path)
      link?.click()
      const frames = { skeleton: 0, empty: 0, rows: 0 }
      const t0 = performance.now()
      await new Promise<void>((done) => {
        const tick = () => {
          const rows = document.querySelectorAll('main tbody tr:not([data-skeleton-row])').length
          if (document.querySelector('main tbody [data-skeleton-row]')) frames.skeleton++
          // The page's table head is there but no row is: an empty table.
          else if (document.querySelector('main thead') && !rows) frames.empty++
          else if (rows) frames.rows++
          if (performance.now() - t0 < 700) requestAnimationFrame(tick)
          else done()
        }
        requestAnimationFrame(tick)
      })
      return frames
    }, to)
    expect(seen, to).toMatchObject({ skeleton: 0, empty: 0 })
    expect(seen.rows, to).toBeGreaterThan(0)
  }
})

test('adding what moves a metric folds the form open and shut, and the new row opens in place, with the page staying put', async ({
  page,
}) => {
  await go(page, '/definitions/Net%20revenue')
  const moves = page.getByRole('region', { name: 'What moves it' })
  const add = moves.getByRole('button', { name: /^Add what moves Net revenue/ })
  await expect(add).toBeVisible()
  const slow = !(await reduced(page))
  const fold = '[aria-label="What moves it"] [data-slot=collapsible-content]'
  // A press: the add row shuts as the form opens.
  const opening = await runsOn(page, fold, () => add.click())
  if (slow) expect(opening).toEqual(expect.arrayContaining(['height 220', 'height 150']))
  else expect(opening).toEqual([])
  await page.keyboard.type('Discount')
  await page.keyboard.press('Enter')
  await page.getByPlaceholder(/Why people believe/).fill('Bigger discounts leave less net revenue.')
  const publish = page.getByRole('button', { name: /^Publish/ })
  const rows = '[aria-label="What moves it"] .row-presence'
  const row = moves.getByRole('treeitem', { name: /Discount cost/ })
  const published = await runsOn(page, `${fold}, ${rows}`, async () => {
    await publish.click()
    // The save takes its time; the form folds shut and the row opens when it lands.
    await expect(row).toBeVisible()
  })
  if (slow) {
    // The form folds shut in 150ms while the new row opens in 220ms.
    expect(published).toEqual(expect.arrayContaining(['height 150', 'grid-template-rows 220']))
  } else {
    expect(published).toEqual([])
  }
  // The page stays: no side panel opens, and the toast offers Open.
  await expect(page).not.toHaveURL(/dock=/)
  await expect(
    page.locator('[data-sonner-toast]').getByRole('button', { name: 'Open' }),
  ).toBeVisible()
})

test('a name arrives on the popover step, and a removed one leaves in 90ms before its neighbours close the gap', async ({
  page,
}) => {
  await go(page, '/definitions/Net%20revenue')
  await page.getByRole('button', { name: 'Add a name' }).click()
  await page.waitForTimeout(300)
  const slow = !(await reduced(page))
  const chip = '[data-chip]'
  const added = await runsOn(page, chip, async () => {
    await page.keyboard.type('Revenue after returns')
    await page.keyboard.press('Enter')
  })
  await expect(page.locator(chip).filter({ hasText: 'Revenue after returns' })).toBeVisible()
  await page.evaluate(() => {
    const w = window as unknown as { __slid: boolean }
    w.__slid = false
    const t0 = performance.now()
    const tick = () => {
      // A slide is a script's animation of translate on a chip, not a CSS transition.
      for (const a of document.getAnimations()) {
        const effect = a.effect as KeyframeEffect | null
        if (
          effect?.target?.hasAttribute('data-chip') &&
          !(a instanceof CSSTransition) &&
          effect.getKeyframes().some((k) => 'translate' in k)
        )
          w.__slid = true
      }
      if (performance.now() - t0 < 700) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  const removed = await runsOn(page, chip, () =>
    page.getByRole('button', { name: 'Remove the other name Turnover' }).click(),
  )
  await expect(page.locator(chip).filter({ hasText: 'Turnover' })).toHaveCount(0)
  const slid = await page.evaluate(() => (window as unknown as { __slid: boolean }).__slid)
  if (slow) {
    expect(added).toEqual(expect.arrayContaining(['opacity 150', 'scale 150']))
    expect(removed).toEqual(expect.arrayContaining(['opacity 90', 'scale 90']))
    expect(slid).toBe(true)
  } else {
    expect(added).toEqual([])
    expect(removed).toEqual([])
  }
})

test('Share chat fades in over the header when the first answer lands', async ({ page }) => {
  await go(page, '/ask')
  const box = page.getByRole('textbox', { name: 'Ask a question' })
  await expect(box).toBeVisible()
  const share = page.getByRole('button', { name: 'Share chat' })
  const fade = await runsOn(page, 'span.fade-arrive', async () => {
    await box.fill('Did discount cost in Norway fall after 9 May?')
    await page.keyboard.press('Enter')
    await expect(share).toBeVisible({ timeout: 20_000 })
  })
  // The fade is the content's own (--dur-fade): 150ms, and 90ms with reduced motion.
  expect(fade).toEqual([`opacity ${(await reduced(page)) ? 90 : 150}`])
})

test('the switch underline slides and stretches on translate and scale, never on left or width', async ({
  page,
}) => {
  await go(page, '/inbox')
  const all = page.getByRole('radio', { name: /^All/ })
  await expect(all).toBeVisible()
  await page.waitForTimeout(300)
  const line = '[role=radiogroup] > span.origin-left'
  const props = await page
    .locator(line)
    .first()
    .evaluate((el) => getComputedStyle(el).transitionProperty)
  expect(props).not.toMatch(/left|width|top/)
  const slid = await runsOn(page, line, () => all.click())
  await expect(all).toBeChecked()
  if (await reduced(page)) expect(slid).toEqual([])
  else expect(slid).toEqual(expect.arrayContaining(['translate 220', 'scale 220']))
})

test("Ask's history pane folds by its content sliding and fading, and the chat following, with no width animated", async ({
  page,
}) => {
  await go(page, '/ask')
  const hide = page.getByRole('button', { name: 'Hide history' })
  await expect(hide).toBeVisible()
  await page.waitForTimeout(500)
  const pane = page.locator('aside[aria-label=History]')
  expect(await pane.evaluate((el) => getComputedStyle(el).transitionProperty)).not.toMatch(/width/)
  // What the fold animates: translate on the pane's content and on the chat, opacity on the content.
  await page.evaluate(() => {
    const w = window as unknown as { __slides: Set<string> }
    w.__slides = new Set()
    const t0 = performance.now()
    const tick = () => {
      for (const a of document.getAnimations()) {
        const effect = a.effect as KeyframeEffect | null
        if (a instanceof CSSTransition || !effect?.target) continue
        const inPane = !!effect.target.closest('aside[aria-label=History]')
        for (const k of effect.getKeyframes())
          for (const prop of ['translate', 'opacity'])
            if (prop in k) w.__slides.add(`${prop} ${inPane ? 'pane' : 'beside'}`)
      }
      if (performance.now() - t0 < 700) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await hide.click()
  await page.waitForTimeout(700)
  const slides = await page.evaluate(() => [
    ...(window as unknown as { __slides: Set<string> }).__slides,
  ])
  if (await reduced(page)) expect(slides).toEqual([])
  else
    expect(slides).toEqual(
      expect.arrayContaining(['translate pane', 'opacity pane', 'translate beside']),
    )
  await expect(page.getByRole('button', { name: 'Show history' }).first()).toBeVisible()
})

test('New chat takes the Ask box back up the way it came down, with the thread fading out', async ({
  page,
}) => {
  await go(page, '/ask')
  const box = page.getByRole('textbox', { name: 'Ask a question' })
  await expect(box).toBeVisible()
  await box.fill('Did discount cost in Norway fall after 9 May?')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('log', { name: 'Questions and answers' })).toBeVisible()
  await page.waitForTimeout(500)
  // What the lift animates, sampled for a second from the press: a script's animations, by what
  // they move.
  await page.evaluate(() => {
    const w = window as unknown as { __lift: Set<string> }
    w.__lift = new Set()
    const t0 = performance.now()
    const tick = () => {
      for (const a of document.getAnimations()) {
        const effect = a.effect as KeyframeEffect | null
        const el = effect?.target
        if (a instanceof CSSTransition || !el) continue
        const keys = new Set(effect.getKeyframes().flatMap((k) => Object.keys(k)))
        if (el.matches('[data-dock]') && keys.has('transform')) w.__lift.add('box travels')
        // The thread being left is a picture of itself, nothing can reach, that fades.
        if (el.matches('[inert][aria-hidden=true]') && keys.has('opacity'))
          w.__lift.add('thread fades')
        if (el.matches('.rounded-composer') && keys.has('boxShadow')) w.__lift.add('shadow returns')
        if (el.matches('[data-greeting]') && keys.has('opacity')) w.__lift.add('greeting fades in')
      }
      if (performance.now() - t0 < 1000) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page.getByRole('button', { name: 'New chat' }).first().click()
  await expect(page.getByRole('log', { name: 'Questions and answers' })).toHaveCount(0)
  await page.waitForTimeout(900)
  const lift = await page.evaluate(() => [...(window as unknown as { __lift: Set<string> }).__lift])
  if (await reduced(page)) expect(lift).toEqual([])
  else
    expect(lift.sort()).toEqual(
      ['box travels', 'greeting fades in', 'shadow returns', 'thread fades'].sort(),
    )
})

/**
 * Rule 2 of docs/design/motion.md: nothing a pointer press causes arrives or leaves in one frame.
 * Runs `press`, then for a second watches the page: an element over 1,500 px² that was added or
 * removed with no transition or animation on it, on any of its parts, or on a box around it, is a
 * snap, and is named in what comes back. `instant` names the places the Instant tier lets snap (a
 * selector each: moving between places, selection, Search).
 */
async function snaps(page: Page, press: () => Promise<unknown>, instant: string[] = []) {
  await page.evaluate(() => {
    const w = window as unknown as {
      __snap?: { stop: () => void; report: (i: string[]) => string[] }
    }
    w.__snap?.stop()
    const AREA = 1500
    // What paints something, by its size: a click-catcher or a spacer that leaves is not a snap.
    const paints = (el: Element) => {
      const css = getComputedStyle(el)
      return (
        !el.hasAttribute('inert') &&
        (!!el.textContent?.trim() ||
          css.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
          css.borderTopWidth !== '0px' ||
          !!el.querySelector('img, svg, canvas, video'))
      )
    }
    const areas = new WeakMap<Node, number>()
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect()
      if (r.width * r.height >= AREA && paints(el)) areas.set(el, r.width * r.height)
    }
    const moving = new Set<Element>()
    const added = new Set<Element>()
    // A removed node is detached, so what held it is kept to tell where it left from.
    const removed = new Map<Element, Element>()
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        r.addedNodes.forEach((n) => n instanceof Element && added.add(n))
        r.removedNodes.forEach(
          (n) => n instanceof Element && r.target instanceof Element && removed.set(n, r.target),
        )
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    let frame = 0
    const tick = () => {
      for (const a of document.getAnimations()) {
        const target = (a.effect as KeyframeEffect | null)?.target
        if (target) moving.add(target)
      }
      // Until the report: a press that waits on the server starts its motion late.
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''}${el.getAttribute('data-slot') ? `[${el.getAttribute('data-slot')}]` : ''} "${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`
    // Moving: it is, holds or sits in something with a transition or an animation running.
    const moves = (n: Element) => [...moving].some((m) => n.contains(m) || m.contains(n))
    w.__snap = {
      stop: () => {
        observer.disconnect()
        cancelAnimationFrame(frame)
      },
      report: (instant) => {
        cancelAnimationFrame(frame)
        const skipped = (n: Element) => instant.some((s) => n.matches(s) || !!n.closest(s))
        const found: string[] = []
        const roots = (set: Set<Element>) =>
          [...set].filter((n) => ![...set].some((o) => o !== n && o.contains(n)))
        for (const n of roots(added)) {
          if (!n.isConnected || skipped(n)) continue
          const r = n.getBoundingClientRect()
          const onScreen = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
          if (r.width * r.height < AREA || !onScreen || getComputedStyle(n).visibility === 'hidden')
            continue
          if (n.closest('[inert], [hidden], [aria-hidden=true]') || moves(n)) continue
          found.push(`arrived in one frame: ${name(n)}`)
        }
        for (const n of roots(new Set(removed.keys()))) {
          if (n.isConnected || skipped(removed.get(n)!)) continue
          const area = Math.max(
            areas.get(n) ?? 0,
            ...[...n.querySelectorAll('*')].map((c) => areas.get(c) ?? 0),
          )
          if (area >= AREA && !moves(n)) found.push(`left in one frame: ${name(n)}`)
        }
        return found
      },
    }
  })
  await press()
  await page.waitForTimeout(1000)
  return page.evaluate(
    (i) =>
      (window as unknown as { __snap: { report: (i: string[]) => string[] } }).__snap.report(i),
    instant,
  )
}

test.describe('nothing a pointer press causes arrives or leaves in one frame', () => {
  // With reduced motion they all cut, by design: the other tests here hold that.
  test.beforeEach(() => {
    test.skip(test.info().project.name === 'reduced-motion', 'reduced motion cuts them all')
  })

  test('the check flags a block that appears in one frame', async ({ page }) => {
    await go(page, '/inbox')
    await expect(page.getByRole('button', { name: 'Filter' })).toBeVisible()
    const found = await snaps(page, () =>
      page.evaluate(() => {
        const block = document.createElement('div')
        block.style.cssText = 'position:fixed;left:400px;top:300px;width:300px;height:200px'
        block.textContent = 'Appears at once'
        document.body.append(block)
      }),
    )
    // (Something that arrives late with the page may be named too; this block must be.)
    expect(found).toContainEqual(
      expect.stringMatching(/^arrived in one frame: div .*Appears at once/),
    )
  })

  // Each flow is named, and all of them run: a break reports every snap, not only the first.
  const held =
    (page: Page) => async (what: string, press: () => Promise<unknown>, instant?: string[]) =>
      expect.soft(await snaps(page, press, instant), what).toEqual([])

  test('a person, a group, the add form, a name and the Ask box all take their motion', async ({
    page,
  }) => {
    const flow = held(page)
    await go(page, '/settings/people')
    const person = page.getByRole('button', { name: /^TE Tomas Eriksen/ })
    await expect(person).toBeVisible()
    await flow('a person opens', () => person.click())
    await flow('a person closes', () =>
      page
        .getByRole('dialog', { name: 'Tomas Eriksen' })
        .getByRole('button', { name: 'Close' })
        .click(),
    )
    await page.getByRole('button', { name: 'Invite people' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await flow('Invite people closes', () => page.getByRole('button', { name: 'Close' }).click())

    await go(page, '/inbox')
    const group = page.getByRole('button', { name: /^Nothing written yet/ }).first()
    await expect(group).toBeVisible()
    await page.waitForTimeout(300)
    // The pane beside the list follows the card on show: a card that goes with its group is a
    // change of selection, which is the Instant tier.
    const pane = ['[data-pane]']
    await flow('an Inbox group folds', () => group.click(), pane)
    await flow('an Inbox group opens', () => group.click(), pane)

    await go(page, '/definitions/Net%20revenue')
    const add = page.getByRole('button', { name: /^Add what moves Net revenue/ })
    await expect(add).toBeVisible()
    await page.waitForTimeout(300)
    await flow('the add form opens', () => add.click())
    await flow('the add form closes', () => page.getByRole('button', { name: 'Cancel' }).click())
    await add.click()
    await page.keyboard.type('Discount')
    await page.keyboard.press('Enter')
    await page
      .getByPlaceholder(/Why people believe/)
      .fill('Bigger discounts leave less net revenue.')
    await flow('a driver is published', async () => {
      await page.getByRole('button', { name: /^Publish/ }).click()
      await expect(page.getByRole('treeitem', { name: /Discount cost/ })).toBeVisible()
    })
    await page.getByRole('button', { name: 'Add a name' }).click()
    await page.keyboard.type('Revenue after returns')
    await page.keyboard.press('Enter')
    await expect(
      page.locator('[data-chip]').filter({ hasText: 'Revenue after returns' }),
    ).toBeVisible()
    await page.waitForTimeout(400)
    // The toast that says so takes its own motion, held by the toast test above.
    await flow(
      'a name is removed',
      () => page.getByRole('button', { name: 'Remove the other name Turnover' }).click(),
      ['[data-sonner-toast]'],
    )

    await go(page, '/ask')
    const box = page.getByRole('textbox', { name: 'Ask a question' })
    await box.fill('Did discount cost in Norway fall after 9 May?')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('log', { name: 'Questions and answers' })).toBeVisible()
    // The mock reads for a few seconds first: New chat is pressed on a finished answer.
    await expect(page.getByText(/Writing the answer/)).toHaveCount(0, { timeout: 20_000 })
    await page.waitForTimeout(800)
    await flow('New chat', () => page.getByRole('button', { name: 'New chat' }).first().click())
  })
})

/** The glides the page makes while `act` runs: the length and the curve of each translate animation. */
async function glides(page: Page, act: () => Promise<unknown>) {
  await page.evaluate(() => {
    const w = window as unknown as { __glides: Set<string> }
    w.__glides = new Set()
    const t0 = performance.now()
    const tick = () => {
      const panel = document.querySelector('[data-slot=resizable-panel]')
      for (const a of document.getAnimations()) {
        const effect = a.effect as KeyframeEffect | null
        if (effect?.target !== panel || a instanceof CSSTransition) continue
        if (!effect.getKeyframes().some((k) => 'translate' in k)) continue
        const timing = effect.getTiming()
        w.__glides.add(`${String(timing.duration)} ${timing.easing}`)
      }
      if (performance.now() - t0 < 900) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await act()
  await page.waitForTimeout(900)
  return page.evaluate(() => [...(window as unknown as { __glides: Set<string> }).__glides])
}

test('the page glides with the side panel on a press, and moves at once on a key, Back or Forward', async ({
  page,
}) => {
  await go(page, '/definitions/Net%20revenue')
  const row = page.getByRole('button', { name: 'Net revenue in Spain includes VAT' }).first()
  await expect(row).toBeVisible()
  await page.waitForTimeout(400)
  const slow = !(await reduced(page))
  // Opening with a press: 220ms on the panel curve. Closing with one: 150ms on ease-out.
  const opening = await glides(page, () => row.click())
  await expect(page).toHaveURL(/dock=/)
  expect(opening).toEqual(slow ? ['220 cubic-bezier(0.32, 0.72, 0, 1)'] : [])
  const closing = await glides(page, () =>
    page
      .getByRole('button', { name: /^Close/ })
      .last()
      .click(),
  )
  await expect(page).not.toHaveURL(/dock=/)
  expect(closing).toEqual(slow ? ['150 cubic-bezier(0.23, 1, 0.32, 1)'] : [])
  // A key opens and closes it at once.
  await row.focus()
  expect(await glides(page, () => page.keyboard.press('Enter'))).toEqual([])
  await expect(page).toHaveURL(/dock=/)
  const close = page.getByRole('button', { name: /^Close/ }).last()
  await close.focus()
  expect(await glides(page, () => page.keyboard.press('Enter'))).toEqual([])
  await expect(page).not.toHaveURL(/dock=/)
  // So do Back and Forward.
  await row.click()
  await expect(page).toHaveURL(/dock=/)
  await page.waitForTimeout(500)
  expect(await glides(page, () => page.goBack())).toEqual([])
  await expect(page).not.toHaveURL(/dock=/)
  expect(await glides(page, () => page.goForward())).toEqual([])
  await expect(page).toHaveURL(/dock=/)
})

const place = (page: Page, name: string) =>
  page.locator('[data-sidebar="menu-button"]').filter({ hasText: name })
const highlight = (page: Page) => page.locator('.nav-highlight')

test('a press on a place answers at once, and the one highlight travels there', async ({
  page,
}) => {
  await go(page, '/inbox')
  await expect(place(page, 'Context')).toBeVisible()
  await expect(highlight(page)).toHaveAttribute('style', '--selected: 0;')

  // Write the travel down as it starts, so a slow machine cannot let it finish unseen.
  await highlight(page).evaluate((el) => {
    const w = window as unknown as { __travel: string[] }
    w.__travel = []
    ;(el as HTMLElement).ontransitionrun = (e) => {
      if (e.target !== el) return
      const style = getComputedStyle(el)
      w.__travel.push(
        [
          e.propertyName,
          parseFloat(style.transitionDuration) * 1000,
          style.transitionTimingFunction,
        ].join(' | '),
      )
    }
  })
  const box = (await place(page, 'Context').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  // The press is answered by itself: the place pressed is the selected one and the highlight is on
  // its way there, while the address and the page are still the Inbox's.
  await expect(place(page, 'Context')).toHaveAttribute('data-pending', 'true')
  await expect(place(page, 'Context')).toHaveAttribute('data-active')
  await expect(highlight(page)).toHaveAttribute('style', '--selected: 2;')
  expect(new URL(page.url()).pathname).toBe('/inbox')

  const travelled = () =>
    page.evaluate(() => (window as unknown as { __travel: string[] }).__travel)
  // With reduced motion the highlight is in its new place at once, with nothing to run. Otherwise
  // the transitionrun event arrives on the frame after the style changes, so wait for it.
  if (await reduced(page)) {
    expect(await travelled()).toEqual([])
  } else {
    await expect.poll(travelled).toEqual(['translate | 150 | cubic-bezier(0.77, 0, 0.175, 1)'])
  }

  await page.mouse.up()
  await expect(page.locator('main tbody tr').first()).toBeVisible()
  await expect(place(page, 'Context')).not.toHaveAttribute('data-pending')
})

test('Back after a press follows the address, not the press', async ({ page }) => {
  await go(page, '/inbox')
  await expect(place(page, 'Context')).toBeVisible()
  const box = (await place(page, 'Context').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.up()
  await expect(page).toHaveURL(/\/context/)
  await expect(highlight(page)).toHaveAttribute('style', '--selected: 2;')
  await page.waitForTimeout(500)

  await page.goBack()
  await expect(page).toHaveURL(/\/inbox/)
  await expect(place(page, 'Inbox')).toHaveAttribute('data-active')
  await expect(place(page, 'Context')).not.toHaveAttribute('data-active')
  await expect(place(page, 'Context')).not.toHaveAttribute('data-pending')
  await expect(highlight(page)).toHaveAttribute('style', '--selected: 0;')
})

test('a press whose move never comes gives the sidebar back to the address', async ({ page }) => {
  await go(page, '/context/itm_norway_stop/edit')
  await page.getByRole('textbox', { name: 'What agents should know' }).click()
  await page.keyboard.insertText(' A sentence that nobody has saved.')
  await expect(place(page, 'Inbox')).toBeVisible()

  const box = (await place(page, 'Inbox').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(place(page, 'Inbox')).toHaveAttribute('data-pending', 'true')
  await page.waitForTimeout(600)
  await expect(place(page, 'Inbox')).toHaveAttribute('data-pending', 'true')
  await page.mouse.up()

  const ask = page.getByRole('dialog', { name: 'Leave without saving?' })
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Keep editing' }).click()
  await expect(page).toHaveURL(/\/context\/itm_norway_stop\/edit/)
  await expect(place(page, 'Inbox')).not.toHaveAttribute('data-pending')
  await expect(place(page, 'Inbox')).not.toHaveAttribute('data-active')
  await expect(place(page, 'Context')).toHaveAttribute('data-active')
  await expect(highlight(page)).toHaveAttribute('style', '--selected: 2;')
})

test('from the keyboard the highlight is simply in its new place', async ({ page }) => {
  await go(page, '/inbox')
  await expect(place(page, 'Definitions')).toBeVisible()
  await place(page, 'Definitions').focus()
  await page.keyboard.press('Enter')
  await expect(place(page, 'Definitions')).toHaveAttribute('data-active')
  await expect(highlight(page)).toHaveAttribute('style', '--selected: 3;')
  await expect(highlight(page)).not.toHaveAttribute('data-travel')
  expect(await highlight(page).evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s')
})

/** A recorded question the mock answers Checked. Not an example: an example's question opens it as a chat. */
const CHECKED = 'Did discount cost in Norway fall after 9 May?'

/**
 * Every tick that draws itself on the page from its first frame on, as "duration after delay" in
 * ms: a transition of a check's stroke, read when it starts.
 */
async function watchTicks(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { ticks: string[] }
    w.ticks = []
    document.addEventListener('transitionrun', (e) => {
      if (e.propertyName !== 'stroke-dashoffset') return
      const s = getComputedStyle(e.target as Element)
      w.ticks.push(
        `${parseFloat(s.transitionDuration) * 1000} after ${parseFloat(s.transitionDelay) * 1000}`,
      )
    })
  })
}

/** The ticks drawn so far, once any that just started has had time to run. */
async function ticksDrawn(page: Page) {
  await page.waitForTimeout(600)
  return page.evaluate(() => (window as unknown as { ticks: string[] }).ticks)
}

/** How each part of a read line comes in: its animation, how long it takes and after how long. */
const arrivals = (line: Locator) =>
  line.evaluate((el) =>
    [...el.children].map((c) => {
      const s = getComputedStyle(c)
      return `${s.animationName} ${parseFloat(s.animationDuration) * 1000} after ${parseFloat(s.animationDelay) * 1000}`
    }),
  )

test('a Checked that comes while you watch draws its tick, and the question was read a part at a time', async ({
  page,
}) => {
  await watchTicks(page)
  await go(page, '/ask?n=tick')
  const box = page.getByRole('textbox', { name: 'Ask a question' })
  await box.click()
  await box.pressSequentially(CHECKED)
  await box.press('Enter')
  const log = page.getByRole('log')
  // The mock reads for a few seconds before it answers.
  await expect(log.getByRole('button', { name: 'Checked', exact: true })).toBeVisible({
    timeout: 15_000,
  })
  const still = await reduced(page)
  // Once, as the badge shows after the last word: 90 ms, then 320 ms. Never while out of sight.
  expect(await ticksDrawn(page)).toEqual(still ? [] : ['320 after 90'])
  const check = log.locator('svg.tick-draw path:last-child')
  await expect(check).toHaveCount(1)
  expect(await check.evaluate((el) => getComputedStyle(el).strokeDashoffset)).toBe('0px')
  // "Read as", each chip and Change: 150 ms fades, 30 ms apart.
  const line = log.locator('p').filter({ has: page.getByText('Read as', { exact: true }) })
  const parts = await arrivals(line)
  expect(parts.length).toBeGreaterThanOrEqual(3)
  if (still) for (const part of parts) expect(part).toMatch(/ 0 after 0$/)
  else expect(parts).toEqual(parts.map((_, i) => `enter 150 after ${Math.min(i, 6) * 30}`))
})

test('a Checked from the history is simply there, and so is how its question was read', async ({
  page,
}) => {
  await watchTicks(page)
  await go(page, '/ask?example=grounded')
  const log = page.getByRole('log')
  await expect(log.getByRole('button', { name: 'Checked', exact: true })).toBeVisible()
  expect(await ticksDrawn(page)).toEqual([])
  await expect(log.locator('svg.tick-draw').first()).not.toHaveAttribute('data-arrive')
  const line = log
    .locator('p')
    .filter({ has: page.getByText('Read as', { exact: true }) })
    .first()
  for (const part of await arrivals(line)) expect(part).toMatch(/^none /)
})

test("waiting on the agent's first call has the working mark in ink, and its call draws the tick", async ({
  page,
}) => {
  await watchTicks(page)
  await page.clock.install()
  await go(page, '/settings/agents')
  const live = page.getByRole('status').filter({ hasText: /connected|connect…/i })
  await page.getByRole('radio', { name: 'Claude Code', exact: true }).click()
  await page.getByRole('button', { name: 'Copy prompt' }).click()
  await expect(live).toContainText('Waiting for your agent to connect…')
  // The working mark, never the accent, and no generic spinner.
  const mark = live.locator('svg[data-working]')
  await expect(mark).toHaveClass(/text-muted-foreground/)
  await expect(live.locator('.animate-spin')).toHaveCount(0)
  await page.clock.runFor(9_000)
  await expect(live).toContainText('Connected: Claude Code')
  await expect(mark).toHaveCount(0)
  await expect(live.locator('svg.tick-draw')).toHaveAttribute('data-arrive')
  expect(await ticksDrawn(page)).toEqual((await reduced(page)) ? [] : ['320 after 90'])
  // An agent already connected when the line shows: the tick is simply there.
  await go(page, '/settings/agents?connect=connected')
  await expect(live).toContainText('Connected')
  await expect(live.locator('svg.tick-draw')).not.toHaveAttribute('data-arrive')
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('the dock and overlays are there at once, and content still fades in', async ({ page }) => {
    await go(page, '/context')
    await expect(page.locator('tbody tr').first()).toBeVisible()
    await moveTo(page, '/context?dock=context.itm_ra39ow6c')
    const dock = page.locator('.dock-enter').first()
    await expect(dock).toBeVisible()
    expect(await dock.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s')
    expect(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--dur-fade').trim(),
      ),
    ).toBe('90ms')
    await page
      .getByRole('region', { name: 'Context' })
      .getByRole('button', { name: 'Jon Abara', exact: true })
      .click()
    // A click on an owner's name opens their sheet, an overlay that is there at once too.
    const sheet = page.getByRole('dialog', { name: 'Jon Abara' })
    await expect(sheet).toBeVisible()
    expect(await sheet.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s')
  })
})
