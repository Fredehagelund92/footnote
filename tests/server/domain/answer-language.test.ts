import { describe, expect, it } from 'vitest'
import { languageOf, sameLanguage } from '../../../src/domain/answer-language.ts'

/*
  The language some words are written in (FR-719.9), as the answer check reads it: only when the
  small words say it plainly, and never from a quoted title, a mark or a number.
*/

describe('the language of some words', () => {
  it('reads the languages Ask drifts into from their small words', () => {
    expect(
      languageOf('Three items need a recheck, and none of them is about the Orders metric.'),
    ).toBe('English')
    expect(
      languageOf('Drei Einträge sind fällig, und keiner davon ist über die Bestellungen.'),
    ).toBe('German')
    expect(languageOf('Trois éléments sont à revoir, et aucun ne porte sur les commandes.')).toBe(
      'French',
    )
    expect(languageOf('Der er tre punkter, som skal tjekkes, og ingen af dem er om ordrer.')).toBe(
      'Danish',
    )
  })

  it('says nothing when the words are too few or too mixed, or only a title, a mark or a number', () => {
    expect(languageOf('orders?')).toBeNull()
    expect(
      languageOf('“Payment provider switched in France on 12 May 2026” [itm_ab12cd34] 38'),
    ).toBeNull()
    expect(languageOf('what is missing?', 2)).toBe('English')
  })

  it('takes Danish and Norwegian, whose small words are the same, as one', () => {
    expect(sameLanguage('Danish', 'Norwegian')).toBe(true)
    expect(sameLanguage('Danish', 'German')).toBe(false)
  })
})
