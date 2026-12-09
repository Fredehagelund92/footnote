import { describe, expect, it } from 'vitest'
import { clip } from '@/lib/utils'

// A title in a toast is cut at a whole word, with an ellipsis, and never in two.

describe('clip', () => {
  it('leaves a title that fits as it is', () => {
    expect(clip('Returns changed definition', 40)).toBe('Returns changed definition')
    expect(clip('x'.repeat(40), 40)).toBe('x'.repeat(40))
  })

  it('cuts a long title at the last whole word', () => {
    expect(clip('Returns changed definition on 28 April 2026', 40)).toBe(
      'Returns changed definition on 28 April…',
    )
  })

  it('leaves no stray punctuation before the ellipsis', () => {
    expect(clip('Orders, before the stop, in Norway are not the same', 20)).toBe(
      'Orders, before the…',
    )
  })

  it('cuts a single long word where it must', () => {
    expect(clip('Supercalifragilisticexpialidocious', 10)).toBe('Supercalif…')
  })
})
