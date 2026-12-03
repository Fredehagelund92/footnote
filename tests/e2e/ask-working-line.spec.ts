import type { Page } from '@playwright/test'
import { expect, go, mode, test } from './go.ts'

// Ask's working line (FR-720.9, docs/design/motion.md): one line above the answer from the first
// read to the last word. While Ask reads it is the working mark and the read under way, and a read
// that finishes only swaps its icon: the words keep their place, their size and the line's height.
// Once the answer starts, the same line says What Ask read, above the state, and opens to each
// read in its one sentence. On the mock each read of the recorded turn comes under way, then done
// (src/web/api/mock/ask-live.ts), on a clock the test moves.

/** A recorded question the mock reads twice for: get_context, then find_context. */
const QUESTION = 'Why did orders in Norway drop in August?'
/** Another, asked first, so the loop answer's own code is in before the reads the test watches. */
const FIRST = 'Did discount cost in Norway fall after 9 May?'

/** Where the working line's words are, how big, and what they say. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const turn = [...document.querySelectorAll('[data-turn]')].at(-1)
    const words = turn?.querySelector('[data-working-line] [data-words]')
    if (!words) return null
    const box = words.getBoundingClientRect()
    return {
      text: words.textContent ?? '',
      left: Math.round(box.left),
      height: Math.round(box.height),
      font: getComputedStyle(words).fontSize,
      working: !!words.parentElement?.querySelector('svg[data-working]'),
    }
  })

test('a read that finishes only swaps its icon, and the line becomes What Ask read', async ({
  page,
}) => {
  test.skip(mode === 'http', "the reads on the mock's own clock are the mock's")
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 1000)
  await go(page, '/ask?n=working-line')
  const box = page.getByRole('textbox', { name: 'Ask a question' })
  // Time moves only in small steps, so each read stays on screen until the test has seen it.
  while (!(await box.isVisible())) await page.clock.runFor(50)
  const ask = async (question: string) => {
    await box.click()
    await box.pressSequentially(question)
    await box.press('Enter')
  }
  await ask(FIRST)
  const good = page.getByRole('button', { name: 'Good answer' })
  while (!(await good.isVisible())) await page.clock.runFor(50)
  await ask(QUESTION)
  // Each state of the line, as the clock moves, until the answer is in.
  const seen: NonNullable<Awaited<ReturnType<typeof measure>>>[] = []
  for (let ms = 0; ms < 3000; ms += 50) {
    const now = await measure(page)
    if (now && now.text !== seen.at(-1)?.text) seen.push(now)
    if (now?.text === 'What Ask read') break
    await page.clock.runFor(50)
  }
  expect(seen.map((s) => s.text)).toEqual([
    'Reading the context…',
    'Looking up what applies to “Why did orders in Norway drop in August?”…',
    'Searching the context for “Why did orders in Norway drop in August?”…',
    'Writing the answer…',
    'What Ask read',
  ])
  // The same place, size and height all the way: only the icon changes.
  for (const s of seen)
    expect({ ...s, text: '', working: false }).toEqual({ ...seen[0]!, text: '', working: false })
  expect(seen.map((s) => s.working)).toEqual([true, true, true, true, false])
  const turn = page.locator('[data-turn]').last()
  const line = turn.getByRole('button', { name: /^What Ask read · 2$/ })
  // Above the state, closed, opening to the two reads in the words of the turn, each row's words
  // where the line's are.
  const top = async (text: RegExp) => (await turn.getByText(text).first().boundingBox())!.y
  expect(await top(/^What Ask read$/)).toBeLessThan(await top(/^Conflict$/))
  await expect(line).toHaveAttribute('aria-expanded', 'false')
  await line.click()
  const rows = turn.locator('[data-working-line] + * li')
  await expect(rows).toHaveCount(2)
  const row = (await rows.first().locator('span').nth(1).boundingBox())!
  expect(Math.round(row.x)).toBe(seen[0]!.left)
  await expect(rows.first()).toHaveCSS('font-size', '14px')
})
