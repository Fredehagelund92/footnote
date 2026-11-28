import type { Page } from '@playwright/test'
import { expect, go, openRow, test } from './go.ts'

// J90, what a family means (FR-142, M1): on the mock's ?demo=families, Revenue's quick view reads
// the words most of its 250 variants share, each value as what it stands for, says where those
// words come from and names the three variants that say something else. An owner writes
// the family's own words, starting from what its variants say, then writes others, then has them
// worked out again; each choice shows at once and History keeps it. A pair one rate converts, and
// a pair whose USD words say they are the EUR ones at a rate, or only that they are converted to
// USD, read the words of the EUR variant, its currency as what it stands for. One whose variants are written apart has no meaning, and so
// nothing says something else; writing its words starts from each variant's. A family whose
// metric's name holds one of its values reads each channel, and nothing says something else. A
// family's words written in Markdown draw their marks, in the quick view and in its row. The same
// at 1440 and 390 wide, where nothing scrolls sideways.

const widths = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
] as const

const sideways = (page: Page) =>
  page.evaluate(() => document.scrollingElement!.scrollWidth - document.documentElement.clientWidth)

for (const { name, width, height } of widths) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } })

    test('reads the common words, and an owner writes the family’s own from what its variants say', async ({
      page,
    }) => {
      await go(page, '/definitions?demo=families&dock=def.Revenue')
      const dock = page.getByRole('region', { name: 'Definition' })
      await expect(dock).toContainText(
        'Money taken for paid orders in Currency via Channel, after discounts and before tax.',
      )
      await expect(dock).toContainText('Worked out from its variants.')
      await openRow(page, 'Where it comes from', dock)
      await expect(dock).toContainText('Common words of 247 of 250 variants, chosen automatically')
      // The variants that say otherwise, named: the quick view compares them on the family's page.
      await expect(dock.getByRole('note')).toContainText(
        'Revenue (INR) marketplace, Revenue (BRL) marketplace and Revenue (MXN) marketplace say something else.',
      )
      expect(await sideways(page)).toBe(0)

      await dock.getByRole('button', { name: 'Change the words' }).click()
      const choose = page.getByRole('dialog', { name: 'What Revenue means' })
      await expect(choose.getByRole('radio')).toHaveCount(2)
      await expect(choose).toContainText('The common words of 247 of 250 variants.')
      await choose.getByRole('radio', { name: /Written for the family/ }).click()
      // Each wording once, with how many more variants write it.
      const wordings = choose.getByRole('list', { name: 'Start from what its variants say' })
      await expect(wordings.getByRole('listitem')).toHaveCount(2)
      await expect(wordings.getByRole('listitem').first()).toContainText('EUR, web and 246 more')
      await expect(
        wordings.getByRole('listitem').filter({ hasText: 'before marketplace fees' }),
      ).toContainText('and 2 more')
      const words = choose.getByRole('textbox', { name: 'What it means' })
      await words.fill('')
      await wordings.getByRole('button', { name: 'Use what EUR, web says' }).click()
      await expect(words).toBeFocused()
      await expect(words).toHaveValue(
        'Money taken for paid orders in each currency via each channel, after discounts and before tax.',
      )
      await words.press('End')
      await words.pressSequentially(' Test orders left out.')
      expect(await sideways(page)).toBe(0)
      await choose.getByRole('button', { name: 'Save' }).click()
      await expect(choose).toHaveCount(0)
      await expect(dock).toContainText(
        'Money taken for paid orders in each currency via each channel, after discounts and before tax. Test orders left out.',
      )
      await expect(dock).toContainText('Written for the family by')

      await dock.getByRole('button', { name: 'Change the words' }).click()
      await expect(words).toHaveValue(/Test orders left out\.$/)
      await words.fill('Money taken for orders.')
      await choose.getByRole('button', { name: 'Save' }).click()
      await expect(dock).toContainText('Money taken for orders.')

      // Worked out again: the common words come back.
      await dock.getByRole('button', { name: 'Change the words' }).click()
      await choose.getByRole('radio', { name: /Worked out from its variants/ }).click()
      await choose.getByRole('button', { name: 'Save' }).click()
      await expect(choose).toHaveCount(0)
      await expect(dock).toContainText('Worked out from its variants.')
      await expect(dock).toContainText('Common words of 247 of 250 variants, chosen automatically')

      // History keeps every choice, after its tool's reads.
      await go(page, '/definitions/Revenue')
      const main = page.getByRole('main')
      await expect(
        main.getByRole('button', { name: 'History', exact: true }),
      ).toHaveAccessibleDescription(/changes - last edited by Jon Abara/)
      await openRow(page, 'History')
      await expect(main.getByRole('button', { name: /Jon edited wording/ })).toHaveCount(3)
    })

    test('a pair whose USD words say how, or that, it is converted reads the EUR words; one written apart has none', async ({
      page,
    }) => {
      await go(page, '/definitions?demo=families&dock=def.Partner%20fees')
      const dock = page.getByRole('region', { name: 'Definition' })
      // Its words' Markdown is drawn, never its marks: the name in backticks is code.
      await expect(dock).toContainText(
        'Fees partners report on referred customers in EUR or USD. Not our revenue: see commission_eur.',
      )
      await expect(dock.locator('p code')).toHaveText('commission_eur')
      await expect(dock).not.toContainText('`')
      await openRow(page, 'Where it comes from', dock)
      await expect(dock).toContainText(
        'Words of Partner fees (EUR), the variant the others are converted from',
      )
      await expect(dock).not.toContainText('something else')
      // Its row in the list draws the same words, where the list shows what a row means.
      if (width >= 1440) {
        const row = page.locator('tr').filter({
          has: page.locator('[data-row-open="Partner fees"]'),
        })
        await expect(row.locator('code')).toHaveText('commission_eur')
        await expect(row).not.toContainText('`')
      }
      // A pair whose USD words say only that it is converted to USD reads the EUR words too (C3).
      await go(page, '/definitions?demo=families&dock=def.Partner%20payouts')
      await expect(dock).toContainText(
        'Payouts we send partners in EUR or USD, booked on the day they are sent.',
      )
      await openRow(page, 'Where it comes from', dock)
      await expect(dock).toContainText(
        'Words of Partner payouts (EUR), the variant the others are converted from',
      )
      // With no meaning its variants say what it is, in their own words; there is nothing to say
      // something else than: no warning.
      await go(page, '/definitions?demo=families&dock=def.Partner%20forecasts')
      await expect(dock).toContainText('Its 2 variants say what it is in their own words:')
      await expect(dock.getByRole('list', { name: 'In its variants’ own words' })).toContainText(
        'USD: What finance plans to pay partners in the coming quarter, in USD.',
      )
      await expect(dock.getByRole('note')).toHaveCount(0)
      await expect(dock).not.toContainText('something else')
      expect(await sideways(page)).toBe(0)
      await dock.getByRole('button', { name: 'Change the words' }).click()
      const choose = page.getByRole('dialog', { name: 'What Partner forecasts means' })
      await expect(choose).toContainText('Nothing yet: no words speak for all its variants.')
      await choose.getByRole('radio', { name: /Written for the family/ }).click()
      const words = choose.getByRole('textbox', { name: 'What it means' })
      await expect(words).toHaveValue('')
      const wordings = choose.getByRole('list', { name: 'Start from what its variants say' })
      await expect(wordings.getByRole('listitem')).toHaveCount(2)
      await expect(wordings.getByRole('listitem').nth(1)).toContainText(
        'What finance plans to pay partners in the coming quarter, in USD.',
      )
      await wordings.getByRole('button', { name: 'Use what EUR says' }).click()
      await expect(words).toHaveValue(/^Payouts the planning model expects to send partners/)
      expect(await sideways(page)).toBe(0)
    })

    test('a pair one rate converts reads the base variant’s words, its currency as its values', async ({
      page,
    }) => {
      await go(page, '/definitions/Accrued%20share%20front%20loaded?demo=families')
      const main = page.getByRole('main')
      // The page reads the slot as the values it stands for, never the base's own currency.
      const sentence = main.getByText(
        "The share of a contract's value booked in its first three months, in EUR or USD.",
        { exact: true },
      )
      await expect(sentence).toBeVisible()
      await expect(sentence.getByText('EUR or USD')).toHaveAttribute(
        'title',
        'One metric for each Currency: EUR and USD',
      )
      await expect(main).toContainText('Worked out from its variants.')
      await openRow(page, 'Where it comes from')
      await expect(main).toContainText(
        'Words of Accrued share front loaded (EUR), the variant the others are converted from',
      )
      // The USD variant's own words say how it is converted, which the page shows: nothing else.
      await expect(main).not.toContainText('says something else')
      expect(await sideways(page)).toBe(0)
    })

    test('a family whose metric’s name holds a value reads each channel, and nothing else', async ({
      page,
    }) => {
      await go(page, '/definitions?demo=families&dock=def.Marketplace%20fees')
      const dock = page.getByRole('region', { name: 'Definition' })
      await expect(dock).toContainText('Worked out from its variants.')
      await expect(dock).not.toContainText('something else')
      // The row reads the family's meaning as one line, where the Meaning column fits.
      if (width > 1000) {
        const row = page
          .getByRole('main')
          .getByRole('row')
          .filter({ hasText: /^Marketplace fees/ })
        await expect(row).toContainText('in each currency through each channel.')
        await expect(row).not.toContainText('each channel channel')
      }
    })
  })
}
