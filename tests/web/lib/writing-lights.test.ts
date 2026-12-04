import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Mention } from '@tiptap/extension-mention'
import { Node } from '@tiptap/pm/model'
import { lightRanges } from '@/lib/writing-lights'

const schema = getSchema([StarterKit, Mention])

const para = (...content: object[]) => ({ type: 'paragraph', content })
const text = (t: string) => ({ type: 'text', text: t })
const mention = (label: string) => ({ type: 'mention', attrs: { id: `def:${label}`, label } })
const doc = (...content: object[]) => Node.fromJSON(schema, { type: 'doc', content })

/** The words each range covers, a mention as its label. */
const lit = (d: Node, ranges: { from: number; to: number }[]) =>
  ranges.map((r) => d.textBetween(r.from, r.to, ' ', (n) => String(n.attrs.label)))

describe('the words a writing check lights', () => {
  it('light the first sentence of the first paragraph with words', () => {
    const d = doc(
      para(text('Orders is the value of paid orders. It went up.')),
      para(text('Second paragraph.')),
    )
    expect(lit(d, lightRanges(d, { sentence: true, words: [] }))).toEqual([
      'Orders is the value of paid orders.',
    ])
  })

  it('light each word, as written and whole, in every paragraph', () => {
    const d = doc(
      para(text('It went up recently in Spain.')),
      para(text('Spaniards wrote recently too.')),
    )
    expect(lit(d, lightRanges(d, { words: ['recently', 'Spain'] }))).toEqual([
      'recently',
      'Spain',
      'recently',
    ])
  })

  it('read a mention as its words, and light the whole mention', () => {
    const d = doc(para(text('Orders in '), mention('Norway'), text(' fell. Then rose.')))
    expect(lit(d, lightRanges(d, { words: ['Norway'] }))).toEqual(['Norway'])
    expect(lit(d, lightRanges(d, { sentence: true, words: [] }))).toEqual([
      'Orders in Norway fell.',
    ])
  })

  it('light nothing for words that are gone', () => {
    const d = doc(para(text('Nothing here.')))
    expect(lightRanges(d, { words: ['recently'] })).toEqual([])
  })
})
