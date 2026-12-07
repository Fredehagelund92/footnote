import { afterEach, describe, expect, it, vi } from 'vitest'
import { handToWritingHelp, handedWords, holdHandedWords } from '@/lib/dock'

// What the person wrote to Ask, handed by Write context to the editor it opens (lib/dock.ts):
// held in memory for that page only, kept while the page is drawn again, let go once it is left.

const said = 'Orders are currently not being processed due to a vendor issue.'
const link = '/context/new?from=ask&about=Orders&kind=note'
const settle = () => vi.runAllTimers()

afterEach(() => {
  handToWritingHelp('', '')
  vi.useRealTimers()
})

describe('words handed to writing help', () => {
  it('reach the page the link opens, with its panel open, and no other', () => {
    handToWritingHelp(said, link)
    expect(handedWords(`${link}&dock=write`)).toBe(said)
    expect(handedWords('/context/new?about=Orders&kind=note&from=ask')).toBe(said)
    expect(handedWords('/context/new')).toBe('')
    expect(handedWords('/context/new?from=ask&about=Revenue&kind=note')).toBe('')
  })

  it('stay while the page is drawn again, and are let go once it is left', () => {
    vi.useFakeTimers()
    handToWritingHelp(said, link)
    const release = holdHandedWords()
    release()
    const again = holdHandedWords()
    settle()
    expect(handedWords(link)).toBe(said)
    again()
    settle()
    expect(handedWords(link)).toBe('')
  })

  it('handed again as an editor is left, reach the next editor', () => {
    vi.useFakeTimers()
    const release = holdHandedWords()
    handToWritingHelp(said, link)
    release()
    settle()
    expect(handedWords(link)).toBe(said)
  })

  it('are none for a question', () => {
    handToWritingHelp('', link)
    expect(handedWords(link)).toBe('')
  })
})
