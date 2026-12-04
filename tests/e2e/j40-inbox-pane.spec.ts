import { card, cardIn, claimsToCheck, expect, go, mode, onMockOnly, test } from './go.ts'
import type { Locator, Page } from '@playwright/test'

// J40: the Inbox pane opens on the suggestion itself (decided 3 December 2026). The sender's reason
// leads in their words, then the item as agents will read it, its change marked in place and what
// stays the same in one line; what needs a look is named (the details to compare, the published
// item about the same thing, with the question of how they relate). What agents will say lists
// the items agents get, folded under it, with every field and the text. Its one button is named
// for the decision, with Enter beside it and the words that say what follows. A card with no
// suggestion (a check date, an alert, a report) keeps the folded layout: its point, its folds and
// its decision.

const pane = (page: Page) =>
  page.getByRole('region', { name: /./ }).filter({
    has: page.getByRole('button', { name: 'Previous' }),
  })
/** Where a box sits, read again while the pane lays itself out after a resize. */
const top = async (l: Locator) => (await l.boundingBox())?.y ?? Number.NaN

test('a change opens on its reason and the item as agents will read it, the change marked in place', async ({
  page,
}) => {
  await go(page, `/inbox?card=${card('sug-ines')}`)
  const p = pane(page)
  await expect(
    p.getByRole('heading', { level: 2, name: 'Units sold excludes test accounts' }),
  ).toBeVisible()
  await expect(p.getByText('Suggestion', { exact: true })).toBeVisible()
  // Her reason, in her words, under her name: never folded.
  await expect(p.getByText("Why, in Ines's words")).toBeVisible()
  await expect(
    p.getByText(/The returns team started its own test accounts in October/),
  ).toBeVisible()
  // The item as agents will read it: the words that go struck through, the new ones underlined.
  const item = p.getByRole('region', { name: 'As agents will read it, with the changes marked' })
  await expect(item.locator('del').filter({ hasText: '312' })).toBeVisible()
  await expect(item.locator('ins').filter({ hasText: '340' })).toBeVisible()
  await expect(item.locator('ins').filter({ hasText: /From 1 October 2026/ })).toBeVisible()
  // What it leaves alone, in one line.
  await expect(item.getByText(/^Unchanged: applies to Units sold, Norway/)).toBeVisible()
  // The old box of two answers is gone, and so is a count of items as a lead.
  await expect(p.getByText('Agents say today')).toHaveCount(0)
  // What agents will say is folded under it, and lists the items agents get.
  const say = p.getByRole('button', { name: /^What agents will say/ })
  await expect(say).toHaveAttribute('aria-expanded', 'false')
  await say.click()
  await expect(say).toHaveAttribute('aria-expanded', 'true')
  await expect(p.getByText('Units sold excludes test accounts').last()).toBeVisible()
  await expect(p.getByText('New words', { exact: true })).toBeVisible()
  // Every field and the text, as the review compares them, every change at once.
  const all = p.getByRole('button', { name: /^All fields and the text/ })
  await expect(all).toHaveAttribute('aria-expanded', 'false')
  await all.click()
  await expect(all).toHaveAttribute('aria-expanded', 'true')
  const fields = p.getByRole('region', { name: 'Fields' })
  const text = p.getByRole('region', { name: 'Text' })
  await expect(fields).toBeVisible()
  await expect(text).toBeVisible()
  await expect(fields.getByRole('row', { name: 'Source, changed' })).toBeVisible()
  await expect(p.getByText(/^\d+ of \d+$/)).toHaveCount(0)
  // The decision says what follows, and never with a zero count: a change gives agents new words.
  await expect(
    p.getByText(/^(\d+ questions? a week would get the new words|Agents would get the new words)$/),
  ).toBeVisible()
  await expect(p.getByText(/\b0 (questions?|times)\b/)).toHaveCount(0)
})

test('a new item that is about the same thing as a published one names it, and asks how they relate', async ({
  page,
}) => {
  await go(page, `/inbox?card=${card('sug-sofia-clash')}`)
  const p = pane(page)
  await expect(p.getByText('Overlaps', { exact: true })).toBeVisible()
  // The item first, as agents will read it.
  await expect(p.getByRole('region', { name: 'As agents will read it' })).toContainText(
    'leave out store credit and gift cards',
  )
  // Only the published items about the same thing, each by name, with its question in place.
  await expect(p.getByText('About the same thing as 2 published items')).toBeVisible()
  const credit = p.getByRole('region', {
    name: 'About the same thing as “Norway orders count store credit”',
  })
  await expect(credit.getByText('Published', { exact: true })).toBeVisible()
  await expect(credit.getByText('Suggested', { exact: true })).toBeVisible()
  const question = credit.getByRole('radiogroup', {
    name: 'How does it relate to “Norway orders count store credit”?',
  })
  await expect(
    question.getByRole('radio', { name: 'They are about different things' }),
  ).toBeChecked()
  // The stop of online sales applies to Orders in Norway too, but is not about the same thing.
  await expect(
    p.getByRole('region', { name: /About the same thing as “Online sales to Norway/ }),
  ).toHaveCount(0)
  const more = p.getByRole('button', { name: /^1 more item applies to/ })
  await more.click()
  await expect(p.getByText('Online sales to Norway stopped on 4 August 2026').last()).toBeVisible()
  // The answer given here is the review's: it opens on it, and Publish sends it.
  await question.getByRole('radio', { name: 'It replaces it' }).click()
  await expect(p.getByText('Unless you choose, nothing published changes')).toBeVisible()
  await p.getByRole('button', { name: "Compare with what's published" }).click()
  await expect(page).toHaveURL(new RegExp(`/inbox/${cardIn('sug-sofia-clash')}/review`))
  await expect(
    page.getByRole('button', {
      name: 'How this relates to Norway orders count store credit: Replaces it',
    }),
  ).toBeVisible()
})

test('a new item an agent wrote names the details to compare beside what the source says', async ({
  page,
}) => {
  await go(page, `/inbox?card=${card('sug-agent')}`)
  const p = pane(page)
  const details = p.getByRole('region', {
    name: `${claimsToCheck('sug-agent')} details to compare with the source`,
  })
  await expect(details.getByRole('columnheader', { name: 'It says' })).toBeVisible()
  await expect(details.getByRole('columnheader', { name: 'The source says' })).toBeVisible()
  await expect(details.getByText('Check', { exact: true }).first()).toBeVisible()
  await expect(details.getByText(/^The source, /)).toBeVisible()
  // Nothing an agent wrote reads as checked before anyone compared it.
  await expect(p.getByText('Checked', { exact: true })).toHaveCount(0)
})

test('an archive its sender took back leads with their words, and closes in the pane', async ({
  page,
}) => {
  await go(page, `/inbox?card=${card('sug-lars-retire')}`)
  const p = pane(page)
  await expect(p.getByText('Withdrawn', { exact: true })).toBeVisible()
  await expect(p.getByText('Lars took it back')).toBeVisible()
  await expect(p.getByText(/I'll suggest new dates instead of archiving it/).first()).toBeVisible()
  await expect(
    p.getByText(
      'The item stays published as it is. Closing this suggestion changes nothing for agents.',
    ),
  ).toBeVisible()
  // It no longer says it archives anything, and shows nothing agents would get instead.
  await expect(p.getByText(/^Archives a context item/)).toHaveCount(0)
  await expect(p.getByRole('button', { name: /^What agents will say/ })).toHaveCount(0)
  await expect(p.getByText('Nothing changes for agents', { exact: true })).toBeVisible()
  await p.getByRole('button', { name: 'Close the suggestion' }).click()
  await expect(page.getByText('Nothing changes: the context item stays live.')).toBeVisible()
  await expect(
    pane(page).getByRole('heading', {
      level: 2,
      name: 'Data for Orders before 19 January 2026 is not reliable',
    }),
  ).toHaveCount(0)
})

test('a Nothing written yet card shows what agents asked about, and the draft as agents would read it', async ({
  page,
}) => {
  await go(page, `/inbox?card=${card('gap-spain')}`)
  const p = pane(page)
  await expect(
    p.getByRole('heading', { level: 2, name: 'Orders in Spain, October 2026' }),
  ).toBeVisible()
  // What agents asked about, never their words, which are not kept.
  await expect(p.getByText('Agents asked about', { exact: true })).toBeVisible()
  await expect(
    p.getByText(mode === 'http' ? /Spain/ : 'Spain', { exact: mode !== 'http' }).first(),
  ).toBeVisible()
  await expect(p.getByText(/\b0 times\b/)).toHaveCount(0)
  // The draft in a dashed frame: nobody wrote it, nobody checked it.
  await expect(p.getByRole('region', { name: 'A draft, nobody has checked it' })).toBeVisible()
  const say = p.getByRole('button', { name: /^What agents will say/ })
  await say.click()
  // The draft is the one item agents would get, marked new.
  await expect(p.getByRole('listitem').filter({ hasText: /^New: / })).toHaveCount(1)
  await expect(p.getByRole('button', { name: 'Not something we write down' })).toBeVisible()
  await expect(p.getByRole('button', { name: 'Check the first version' })).toBeVisible()
})

test('a Nothing written yet card with no draft says how often agents asked, by week, never what', async ({
  page,
}) => {
  await onMockOnly('Nothing written yet cards without a draft', async () => {
    await go(page, `/inbox?card=${card('gap-returns')}`)
    const p = pane(page)
    await expect(
      p.getByRole('heading', { level: 2, name: 'Returns in United Kingdom, August 2026' }),
    ).toBeVisible()
    await expect(p.getByText('Agents found nothing 27+ times since 2 Sept 2026.')).toBeVisible()
    await expect(p.getByText('The last time was 8 Oct 2026.')).toBeVisible()
    // The weeks are a picture read out in words, a hidden one as fewer than 5; nothing is pressed.
    await expect(p.getByRole('img', { name: /by week from Monday/ })).toHaveAccessibleName(
      /week of 5 Oct 2026, fewer than 5; week of 12 Oct 2026, none; this week, none\.$/,
    )
    await expect(
      p.getByText(
        'Each bar is a week, from Monday. A dashed bar is fewer than 5. A week with none has no bar.',
      ),
    ).toBeVisible()
    // No fold, no guess at where it belongs, and no line that says when the card opened.
    await expect(p.getByRole('button', { name: 'What agents asked' })).toHaveCount(0)
    await expect(p.getByText(/probably belongs|From what agents asked/)).toHaveCount(0)
    // Asked only this week: the line under the title already counts it, so no bars.
    await go(page, `/inbox?card=${card('gap-germany')}`)
    await expect(p.getByText('Agents found nothing 6 times since 20 Oct 2026.')).toBeVisible()
    await expect(p.getByRole('img', { name: /by week from Monday/ })).toHaveCount(0)
  })
})

test('a card with no suggestion keeps its point, its folds and its decision', async ({ page }) => {
  await go(page, `/inbox?demo=week&card=${card('check-returns')}`)
  const p = pane(page)
  const title = 'Returns changed definition on 28 April 2026'
  await expect(p.getByRole('heading', { level: 2, name: title })).toBeVisible()
  await expect(p.getByText('Needs a recheck', { exact: true })).toBeVisible()
  await expect(p.getByRole('button', { name: /^What agents will say/ })).toHaveCount(0)
  // The context item is open on a check, so its text is there to judge; its row says what it is.
  const item = p.getByRole('button', { name: `The context item: ${title}`, exact: true })
  await expect(item).toHaveAttribute('aria-expanded', 'true')
  await expect(item).toHaveAccessibleDescription(/^Context item - Rule - Sales - owned by /)
  // Opened, it leads to the item's page, as the card's own decisions don't.
  await expect(p.getByRole('link', { name: 'Open the context item' })).toHaveAttribute(
    'href',
    /^\/context\/[^/]+$/,
  )
  // The foot holds Update it, More and the one primary: Archive and Ask someone who knows wait in
  // More, each with a line that says what it does.
  await expect(p.getByRole('button', { name: 'Update it', exact: true })).toBeVisible()
  await expect(p.getByRole('button', { name: 'Archive', exact: true })).toHaveCount(0)
  await p.getByRole('button', { name: 'More', exact: true }).click()
  const menu = page.getByRole('menu', { name: 'More' })
  const items = menu.getByRole('menuitem')
  await expect(items).toHaveCount(2)
  await expect(items.nth(0)).toHaveAccessibleName(
    'Ask someone who knows Copies a link. Nothing is sent for you.',
  )
  // Archive is last, below a line, and says it can be undone.
  await expect(items.nth(1)).toHaveAccessibleName(
    'Archive Agents stop getting it. You can undo it.',
  )
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(p.getByText('It counts as checked today, by you')).toBeVisible()
  // Deciding: the outcome says so with Undo, and the next card that needs you opens.
  await p.getByRole('button', { name: 'Still true' }).click()
  await expect(page.getByText('Checked: still true')).toBeVisible()
  await expect(pane(page).getByRole('heading', { level: 2, name: title })).toHaveCount(0)
})

test("a report opens its item's words, and leaves out the way to its page: the card's decision is that way", async ({
  page,
}) => {
  await go(page, `/inbox?demo=week&card=${card('flag-germany')}`)
  const p = pane(page)
  // What is reported is the item's words, so they are there at once, as on a recheck.
  const item = p.getByRole('button', { name: /^The context item: / })
  await expect(item).toHaveAttribute('aria-expanded', 'true')
  await expect(p.getByRole('link', { name: 'Open the context item' })).toHaveCount(0)
  await expect(p.getByRole('button', { name: 'Open the context item' })).toBeVisible()
})

test('a published item and the suggestion stand side by side from 560 px of pane, one above the other below it', async ({
  page,
}) => {
  await go(page, `/inbox?card=${card('sug-sofia-clash')}`)
  const pair = pane(page).getByRole('region', {
    name: 'About the same thing as “Norway orders count store credit”',
  })
  const published = pair.getByText('Published', { exact: true })
  const suggested = pair.getByText('Suggested', { exact: true })
  // At 1440 the pane is about 650 px wide: two columns, their labels on one line.
  await expect(published).toBeVisible()
  await expect.poll(async () => (await top(suggested)) - (await top(published))).toBe(0)
  // A narrower window gives the pane under 560 px: the suggestion goes under the published item.
  await page.setViewportSize({ width: 1100, height: 900 })
  await expect.poll(async () => (await top(suggested)) - (await top(published))).toBeGreaterThan(40)
  // On a phone the pane is the screen, and they stack too, with no sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(async () => (await top(suggested)) - (await top(published))).toBeGreaterThan(40)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('the primary shows its key, and the keyboard reaches the folds before the decisions', async ({
  page,
}) => {
  await go(page, `/inbox?card=${card('gap-spain')}`)
  const p = pane(page)
  const primary = p.getByRole('button', { name: 'Check the first version', exact: true })
  // The body loads with the card: its folds are there before the keyboard goes through them.
  await expect(p.getByRole('button', { name: /^What agents will say/ })).toBeVisible()
  // The key is in sight without a hover, and said as the button's shortcut, not as its name.
  await expect(primary.getByText('Enter')).toBeVisible()
  await expect(primary).toHaveAttribute('aria-keyshortcuts', 'Enter')
  // From Next, Tab goes through the folds, then the secondary decision, then the primary.
  await p.getByRole('button', { name: 'Next' }).focus()
  const order: string[] = []
  for (let i = 0; i < 30 && !order.includes('Check the first version'); i++) {
    await page.keyboard.press('Tab')
    const name = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      return el?.getAttribute('aria-label') ?? el?.innerText.split('\n')[0]?.trim() ?? ''
    })
    order.push(name)
  }
  const at = (name: string) => order.indexOf(name)
  expect(at('What agents will say'), order.join(' > ')).toBeGreaterThan(-1)
  expect(at('What agents will say')).toBeLessThan(at('Not something we write down'))
  expect(at('Not something we write down')).toBeLessThan(at('Check the first version'))
  // Enter, with nothing in focus, takes the primary decision.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/inbox/${cardIn('gap-spain')}/review`))
})

test('the review quick view in the dock has the same head, item and decision', async ({ page }) => {
  test.skip(mode === 'http', 'the dock reads the same review; the Inbox journeys cover http')
  await go(page, '/inbox?dock=review.sug-sofia-clash')
  const dock = page.getByRole('region', { name: 'Review' })
  await expect(
    dock.getByRole('heading', { level: 2, name: /Norway orders leave out store credit/ }),
  ).toBeVisible()
  await expect(dock.getByRole('region', { name: 'As agents will read it' })).toBeVisible()
  await expect(
    dock.getByRole('radiogroup', {
      name: 'How does it relate to “Norway orders count store credit”?',
    }),
  ).toBeVisible()
  await dock.getByRole('button', { name: "Compare with what's published" }).click()
  await expect(page).toHaveURL(/\/inbox\/sug-sofia-clash\/review/)
})

test('a card’s foot holds three controls at most, and one of them is filled', async ({ page }) => {
  const foot = async (id: string) => {
    await go(page, `/inbox?demo=week&card=${card(id)}`)
    return pane(page).locator('[data-slot="pane-foot"]')
  }
  for (const id of ['check-returns', 'flag-germany', 'sug-ines']) {
    const f = await foot(id)
    await expect(f.getByRole('button').and(f.locator('[data-primary]'))).toHaveCount(1)
    expect(await f.getByRole('button').count(), id).toBeLessThanOrEqual(3)
  }
  // Nothing written yet: the one that waits on the owners keeps its own button, the link is in More.
  await onMockOnly('a Nothing written yet card without a draft', async () => {
    const f = await foot('gap-germany')
    await expect(f.getByRole('button', { name: 'Not something we write down' })).toBeVisible()
    await expect(f.getByRole('button', { name: 'Ask someone who knows' })).toHaveCount(0)
    await f.getByRole('button', { name: 'More', exact: true }).click()
    await expect(page.getByRole('menuitem', { name: /^Ask someone who knows/ })).toBeVisible()
    await page.keyboard.press('Escape')
    expect(await f.getByRole('button').count()).toBe(3)
  })
})
