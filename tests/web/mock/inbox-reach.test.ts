import { beforeEach, describe, expect, it } from 'vitest'
import type { FootnoteApi } from '@/api/client'
import { createMockApi } from '@/api/mock'
import { inboxRows } from '@/lib/inbox-rows'

// The demo's Inbox read chooses cards as the service does: a domain's cards go to every owner of
// it and to every admin, an alert by its rule's audience (src/server/modules/inbox/service.ts,
// domains(), and cl_inbox_recipients). Only drafts and the names a person may publish are theirs alone.

let api: FootnoteApi
beforeEach(() => {
  api = createMockApi().api
})

async function inboxOf(name: string) {
  await api.signIn({ name })
  return api.getInbox()
}
const idsIn = (cards: { id: string; domain: string }[], domain?: string) =>
  cards.filter((c) => domain === undefined || c.domain === domain).map((c) => c.id)

describe("the demo's Inbox, by domain and role", () => {
  it('gives an admin who owns nothing the cards of every domain', async () => {
    const ravi = await inboxOf('Ravi Kapoor')
    expect(new Set(ravi.cards.map((c) => c.domain))).toEqual(new Set(['sales', 'marketing']))
    const { needing } = inboxRows(ravi, 'Ravi Kapoor', {})
    expect(needing).toHaveLength(19)
  })

  it('gives the co-owners of a domain one list', async () => {
    const jon = idsIn((await inboxOf('Jon Abara')).cards, 'sales')
    const sofia = idsIn((await inboxOf('Sofia Brandt')).cards)
    expect(sofia).toEqual(jon)
  })

  it("gives an owner only their domains' cards, and an admin who owns a domain every one", async () => {
    const tomas = await inboxOf('Tomas Eriksen')
    expect(idsIn(tomas.cards)).toEqual(idsIn(tomas.cards, 'marketing'))
    expect(tomas.cards).toHaveLength(2)
    const jon = await inboxOf('Jon Abara')
    expect(idsIn(jon.cards)).toEqual(expect.arrayContaining(idsIn(tomas.cards)))
  })

  it('gives a person who owns nothing no domain card, and keeps their waiting suggestion', async () => {
    const ines = await inboxOf('Ines Duarte')
    expect(ines.cards).toEqual([])
    const { rows, needing } = inboxRows(ines, 'Ines Duarte', {})
    expect(needing).toHaveLength(0)
    expect(rows.map((r) => r.kind)).toEqual(['waiting'])
  })

  it("sends a Conflict alert to the domain's owners, not to an admin who owns nothing", async () => {
    const alert = (cards: { id: string }[]) => cards.some((c) => c.id === 'alert-orders-norway')
    expect(alert((await inboxOf('Sofia Brandt')).cards)).toBe(true)
    expect(alert((await inboxOf('Ravi Kapoor')).cards)).toBe(false)
  })

  it("opens a card's question link for someone whose Inbox does not hold the card", async () => {
    expect((await inboxOf('Ines Duarte')).cards).toEqual([])
    const question = await api.getQuestion({ id: 'demo-question-orders-in-germany' })
    expect(question).toMatchObject({ kind: 'gap', domain: 'Sales' })
  })

  it('says "you" for the last check only to the person who made it', async () => {
    const detail = async (name: string) =>
      (await inboxOf(name)).cards.find((c) => c.id === 'check-returns')?.detail
    expect(await detail('Jon Abara')).toBe('Last checked by you, 2 Jul 2026.')
    expect(await detail('Sofia Brandt')).toBe('Last checked by Jon Abara, 2 Jul 2026.')
    expect(await detail('Ravi Kapoor')).toBe('Last checked by Jon Abara, 2 Jul 2026.')
  })
})
