import type { Page } from '@playwright/test'
import { expect, go, mode, test } from './go.ts'

// J113: a pick in the Context list's Filter moves the rows to their new places in a view
// transition, with the picker still open over them. A moving row takes a picture of its own, and a
// row that comes into sight with the move has a picture of the new list only, which a transition
// draws after every picture of the old one: the moving rows go under every other picture, so no
// row's title ever paints over the picker. The journey looks at what is really drawn: each frame
// of the move, the picker's names must be as they were before the pick. On a phone Filter is a
// sheet over the list, and a pick there changes the list at once, with nothing moving under it.

/** A frame the browser drew: when (seconds since the epoch) and its picture. */
type Shot = { at: number; png: string }

/** Filter, open on Status, with Draft in sight. */
async function openStatus(page: Page) {
  await go(page, '/context')
  const count = page.getByText(/ of \d+ context items$|^\d+ context items$/)
  await expect(count).toBeVisible()
  // The count is drawn with the page's frame; the rows come a frame later (a deferred value). A
  // pick made before them has no row to move, and no transition of rows to look at.
  await expect(page.locator('[data-vt-move]').first()).toBeVisible()
  await page.getByRole('button', { name: /^Filter(?! by)/ }).click()
  await page.getByRole('option', { name: /^Status/ }).click()
  return page.getByRole('option', { name: /^Draft/ })
}

test('on a phone a pick in the Filter sheet changes the list at once', async ({ page }) => {
  test.skip(mode === 'http', 'The drafts are the mock demo’s.')
  await page.setViewportSize({ width: 390, height: 844 })
  const draft = await openStatus(page)
  await page.evaluate(() => {
    const w = window as unknown as { moved: boolean }
    w.moved = false
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = ((...a: Parameters<typeof start>) => {
      w.moved = true
      return start(...a)
    }) as typeof document.startViewTransition
  })
  await draft.click()
  await expect(draft).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/[?&]status=draft(&|$)/)
  expect(await page.evaluate(() => (window as unknown as { moved: boolean }).moved)).toBe(false)
})

test('the Filter picker stays over the rows while a pick moves them', async ({ page }) => {
  test.skip(mode === 'http', 'The drafts are the mock demo’s.')
  await page.setViewportSize({ width: 1440, height: 900 })
  const draft = await openStatus(page)
  // Ticked first, so the list is short: unticking then brings rows from out of sight into it,
  // under the picker, the case that drew their titles over it.
  await draft.click()
  await expect(draft).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('html')).not.toHaveAttribute('data-vt', /./)
  await draft.hover()
  await page.waitForTimeout(300)

  // The picker's names: the left of it, clear of the counts and ticks a pick changes, and of the
  // line of the item picked, which is drawn anew.
  const menu = (await page.locator('[data-slot=popover-content]').boundingBox())!
  const picked = (await draft.boundingBox())!
  const clip = {
    x: Math.round(menu.x) + 4,
    y: Math.round(menu.y) + 4,
    width: Math.round(menu.width * 0.6),
    height: Math.round(menu.height) - 8,
    from: Math.floor(picked.y - menu.y - 4),
    to: Math.ceil(picked.y + picked.height - menu.y - 4),
  }

  // When the move runs, on the same clock as the frames.
  await page.evaluate(() => {
    const w = window as unknown as { move: { from: number; to?: number } | null }
    w.move = null
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = ((...a: Parameters<typeof start>) => {
      const t = start(...a)
      const move = { from: Date.now() / 1000 } as { from: number; to?: number }
      w.move = move
      void t.finished.finally(() => (move.to = Date.now() / 1000))
      return t
    }) as typeof document.startViewTransition
  })
  const cdp = await page.context().newCDPSession(page)
  const shots: Shot[] = []
  cdp.on('Page.screencastFrame', (f) => {
    shots.push({ at: f.metadata.timestamp ?? 0, png: f.data })
    void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  })
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
  await page.waitForTimeout(300)
  await draft.click()
  await expect(draft).toHaveAttribute('aria-selected', 'false')
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { move: { to?: number } | null }).move?.to),
    )
    .toBeTruthy()
  await cdp.send('Page.stopScreencast')
  const move = await page.evaluate(
    () => (window as unknown as { move: { from: number; to: number } }).move,
  )
  // The last frame before the pick, and those drawn while the rows moved.
  const before = shots.filter((s) => s.at < move.from).at(-1)
  expect(before, 'a frame drawn before the pick').toBeDefined()
  const during = shots.filter((s) => s.at >= move.from && s.at <= move.to)
  expect(during.length, 'frames drawn while the rows moved').toBeGreaterThan(2)

  // How many of the picker's pixels each frame drew otherwise than before the pick.
  const changed = await page.evaluate(
    async ({ before, during, clip }) => {
      const pixels = async (png: string) => {
        const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
        const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
        const canvas = new OffscreenCanvas(clip.width, clip.height)
        const g = canvas.getContext('2d')!
        g.drawImage(image, -clip.x, -clip.y)
        return g.getImageData(0, 0, clip.width, clip.height).data
      }
      const was = await pixels(before)
      const out: number[] = []
      for (const png of during) {
        const now = await pixels(png)
        let n = 0
        for (let i = 0; i < now.length; i += 4) {
          const row = Math.floor(i / 4 / clip.width)
          if (row >= clip.from && row < clip.to) continue
          const d = Math.abs(
            now[i]! + now[i + 1]! + now[i + 2]! - was[i]! - was[i + 1]! - was[i + 2]!,
          )
          if (d > 120) n++
        }
        out.push(n)
      }
      return out
    },
    { before: before!.png, during: during.map((s) => s.png), clip },
  )
  // A row drawn over the picker is there for the whole move, frame after frame. A busy machine
  // can draw a single frame before the picker's new picture (its counts changed) is ready, the
  // old one half faded; the next frame has it.
  const over = changed.map((n) => n >= 20)
  expect(
    over.some((o, i) => o && over[i + 1]),
    `picker pixels drawn over, frame by frame: ${changed.join(' ')}`,
  ).toBe(false)
  // The picker is still open once the rows are in place.
  await expect(draft).toBeVisible()
})
