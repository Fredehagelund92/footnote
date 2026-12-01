import type { Page } from '@playwright/test'
import { card, expect, go, onMockOnly, test } from './go.ts'

// J187, who reported it, as Jon, an owner of Sales. A Reported card says at a glance who sent it,
// from where and when: their face and their name in full ink, then "reported it as wrong, from Ask"
// and the day, with the words they sent quoted under their name. The name is said once in the
// pane: the question they asked and the words they suggest no longer repeat it. An agent's report
// names the kind of agent (Claude Code), never a person; a person whose name is gone is Someone.
// The row in the list says who too. At 1440 and 390, in light and dark.

const pane = (page: Page) =>
  page.getByRole('region', { name: /./ }).filter({
    has: page.getByRole('button', { name: 'Previous' }),
  })

/** The reporter's line and their words, the first figure of the pane's head. */
const reporter = (page: Page) => pane(page).locator('header figure').first()
/** The words of the reporter's line beside their face, which is hidden from a screen reader. */
const said = (page: Page) => reporter(page).locator('figcaption > span:not([aria-hidden])')

for (const { name, viewport } of [
  { name: '1440', viewport: { width: 1440, height: 900 } },
  { name: '390', viewport: { width: 390, height: 844 } },
] as const)
  for (const theme of ['light', 'dark'] as const) {
    test(`${name}, ${theme}: a report from Ask says who sent it, from where and when, above their words`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await go(page, `/inbox?card=${card('flag-germany')}&theme=${theme}`)
      const p = pane(page)
      const who = reporter(page)
      await expect(said(page)).toHaveText(
        /^Maria Lindqvist reported it as (unclear|wrong), from Ask, \S/,
      )
      await expect(who.locator('blockquote')).toHaveText('Is this Germany only, or every market?')
      // Her name is in the ink of the words, not the muted line around it.
      const ink = (text: string) =>
        who.getByText(text, { exact: true }).evaluate((el) => getComputedStyle(el).color)
      const heading = await p
        .getByRole('heading', { level: 2, name: 'Orders lags by one day in the source tool' })
        .evaluate((el) => getComputedStyle(el).color)
      expect(await ink('Maria Lindqvist')).toBe(heading)
      // Her words sit under her name, past her face.
      const nameBox = await who.getByText('Maria Lindqvist', { exact: true }).boundingBox()
      const quoteBox = await who.locator('blockquote').boundingBox()
      expect(Math.abs(quoteBox!.x - nameBox!.x)).toBeLessThanOrEqual(1)
      expect(quoteBox!.y).toBeGreaterThan(nameBox!.y)
      // Named once: the question and her words say "they".
      await expect(p.getByText('Maria Lindqvist', { exact: false })).toHaveCount(1)
      await expect(p.getByText('The question they asked', { exact: true })).toBeVisible()
      await expect(p.getByText('The words they suggest', { exact: true })).toBeVisible()
      // Nothing of it runs off the pane.
      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(pageWidth).toBeLessThanOrEqual(viewport.width)
    })

    test(`${name}, ${theme}: an agent's report names the agent, and a lost name says Someone`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await onMockOnly('reports from agents and from a person whose name is gone', async () => {
        await go(page, `/inbox?demo=reports&card=flag-agent&theme=${theme}`)
        const who = reporter(page)
        await expect(said(page)).toHaveText('Claude Code reported it as unclear, 27 Nov')
        await expect(who.locator('blockquote')).toHaveText(
          'Is this the whole month or the days so far?',
        )
        // A kind of agent, never a person: no face drawn from a name.
        await expect(who.locator('[title]')).toHaveCount(0)
        await expect(pane(page)).toContainText('not the person it answered')

        // An agent of no kind people know, that sent no words: no empty quote.
        await go(page, `/inbox?demo=reports&card=flag-agent-quiet&theme=${theme}`)
        await expect(said(page)).toHaveText('An agent reported it as wrong, 26 Nov')
        await expect(reporter(page).locator('blockquote')).toHaveCount(0)

        await go(page, `/inbox?demo=reports&card=flag-unnamed&theme=${theme}`)
        await expect(said(page)).toHaveText('Someone reported it as wrong, from Ask, 25 Nov')

        // Maria's from Ask with only her question, as the owner first saw it.
        await go(page, `/inbox?demo=reports&card=flag-norway&theme=${theme}`)
        await expect(said(page)).toHaveText(
          'Maria Lindqvist reported it as wrong, from Ask, 28 Nov',
        )
        await expect(pane(page).getByText('Maria Lindqvist', { exact: false })).toHaveCount(1)
      })
    })
  }

test('the row of a report says who sent it', async ({ page }) => {
  await go(page, `/inbox?card=${card('flag-germany')}`)
  await expect(page.locator(`[data-row="${card('flag-germany')}"]`)).toContainText(
    /Maria Lindqvist reported it as (unclear|wrong): “Is this Germany only, or every market\?”/,
  )
})
