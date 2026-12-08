import { describe, expect, it } from 'vitest'
import { claimCheck } from '../../../src/domain/claim-check.ts'
import { docDiff, type DocSide } from '../../../src/domain/doc-diff.ts'
import {
  needsCare,
  readiness,
  readinessFacts,
  readinessFrom,
  readinessWords,
  readTimeMs,
  relationWords,
  type ReadinessInput,
} from '../../../src/domain/readiness.ts'

/*
  The Ready line (design contract, section 5.3), with the publish rules it decides: only a clash
  with no answer holds Publish (FR-225), and only plain changes go out with "Publish the N you've
  read" (FR-226). The cases follow the demo's reviews.
*/

const side = (patch: Partial<DocSide> = {}): DocSide => ({
  kind: 'note',
  title: 'Online sales to Norway stopped on 4 August 2026',
  summary: 'There are no stores in Norway, so the webshop was the only way to buy there.',
  body: null,
  where: ['Orders', 'Norway'],
  validFrom: '2026-08-04',
  validUntil: null,
  reviewDate: '2026-12-01',
  sources: [{ url: 'https://news.example/norway', quote: 'Online sales stopped on 4 August.' }],
  notToConclude: 'cause not proven',
  ...patch,
})
const input = (
  patch: Partial<ReadinessInput> & { diff: ReadinessInput['diff'] },
): ReadinessInput => ({
  drafted: false,
  claims: null,
  clash: null,
  withdrawn: false,
  synced: false,
  ...patch,
})
const edit = (patch: Partial<DocSide>) => docDiff(side(), side(patch))
const words = (i: ReadinessInput) => readinessWords(readiness(i), { diff: i.diff })

describe('the Ready line', () => {
  it('holds Publish without a source, sent from a question link, before anything else', () => {
    const add = input({ diff: docDiff(null, side({ sources: [] })), needsSource: 'add' })
    expect(readiness(add)).toMatchObject({
      state: 'no_source',
      ok: false,
      bulk: false,
      publishable: false,
    })
    expect(readinessWords(readiness(add), { from: 'Katrin Vogel' })).toEqual({
      title: 'Add a source first',
      text: 'Katrin Vogel sent what they know without a link to where it is written. Edit it to add one, or to say who or what says so, then publish.',
    })
    const confirm = { ...add, needsSource: 'confirm' as const, drafted: true }
    expect(readiness(confirm)).toMatchObject({ state: 'confirm_source', publishable: false })
    expect(readinessWords(readiness(confirm)).title).toBe('Confirm the source first')
  })

  it('says a new number or date is not checked only when no source came with it', () => {
    const dates = input({ diff: edit({ validUntil: '2026-08-27' }) })
    expect(readiness(dates)).toMatchObject({ state: 'unsourced', ok: false, bulk: false })
    expect(words(dates)).toEqual({
      title: 'Ready, not compared with a source',
      text: 'Nothing compares 26 August 2026 with a source. Compare it yourself, or return it with a note.',
    })
    const sourced = input({
      diff: edit({
        summary:
          'There are no stores in Norway, so the webshop was the only way to buy there from 3 May 2026.',
        sources: [
          { url: 'https://news.example/norway-update', quote: 'Online sales stopped on 4 August.' },
        ],
      }),
    })
    expect(readiness(sourced)).toMatchObject({ state: 'link', ok: true, bulk: false })
    expect(words(sourced).text).toMatch(/new source page/)
  })

  it('is plainly ready where the words are the same, and those go out with the ones read', () => {
    const layout = input({
      diff: edit({
        summary: 'There are no stores in Norway, so the webshop was **the only way to buy there**.',
      }),
    })
    expect(readiness(layout)).toMatchObject({ state: 'layout', ok: true, bulk: true })
    expect(words(layout).text).toBe('The words are the same; only the layout changes.')
    const link = input({
      diff: edit({
        sources: [
          { url: 'https://news.example/moved', quote: 'Online sales stopped on 4 August.' },
        ],
      }),
    })
    expect(readiness(link)).toMatchObject({ state: 'link', ok: true, bulk: false })
    expect(words(link).text).toBe(
      'The words are the same. Open the new page to see that it says the same thing.',
    )
    const reworded = input({
      diff: edit({ summary: 'The webshop was the only way to buy in Norway: it has no stores.' }),
    })
    expect(readiness(reworded)).toMatchObject({ state: 'ready', ok: true, bulk: true })
  })

  it('never calls a change complete, whatever it is', () => {
    for (const i of [
      input({ diff: edit({ validUntil: '2026-08-27' }) }),
      input({ diff: docDiff(null, side()) }),
      input({ diff: edit({ title: 'Online sales to Norway stopped' }) }),
    ])
      expect(JSON.stringify(words(i))).not.toMatch(/complete/i)
  })

  it('counts the claims to check, and lets them be published anyway', () => {
    const claims = claimCheck(
      'Poland orders arrive up to two days late from the payment provider since 14 October 2026.',
      'Settlement files for Polish card payments are delivered within 48 hours from 14 October 2026.',
    )
    const agent = input({ diff: docDiff(null, side()), claims })
    const r = readiness(agent)
    expect(r).toMatchObject({
      state: 'claims',
      ok: false,
      bulk: false,
      publishable: true,
      claimsToCheck: 2,
    })
    expect(needsCare(r)).toBe(true)
    expect(readinessWords(r).title).toBe('Compare 2 details with the source first')
    // Every claim the same: nothing to check, and it reads as ready.
    const plain = readiness(input({ diff: docDiff(null, side()), claims: [] }))
    expect(plain).toMatchObject({ state: 'ready', claimsToCheck: 0 })
    expect(needsCare(plain)).toBe(false)
  })

  it('says a ready driver is read on both metrics, whether or not agents are told drivers (FR-150)', () => {
    const ready = readiness(input({ diff: docDiff(null, side()) }))
    expect(readinessWords(ready).text).toBe('It reaches the questions it is meant for.')
    expect(readinessWords(ready, { driver: true })).toEqual({
      title: 'Ready',
      text: 'People read it on both metrics.',
    })
  })

  it('speaks of drivers for a driver that clashes, and of both holding (FR-225, FR-150)', () => {
    const clash = (relation: 'replaces' | 'disagrees' | 'unrelated' | null) =>
      readiness(input({ diff: docDiff(null, side()), clash: { itemId: 'itm_drv', relation } }))
    expect(readinessWords(clash(null), { driver: true, clashes: 1 })).toEqual({
      title: 'Compare it with the published driver',
      text: 'A published driver says something about the same two metrics, where and when this one holds. Unless you choose, both hold.',
    })
    expect(readinessWords(clash(null), { driver: true, clashes: 2 }).text).toBe(
      '2 published drivers say something about the same two metrics, where and when this one holds. Unless you choose, all of them hold.',
    )
    expect(readinessWords(clash('unrelated'), { driver: true }).text).toBe(
      'Both stay; each is true where and when it holds.',
    )
    expect(readinessWords(clash('replaces'), { driver: true }).text).toBe(
      'The published driver is archived when you publish.',
    )
  })

  it('holds Publish for a clash until the owner says how they relate, and never sends it in bulk', () => {
    const clash = input({
      diff: docDiff(null, side()),
      clash: { itemId: 'itm_gift', relation: null },
    })
    expect(readiness(clash)).toMatchObject({
      state: 'clash',
      ok: false,
      publishable: false,
      bulk: false,
    })
    expect(readinessWords(readiness(clash))).toEqual({
      title: "Compare it with what's published",
      text: 'It is about the same thing as a published item. Unless you choose, that item stays as it is.',
    })
    // Several live items: each needs its own answer, and the line says so.
    expect(readinessWords(readiness(clash), { clashes: 3 }).text).toBe(
      'It is about the same thing as 3 published items. Unless you choose, they stay as they are.',
    )
    for (const relation of ['replaces', 'disagrees', 'unrelated'] as const) {
      const answered = readiness({ ...clash, clash: { itemId: 'itm_gift', relation } })
      expect(answered).toMatchObject({
        state: 'related',
        ok: true,
        publishable: true,
        bulk: false,
        relation,
      })
      expect(readinessWords(answered).text).toBe(relationWords[relation].hint)
      expect(needsCare(answered)).toBe(true)
    }
  })

  it('reads a draft for a Nothing written yet card as a draft to check, before anything else', () => {
    const drafted = input({
      diff: docDiff(null, side()),
      drafted: true,
      claims: claimCheck('Orders fell.', 'Orders rose.'),
      clash: { itemId: 'itm_x', relation: null },
    })
    expect(readiness(drafted)).toMatchObject({
      state: 'draft',
      ok: false,
      bulk: false,
      publishable: false,
    })
    expect(readinessWords(readiness(drafted)).title).toBe('A draft to check')
  })

  it('reads a retirement, and one its writer took back in the comments', () => {
    const retire = input({ diff: docDiff(side(), null) })
    expect(readiness(retire)).toMatchObject({ state: 'archive', ok: true, bulk: false })
    const withdrawn = readiness({ ...retire, withdrawn: true })
    expect(withdrawn).toMatchObject({
      state: 'withdrawn',
      ok: false,
      bulk: false,
      publishable: true,
    })
    expect(readinessWords(withdrawn, { withdrawnBy: 'Lars Dahl' }).title).toBe(
      'Withdrawn by Lars Dahl',
    )
  })

  it('says archiving a driver is not about Not found, which no agent gets for it (FR-150)', () => {
    const retire = readiness(input({ diff: docDiff(side(), null) }))
    expect(readinessWords(retire).text).toBe(
      'Nothing else depends on it. Questions it answered get Not found.',
    )
    expect(readinessWords(retire, { driver: true })).toEqual({
      title: 'Ready to archive',
      text: 'Nothing else depends on it. People stop seeing it under What moves it.',
    })
  })

  it('takes a suggestion from a document read as ready, as the document says it', () => {
    const synced = input({ diff: docDiff(null, side()), synced: true })
    expect(readiness(synced)).toMatchObject({ state: 'synced', ok: true, bulk: true })
  })
})

describe('the Ready line from its facts', () => {
  // The web's mock has no diff to read; it hands the same rules the facts it has.
  const facts = readinessFacts(input({ diff: docDiff(null, side()) }))

  it('reads a diff and its facts to the same line', () => {
    const edits = [
      edit({ validUntil: '2026-08-27' }),
      edit({ title: 'Online sales to Norway stopped' }),
      edit({
        summary: 'There are no stores in Norway, so the webshop was **the only way to buy there**.',
      }),
      docDiff(side(), null),
      docDiff(null, side()),
    ]
    for (const diff of edits)
      for (const withdrawn of [false, true]) {
        const i = input({ diff, withdrawn })
        expect(readinessFrom(readinessFacts(i))).toEqual(readiness(i))
      }
  })

  it('counts claims, never looks at whether there is a list of them', () => {
    // An agent's suggestion whose claims all check out has nothing to check: Ready, not "0 claims".
    const allSame = readinessFrom({ ...facts, claimsToCheck: 0 })
    expect(allSame).toMatchObject({ state: 'ready', claimsToCheck: 0, ok: true })
    expect(readinessWords(allSame).title).toBe('Ready')
    const two = readinessFrom({ ...facts, claimsToCheck: 2 })
    expect(readinessWords(two).title).toBe('Compare 2 details with the source first')
  })

  it('reads an answered clash as Ready with what publishing does, unless a draft or a claim comes first', () => {
    const answered = readinessFrom({ ...facts, clash: { relation: 'replaces' } })
    expect(readinessWords(answered)).toEqual({
      title: 'Ready',
      text: relationWords.replaces.hint,
    })
    expect(
      readinessFrom({ ...facts, clash: { relation: 'replaces' }, claimsToCheck: 1 }).state,
    ).toBe('claims')
    expect(readinessFrom({ ...facts, clash: { relation: 'replaces' }, drafted: true }).state).toBe(
      'draft',
    )
  })

  it('says every live item needs its own answer, in the words the web shows', () => {
    const waiting = readinessFrom({ ...facts, clash: { relation: null } })
    expect(waiting).toMatchObject({ state: 'clash', ok: false, publishable: false })
    expect(readinessWords(waiting, { clashes: 3 })).toEqual({
      title: "Compare it with what's published",
      text: 'It is about the same thing as 3 published items. Unless you choose, they stay as they are.',
    })
  })
})

describe('how long a change is read', () => {
  it('asks a longer change to stay on screen longer, within bounds', () => {
    expect(readTimeMs('12 to 26 May 2026')).toBe(1500)
    expect(readTimeMs('x'.repeat(250))).toBe(4000)
    expect(readTimeMs('x'.repeat(5000))).toBe(8000)
  })
})
