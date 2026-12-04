import { describe, expect, it } from 'vitest'
import { tryDraft } from '@/api/mock/try-draft'
import { facts } from '@/api/mock/data/world'
import { savedSeed } from '@/api/mock/data/saved-questions'
import { TRY_ITEM_ID } from '@domain/served-review'

// The mock's Try it in the editor: the demo world's matcher on the words being written, as they are
// and with the draft published, this week's topics, and the saved questions the draft touches.

const norway = facts.find((f) => f.id === 'itm_norway_stop')!
const options = { pool: facts, saved: savedSeed }

describe("the mock's Try it", () => {
  it('reads a change unchanged as the same answer, moving no saved question', () => {
    const t = tryDraft({ ...norway }, { isNew: false, ...options })
    expect(t.draftId).toBe(norway.id)
    expect(t.question).toBe('Orders in Norway')
    expect(t.after).toEqual(t.before)
    // Taking its place keeps the order of the answer: a saved question that answers from it reads
    // the same before and after.
    expect(t.saved.length).toBeGreaterThan(0)
    expect(t.saved.every((x) => x.result === 'same')).toBe(true)
    expect(t.reach).toBe(31)
  })

  it('gives a change its new words after, and says which saved questions move', () => {
    const words = 'Since 4 August 2026 nothing can be sold online in Norway.'
    const t = tryDraft({ ...norway, summary: words }, { isNew: false, ...options })
    expect(t.before.items.find((i) => i.id === norway.id)!.summary).not.toBe(words)
    expect(t.after.items.find((i) => i.id === norway.id)!.summary).toBe(words)
    expect(t.saved.some((x) => x.result !== 'same' && x.now.includes(words))).toBe(true)
  })

  it('answers a new item under its own id, after only, and asks a question in words', () => {
    const fresh = { ...norway, id: 'new', title: 'Norway orders counted twice', summary: 'Twice.' }
    const t = tryDraft(fresh, { isNew: true, ...options })
    expect(t.draftId).toBe(TRY_ITEM_ID)
    expect(t.before.items.some((i) => i.id === TRY_ITEM_ID)).toBe(false)
    expect(t.after.items.some((i) => i.id === TRY_ITEM_ID)).toBe(true)
    const asked = tryDraft(fresh, {
      isNew: true,
      question: 'What happened to orders in Norway?',
      ...options,
    })
    expect(asked.question).toBe('What happened to orders in Norway?')
    expect(asked.after.items.some((i) => i.id === TRY_ITEM_ID)).toBe(true)
  })

  it('counts no topic for a draft no agent asked about', () => {
    const elsewhere = {
      ...norway,
      scope: [{ key: 'metric:churn_rate', kind: 'metric' as const, name: 'Churn rate' }],
      where: ['Churn rate'],
    }
    expect(tryDraft(elsewhere, { isNew: true, ...options }).reach).toBe(0)
  })
})
