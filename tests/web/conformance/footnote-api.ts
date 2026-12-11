/**
 * The `FootnoteApi` conformance suite: the same cases run against the mock binding
 * (tests/web/mock/conformance.test.ts) and against the http binding talking to the real service and
 * PostgreSQL (tests/web/integration/http-api.test.ts). A case names the methods it needs, so it runs
 * against a binding once that binding answers them; the http binding grows its list as the pull
 * requests that wire each screen land.
 */
import { describe, expect, it } from 'vitest'
import { settingKeys } from '@contract/admin'
import { hostingVariables } from '@domain/hosting'
import { ABOUT_BUSINESS_MAX } from '@domain/about-business'
import { agentToolNames, personTools } from '@domain/agents'
import { toolsOn } from '@/lib/connect'
import { ApiError } from '@/api/errors'
import {
  footnoteApiMethods,
  type FootnoteApi,
  type FootnoteApiMethod,
  type Related,
  type Undoable,
} from '@/api/client'
import type { ObsData } from '@/model/observability'
import { labelDay, whenLabel } from '@/model/validity'
import type { CardType, InboxCard } from '@/model/inbox'
import { mentionNotesOf, type Subject } from '@/model/comments'
import { plainOf } from '@/components/templates/comment-box/utils'
import { readiness } from '@/model/review'
import { findDefinition, meaningOf, type Definition } from '@/lib/definitions'
import { emailOf } from '@/model/people'
import { connectorById } from '@/model/catalogue'
import { shareTurnsOf } from '@/model/shared-chat'

/** Two names for the same word: case aside. */
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export type FootnoteApiConformance = {
  /** Someone the binding's sign-in offers, by name. */
  person: string
  /**
   * The methods the binding answers; a case that needs another is skipped. A binding that answers
   * the Inbox's methods gives the person, an owner, at least a suggestion, two plain changes, a
   * suggestion to archive something, a Reported card and a card needing a recheck in their Inbox.
   */
  wired: readonly FootnoteApiMethod[]
  /** Someone else the sign-in offers, by name: the comments' second voice. */
  colleague: string
  /**
   * The address of a Markdown repository the binding's Markdown in Git can read, with Markdown
   * files in folders under `docs`, and the token it wants (or none): the connect flow's cases
   * connect it. The mock reads any address.
   */
  repository: { address: string; token: string | null }
  /**
   * Someone the sign-in offers who sent a suggestion to archive that waits for the person: they
   * take it back with a comment. The mock's sign-in offers nobody who did.
   */
  sender?: string
  /** Someone the sign-in offers who owns no domain and is not an admin: they decide nothing. */
  bystander: string
  /** Runs `run` as if every Undo offered so far had outlived its window, then puts the clock back. */
  afterUndoWindow: (run: () => Promise<void>) => Promise<void>
}

export function describeFootnoteApi(
  name: string,
  getApi: () => FootnoteApi,
  {
    person,
    wired,
    colleague,
    repository,
    sender,
    bystander,
    afterUndoWindow,
  }: FootnoteApiConformance,
) {
  const api = () => getApi()
  const lacks = (...methods: FootnoteApiMethod[]) => methods.some((m) => !wired.includes(m))

  describe(`FootnoteApi conformance: ${name}`, () => {
    it('has every method of the interface', () => {
      for (const method of footnoteApiMethods) expect(typeof api()[method], method).toBe('function')
    })

    it.skipIf(lacks('listSignInPeople'))('offers the person to sign in as', async () => {
      expect((await api().listSignInPeople()).map((p) => p.name)).toContain(person)
    })

    it.skipIf(lacks('signIn', 'getSession', 'signOut'))(
      'signs in, keeps the session, and signs out',
      async () => {
        const session = await api().signIn({ name: person })
        expect(session).toMatchObject({ user: person })
        expect((await api().getSession()).user).toBe(person)
        await api().signOut()
        expect((await api().getSession()).user).toBeNull()
      },
    )

    /** Signed in as the person, the reads every screen makes. */
    const signedIn = async () => {
      await api().signIn({ name: person })
      return api()
    }

    it.skipIf(lacks('signIn', 'getLibrary'))(
      'lists the library: each item once, of a kind and a status the app knows, with its When',
      async () => {
        const { items } = await (await signedIn()).getLibrary()
        expect(items.length).toBeGreaterThan(0)
        expect(new Set(items.map((f) => f.id)).size).toBe(items.length)
        for (const f of items) {
          expect(['event', 'issue', 'note', 'guide'], f.id).toContain(f.kind)
          expect(['Draft', 'Waiting', 'Live', 'Needs a recheck', 'Archived'], f.id).toContain(
            f.status,
          )
          expect(f.when, f.id).toBe(whenLabel(f.valid))
          expect(f.title, f.id).not.toBe('')
          for (const name of f.where) expect(name, f.id).not.toBe('')
        }
      },
    )

    it.skipIf(lacks('signIn', 'getLibrary', 'searchAll'))(
      'finds a library item by its title, a few of each group at most',
      async () => {
        const live = await signedIn()
        const item = (await live.getLibrary()).items.find((f) => f.status !== 'Draft')!
        const found = await live.searchAll({ q: item.title })
        expect(found.items.map((hit) => hit.id)).toContain(item.id)
        expect(found.items.find((hit) => hit.id === item.id)).toEqual({
          id: item.id,
          title: item.title,
          kind: item.kind,
          domain: item.domain,
        })
        const wide = await live.searchAll({ q: 'e' })
        for (const group of [wide.items, wide.definitions, wide.domains, wide.people])
          expect(group.length).toBeLessThanOrEqual(5)
        expect(wide.items.length).toBeGreaterThan(0)
      },
    )

    it.skipIf(lacks('signIn', 'searchAll'))(
      'finds nothing for words that are only spaces',
      async () => {
        expect(await (await signedIn()).searchAll({ q: '   ' })).toEqual({
          items: [],
          definitions: [],
          domains: [],
          people: [],
        })
      },
    )

    it.skipIf(lacks('signIn', 'getDefinitions'))(
      'lists the definitions: each name once, of a known type, its other names once each',
      async () => {
        const definitions = await (await signedIn()).getDefinitions()
        expect(definitions.length).toBeGreaterThan(0)
        expect(new Set(definitions.map((d) => d.name)).size).toBe(definitions.length)
        for (const d of definitions) {
          expect(['metric', 'dimension', 'term'], d.name).toContain(d.type)
          expect(new Set(d.sourceNames).size, d.name).toBe(d.sourceNames.length)
          if (d.type !== 'term') expect(d.synced, d.name).toBe(true)
        }
      },
    )

    it.skipIf(lacks('signIn', 'getDefinitions'))(
      'lists the terms written here: each by who wrote it, a synonym naming a definition in the list',
      async () => {
        const all = await (await signedIn()).getDefinitions()
        const terms = all.filter((d) => d.type === 'term')
        expect(terms.length).toBeGreaterThan(0)
        for (const t of terms) {
          expect(t.synced, t.name).toBe(false)
          expect(t.by, t.name).toBeTruthy()
          if (t.sameAs) {
            expect(findDefinition(all, t.sameAs), t.name).toBeDefined()
            expect(t.definition, t.name).toBe('')
          } else expect(t.definition, t.name).not.toBe('')
        }
        expect(terms.some((t) => t.sameAs)).toBe(true)
        expect(terms.some((t) => !t.sameAs)).toBe(true)
      },
    )

    it.skipIf(
      lacks('signIn', 'getWorkspace', 'getDefinitions', 'addValues', 'getNames', 'getValuePage'),
    )(
      'adds a value to a dimension: a word one of its values has is refused, and a new one is published or waits for an owner',
      async () => {
        const live = await signedIn()
        const me = (await live.getWorkspace()).people.find((p) => p.name === person)!
        const market = (await live.getDefinitions()).find(
          (d) => d.type === 'dimension' && d.name === 'Market',
        )!
        const known = market.values![0]!
        await expect(
          live.addValues({ dimension: market.name, values: [{ name: known.name.toUpperCase() }] }),
        ).rejects.toMatchObject({ kind: 'invalid', message: `Market has ${known.name} already.` })
        const name = 'Conformance Island'
        const done = await live.addValues({
          dimension: market.name,
          values: [{ name, aliases: ['Conformia'], writtenAs: ['CI'] }],
        })
        const publishes = me.admin || (!!market.domain && me.owns.includes(market.domain))
        expect(done).toMatchObject({
          outcome: publishes ? 'published' : 'waiting',
          values: [{ name }],
        })
        // No context item names it yet: Definitions counts it, and the service lists it.
        const after = (await live.getDefinitions()).find((d) => d.name === 'Market')!
        expect(after.values!.some((v) => v.name === name)).toBe(false)
        expect(after.valueCount).toBe((market.valueCount ?? 0) + (publishes ? 1 : 0))
        const listed = (await live.getValuePage({ dimension: 'dim:market', q: name })).values.find(
          (v) => v.name === name,
        )
        if (publishes) {
          expect(listed).toMatchObject({ name, aliases: ['Conformia'], writtenAs: ['CI'] })
          // Published, its words belong to it: the same value again is refused.
          await expect(
            live.addValues({ dimension: market.name, values: [{ name: 'Conformia' }] }),
          ).rejects.toMatchObject({ kind: 'invalid' })
        } else expect(listed).toBeUndefined()
      },
    )

    it.skipIf(
      lacks('signIn', 'getWorkspace', 'getDefinitions', 'addSynonym', 'removeTerm', 'undo'),
    )(
      'adds another name for a definition once, refuses a word another term has, naming who wrote it, and takes it back',
      async () => {
        const live = await signedIn()
        const me = (await live.getWorkspace()).people.find((p) => p.name === person)!
        const all = await live.getDefinitions()
        const metric = all.find(
          (d) => d.type === 'metric' && !!d.domain && me.owns.includes(d.domain),
        )!
        const word = `Conformance ${metric.name}`
        expect(await live.addSynonym({ target: metric.name, word })).toEqual({
          ok: true,
          created: true,
        })
        const after = await live.getDefinitions()
        expect(findDefinition(after, word)).toMatchObject({
          type: 'term',
          sameAs: metric.name,
          synced: false,
          by: person,
        })
        // The same word again, whatever its case, is said already: never saved twice.
        expect(
          await live.addSynonym({ target: metric.name, word: word.toUpperCase() }),
        ).toMatchObject({ ok: false, why: 'here', holder: metric.name })
        // A word another synonym has means something else.
        const taken = after.find(
          (d) =>
            d.sameAs &&
            meaningOf(after, d).name !== metric.name &&
            !after.some((x) => x.synced && x.sourceNames.some((n) => same(n, d.name))),
        )!
        const refused = await live.addSynonym({ target: metric.name, word: taken.name })
        expect(refused).toMatchObject({ ok: false, why: 'taken', by: taken.by })
        expect(refused.ok ? '' : refused.reason).toContain(
          `“${taken.name}” is already another name for`,
        )
        expect(await live.addSynonym({ target: metric.name, word: '  ' })).toMatchObject({
          ok: false,
          why: 'empty',
        })
        // Removing it, and Undo.
        const { undo } = await live.removeTerm({ name: word })
        expect(findDefinition(await live.getDefinitions(), word)).toBeUndefined()
        await live.undo({ token: undo.token })
        expect(findDefinition(await live.getDefinitions(), word)).toMatchObject({
          sameAs: metric.name,
        })
        await live.removeTerm({ name: word })
      },
    )

    it.skipIf(
      lacks(
        'signIn',
        'getWorkspace',
        'getDefinitions',
        'saveTerm',
        'addSynonym',
        'moveTerms',
        'deleteTerms',
        'undo',
      ),
    )(
      'writes a term and renames it, moves it, and deletes it with its synonyms, each with Undo',
      async () => {
        const live = await signedIn()
        const { domains, people } = await live.getWorkspace()
        const home = people.find((p) => p.name === person)!.owns[0]!
        const away = domains.find((d) => d.id !== home)!.id
        const named = async (name: string) => findDefinition(await live.getDefinitions(), name)
        const term = (name: string, domain: string): Definition => ({
          name,
          type: 'term',
          definition: 'The weeks the suite runs.',
          synced: false,
          sourceNames: [],
          domain,
          by: person,
          updated: '',
        })
        await live.saveTerm({ term: term('Conformance season', home) })
        expect(await named('Conformance season')).toMatchObject({
          type: 'term',
          definition: 'The weeks the suite runs.',
          domain: home,
          by: person,
        })
        await live.saveTerm({
          previous: 'Conformance season',
          term: term('Conformance weeks', home),
        })
        expect(await named('Conformance season')).toBeUndefined()
        expect(await live.addSynonym({ target: 'Conformance weeks', word: 'Suite weeks' })).toEqual(
          { ok: true, created: true },
        )

        const moved = await live.moveTerms({ names: ['Conformance weeks'], domain: away })
        expect((await named('Conformance weeks'))?.domain).toBe(away)
        await live.undo({ token: moved.undo.token })
        expect((await named('Conformance weeks'))?.domain).toBe(home)

        const entry = {
          id: 'conformance-delete-terms',
          on: '2026-10-23',
          who: person,
          what: 'deleted' as const,
          summary: 'Deleted “Conformance weeks”.',
          items: [{ id: 'Conformance weeks', title: 'Conformance weeks' }],
        }
        const deleted = await live.deleteTerms({ names: ['Conformance weeks'], entry })
        expect(await named('Conformance weeks')).toBeUndefined()
        expect(await named('Suite weeks')).toBeUndefined()
        await live.undo({ token: deleted.undo.token })
        expect(await named('Conformance weeks')).toMatchObject({ domain: home })
        expect(await named('Suite weeks')).toMatchObject({ sameAs: 'Conformance weeks' })
        await live.deleteTerms({ names: ['Conformance weeks'], entry })
      },
    )

    it.skipIf(lacks('signIn', 'getDefinitions', 'definitionsPage', 'definitionPage'))(
      "reads the Definitions page, and a definition's page by its name in any case",
      async () => {
        const live = await signedIn()
        const all = await live.getDefinitions()
        expect(await live.definitionsPage()).toEqual(all)
        const d = all[0]!
        expect(await live.definitionPage({ name: d.name.toUpperCase() })).toEqual(d)
        expect(await live.definitionPage({ name: 'Nothing called this' })).toBeNull()
      },
    )

    it.skipIf(lacks('signIn', 'getDefinitions', 'getDefinitionHistory'))(
      "reads a definition's versions newest first: a term's writes by people, a synced one's from its tool",
      async () => {
        const live = await signedIn()
        const all = await live.getDefinitions()
        const term = all.find((d) => d.type === 'term' && !d.sameAs)!
        const versions = await live.getDefinitionHistory({ name: term.name })
        expect(versions.length).toBeGreaterThan(0)
        const numbers = versions.map((v) => v.v)
        expect(numbers).toEqual([...numbers].sort((a, b) => b - a))
        for (const v of versions) expect(v.who, term.name).toBeTruthy()
        const synced = all.find((d) => d.synced)!
        const read = await live.getDefinitionHistory({ name: synced.name })
        expect(read.length).toBeGreaterThan(0)
        expect(read.every((v) => v.kind === 'synced')).toBe(true)
        expect(await live.getDefinitionHistory({ name: 'Nothing called this' })).toEqual([])
      },
    )

    it.skipIf(lacks('signIn', 'getLibrary', 'itemPage'))(
      "reads a context item's page: the item and its versions, newest first",
      async () => {
        const live = await signedIn()
        const item = (await live.getLibrary()).items.find((f) => f.status === 'Live')!
        const page = await live.itemPage({ id: item.id })
        expect(page?.item).toMatchObject({ id: item.id, title: item.title, kind: item.kind })
        expect(page?.history.length).toBeGreaterThan(0)
        const numbers = page!.history.map((v) => v.v)
        expect(numbers).toEqual([...numbers].sort((a, b) => b - a))
        expect(await live.itemPage({ id: 'itm_nothere001' })).toBeNull()
      },
    )

    it.skipIf(lacks('signIn', 'getLibrary', 'getRelated'))(
      "reads Related: an item's links both ways, the owners' relations, a retired one not followed",
      async () => {
        const live = await signedIn()
        const { items } = await live.getLibrary()
        const titled = (title: string) => items.find((f) => f.title === title)!
        const related = (title: string) => live.getRelated({ id: `context:${titled(title).id}` })
        const to = (r: Related, id: string) => r.links.find((l) => l.to.id === id)
        // A metric another domain owns, written in the text: Orders is Sales's.
        const campaign = await related('Norway launch campaign started on 24 March 2026')
        expect(to(campaign, 'metric:Orders')).toMatchObject({
          rel: 'mentions',
          to: { label: 'Orders', retired: false },
        })
        // The owners' relations, first: the item it replaces is archived, so it is not followed.
        const lag = await related('Orders lags by one day in the source tool')
        const replaced = titled('Orders lag by two days in the source tool')
        expect(lag.links[0]).toMatchObject({
          rel: 'replaces',
          to: { id: `context:${replaced.id}`, label: replaced.title, retired: true },
        })
        const credit = await related('Norway orders count store credit')
        const cardOnly = titled('Norway orders are card and cash payments only')
        expect(to(credit, `context:${cardOnly.id}`)).toMatchObject({
          rel: 'disagrees',
          to: { retired: false },
        })
        // The other way round: the metric is linked from the item that mentions it.
        const orders = await live.getRelated({ id: 'metric:Orders' })
        const campaignId = titled('Norway launch campaign started on 24 March 2026').id
        expect(to(orders, `context:${campaignId}`)).toMatchObject({ rel: 'mentioned_by' })
        // Each end once, and nothing to follow from a draft or from what is not there.
        for (const r of [campaign, lag, credit, orders])
          expect(new Set(r.links.map((l) => l.to.id)).size).toBe(r.links.length)
        const draft = items.find((f) => f.status === 'Draft')!
        expect((await live.getRelated({ id: `context:${draft.id}` })).links).toEqual([])
        expect((await live.getRelated({ id: 'context:itm_nothere001' })).links).toEqual([])
      },
    )

    it.skipIf(lacks('signIn', 'getLibrary', 'applyBulk', 'undo'))(
      'archives items together, and Undo puts exactly them back',
      async () => {
        const live = await signedIn()
        const [a, b] = (await live.getLibrary()).items.filter((f) => f.status === 'Live')
        const archive = { status: 'Archived' as const }
        const { done, failed, undo } = await live.applyBulk({
          action: 'archive',
          patches: { [a!.id]: archive, [b!.id]: archive },
          remove: [],
          entry: {
            id: 'conformance-archive',
            on: '2026-10-23',
            who: person,
            what: 'archived',
            summary: `Archived “${a!.title}” and 1 more.`,
            items: [a!, b!].map((f) => ({ id: f.id, title: f.title, domain: f.domain })),
          },
        })
        expect({ done: [...done].sort(), failed }).toEqual({
          done: [a!.id, b!.id].sort(),
          failed: [],
        })
        const status = async (id: string) =>
          (await live.getLibrary()).items.find((f) => f.id === id)?.status
        expect(await status(a!.id)).toBe('Archived')
        await live.undo({ token: undo.token })
        expect(await status(a!.id)).toBe('Live')
        expect(await status(b!.id)).toBe('Live')
      },
    )

    it.skipIf(lacks('signIn', 'draftFromText'))(
      'makes a draft from pasted text, with words to check',
      async () => {
        const fact = await (
          await signedIn()
        ).draftFromText({
          text: 'Orders in Norway paused from 3 October 2026 while the payment provider moved.',
        })
        expect(fact.title).not.toBe('')
        expect(fact.summary).not.toBe('')
        expect(['event', 'issue', 'note', 'guide']).toContain(fact.kind)
      },
    )

    it.skipIf(lacks('signIn', 'getLibrary', 'contextPage'))(
      "lists the Context page: the library's items and the person's own drafts, each once",
      async () => {
        const live = await signedIn()
        const rows = await live.contextPage()
        expect(rows.map((f) => f.id).sort()).toEqual(
          (await live.getLibrary()).items.map((f) => f.id).sort(),
        )
        const drafts = rows.filter((f) => f.status === 'Draft')
        expect(drafts.length).toBeGreaterThan(0)
        for (const d of drafts) expect(d.by, d.id).toBe(person)
      },
    )

    it.skipIf(lacks('signIn', 'contextPage', 'itemPage', 'getItemHistory'))(
      "reads a draft's page, and an item's history as its page has it",
      async () => {
        const live = await signedIn()
        const rows = await live.contextPage()
        const draft = rows.find((f) => f.status === 'Draft')!
        expect((await live.itemPage({ id: draft.id }))?.item).toMatchObject({
          id: draft.id,
          title: draft.title,
          status: 'Draft',
        })
        const item = rows.find((f) => f.status === 'Live')!
        expect(await live.getItemHistory({ id: item.id })).toEqual(
          (await live.itemPage({ id: item.id }))!.history,
        )
        expect(await live.getItemHistory({ id: 'itm_nothere001' })).toEqual([])
      },
    )

    it.skipIf(lacks('signIn', 'conflicts', 'conflict', 'settleConflict', 'undo'))(
      'lists the pairs that disagree, reads one side by side, keeps both with a reason, and Undo puts it back',
      async () => {
        const live = await signedIn()
        const listed = async () => live.conflicts({ whose: 'all' })
        const norway = (await listed()).find(
          (r) =>
            /^Norway orders/.test(r.holder.title ?? '') &&
            /^Norway orders/.test(r.other.title ?? ''),
        )
        expect(norway).toBeTruthy()
        const [holderId = '', otherId = ''] = norway!.key.split('.')
        const pair = (await live.conflict({ holderId, otherId }))!
        expect(pair.key).toBe(norway!.key)
        // Either order of the address reads the same pair, holder first.
        expect((await live.conflict({ holderId: otherId, otherId: holderId }))?.key).toBe(
          norway!.key,
        )
        expect(pair.holder.readable && pair.other.readable).toBe(true)
        expect(pair.said?.now.state).toBe('conflict')
        expect(pair.said?.onlyHolder.state).toBe('grounded')
        expect(pair.rights.keepBoth).toBe(true)
        const done = await live.settleConflict({
          holderId,
          otherId,
          outcome: 'kept_both',
          reason: 'Both hold until Finance rules on it.',
          versions: { holder: pair.holder.version, other: pair.other.version },
        })
        expect(done.decision).toMatchObject({
          outcome: 'kept_both',
          reason: 'Both hold until Finance rules on it.',
        })
        // Kept both: agents keep saying Conflict, and the pair leaves the list until either changes.
        expect((await listed()).some((r) => r.key === norway!.key)).toBe(false)
        const kept = (await live.conflict({ holderId, otherId }))!
        expect(kept.said?.now.state).toBe('conflict')
        expect(kept.keptBoth?.reason).toBe('Both hold until Finance rules on it.')
        await live.undo({ token: done.undo.token })
        expect((await listed()).some((r) => r.key === norway!.key)).toBe(true)
        expect((await live.conflict({ holderId, otherId }))?.keptBoth).toBeNull()
      },
    )

    it.skipIf(lacks('signIn', 'getLibrary', 'markViewed'))(
      'keeps an item the person opened as opened, so it can be confirmed again with others',
      async () => {
        const live = await signedIn()
        const item = (await live.getLibrary()).items.filter((f) => f.status === 'Live').at(-1)!
        await live.markViewed({ id: item.id })
        expect((await live.getLibrary()).viewed[item.id]).toBe(true)
      },
    )

    it.skipIf(lacks('signIn', 'getWorkspace', 'getLibrary', 'editItem'))(
      'checks an item as still true in place: it reads as checked by the person',
      async () => {
        const live = await signedIn()
        const { domains } = await live.getWorkspace()
        const mine = new Set(domains.filter((d) => d.owners.includes(person)).map((d) => d.id))
        const due = (await live.getLibrary()).items.find(
          (f) => f.status === 'Needs a recheck' && mine.has(f.domain),
        )!
        await live.editItem({
          id: due.id,
          patch: {
            status: 'Live',
            outOfDate: undefined,
            checkedBy: person,
            checkedOn: '23 Oct 2026',
          },
        })
        const after = (await live.getLibrary()).items.find((f) => f.id === due.id)!
        expect(after).toMatchObject({ status: 'Live', checkedBy: person })
      },
    )

    /**
     * A new item the person may publish: in a domain they own, from a live item's words, on days
     * of its own (`month`, in 2031) so it overlaps nothing that agents get.
     */
    const newItem = async (live: FootnoteApi, title: string, month: string) => {
      const { domains } = await live.getWorkspace()
      const mine = new Set(domains.filter((d) => d.owners.includes(person)).map((d) => d.id))
      const { items } = await live.getLibrary()
      const from = items.find((f) => f.status === 'Live' && mine.has(f.domain))!
      const { item } = (await live.itemPage({ id: from.id }))!
      const valid = { from: `2031-${month}-01`, until: `2031-${month}-02` }
      // What agents get about the same place overlaps it, as the editor lists it: the owner
      // answers each.
      const overlaps = items.filter(
        (f) =>
          (f.status === 'Live' || f.status === 'Needs a recheck') &&
          item.where.every((w) => f.where.includes(w)),
      )
      return {
        fact: {
          ...item,
          id: 'new',
          title,
          status: 'Live' as const,
          owners: undefined,
          valid,
          when: whenLabel(valid),
        },
        relations: Object.fromEntries(overlaps.map((f) => [f.id, 'unrelated' as const])),
      }
    }

    // Saves as an owner does: the service names the live items it waits to hear about, and the
    // owner answers each (unrelated), so a save does not hang on what the list above missed.
    const saveAnswered = async (
      live: FootnoteApi,
      input: Parameters<FootnoteApi['saveItem']>[0],
    ) => {
      try {
        return await live.saveItem(input)
      } catch (error) {
        if (!(error instanceof ApiError) || !error.clashes.length) throw error
        const answers = Object.fromEntries(
          error.clashes.map((c) => [c.itemId, 'unrelated' as const]),
        )
        return live.saveItem({ ...input, relations: { ...input.relations, ...answers } })
      }
    }

    it.skipIf(lacks('signIn', 'getWorkspace', 'getLibrary', 'itemPage', 'saveItem'))(
      'publishes a new item in one step as an owner, and an edit to it as a new version',
      async () => {
        const live = await signedIn()
        const { fact, relations } = await newItem(
          live,
          'Conformance: a new item, published in one step',
          '01',
        )
        const { id } = await saveAnswered(live, { fact, isNew: true, relations })
        const library = await live.getLibrary()
        expect(library.items.find((f) => f.id === id)).toMatchObject({
          title: fact.title,
          status: 'Live',
          domain: fact.domain,
        })
        expect(library.published[id]).toBeTruthy()
        const page = (await live.itemPage({ id }))!
        expect(page.item).toMatchObject({ summary: fact.summary, source: fact.source })
        const edited = { ...page.item, title: `${fact.title}, edited` }
        expect(await saveAnswered(live, { fact: edited, isNew: false, relations })).toEqual({ id })
        const after = (await live.itemPage({ id }))!
        expect(after.item.title).toBe(edited.title)
        expect(after.item.summary).toBe(page.item.summary)
        // A Save from the page as it was before that edit would take the edit away: refused.
        const older = { ...page.item, summary: `${page.item.summary} Written from the older page.` }
        const refused = await live
          .saveItem({ fact: older, isNew: false, relations })
          .catch((e: unknown) => e)
        expect(refused).toBeInstanceOf(ApiError)
        expect(refused).toMatchObject({ kind: 'conflict', stale: after.item.version })
        expect((refused as ApiError).message).toMatch(/after you opened it, so nothing was saved/)
        expect((await live.itemPage({ id }))!.item).toMatchObject({
          title: edited.title,
          summary: page.item.summary,
        })
      },
    )

    it.skipIf(
      lacks(
        'signIn',
        'getWorkspace',
        'getLibrary',
        'contextPage',
        'itemPage',
        'saveDraft',
        'autosaveDraft',
        'draftNow',
      ),
    )('saves a draft that only its writer sees, and saves it again in place (FR-230)', async () => {
      const live = await signedIn()
      const { fact } = await newItem(live, 'Conformance: a draft only its writer sees', '05')
      const { id } = await live.saveDraft({ fact: { ...fact, status: 'Draft' }, isNew: true })
      expect((await live.contextPage()).find((f) => f.id === id)).toMatchObject({
        title: fact.title,
        status: 'Draft',
        by: person,
      })
      // Its page has its revision: the editor saves it as the person types, over that revision.
      const opened = (await live.itemPage({ id }))!.item
      const revision = opened.session!.revision
      const again = { ...opened, title: `${fact.title}, again` }
      const saved = await live.autosaveDraft({ fact: again, before: opened, revision })
      expect(saved.revision).toBeGreaterThan(revision)
      const reread = (await live.itemPage({ id }))!.item
      expect(reread).toMatchObject({ title: again.title, session: { revision: saved.revision } })
      // What the open editor reads every few seconds: the same draft, at the same revision.
      expect(await live.draftNow({ id })).toMatchObject({
        id,
        title: again.title,
        status: 'Draft',
        session: { revision: saved.revision },
      })
      // A save over a revision moved on since saves nothing: the editor reads it again first.
      const stale = await live
        .autosaveDraft({ fact: { ...again, title: 'Not saved' }, before: again, revision })
        .catch((e: unknown) => e)
      expect(stale).toMatchObject({ kind: 'conflict' })
      expect((await live.itemPage({ id }))!.item.title).toBe(again.title)
      // Nobody else sees it: not in their list, and its page is not found.
      await api().signIn({ name: colleague })
      expect((await api().contextPage()).some((f) => f.id === id)).toBe(false)
      expect(await api().itemPage({ id })).toBeNull()
      expect(await api().draftNow({ id })).toBeNull()
      await api().signIn({ name: person })
    })

    it.skipIf(lacks('signIn', 'getLibrary', 'itemPage', 'tryDraft'))(
      'tries a draft as agents would get it, today and published, and keeps nothing (FR-108)',
      async () => {
        const live = await signedIn()
        const { items } = await live.getLibrary()
        const from = items.find((f) => f.status === 'Live' && f.where.length >= 2)!
        const { item } = (await live.itemPage({ id: from.id }))!
        const words = 'Conformance: what agents get only once this is published.'
        // A change: agents get the item as it is today, and its new words after.
        const changed = await live.tryDraft({ fact: { ...item, summary: words }, isNew: false })
        expect(changed.question).toBeTruthy()
        expect(changed.draftId).toBe(item.id)
        const today = changed.before.items.find((i) => i.id === item.id)
        expect(today?.summary).toBeTruthy()
        expect(today?.summary).not.toBe(words)
        expect(changed.after.items.find((i) => i.id === item.id)?.summary).toBe(words)
        expect(changed.reach === null || changed.reach >= 0).toBe(true)
        // Nothing is kept: the item agents get is as it was.
        expect((await live.itemPage({ id: item.id }))!.item.summary).toBe(item.summary)
        // A new item about the same place: agents get it after, never today.
        const fresh = {
          ...item,
          id: 'new',
          title: 'Conformance: a new item to try',
          summary: words,
        }
        const added = await live.tryDraft({ fact: fresh, isNew: true })
        expect(added.draftId).not.toBe(item.id)
        expect(added.before.items.some((i) => i.id === added.draftId)).toBe(false)
        expect(added.after.items.find((i) => i.id === added.draftId)?.summary).toBe(words)
        // A question in words is asked as it was typed.
        const question = `What should I know about ${item.where[0]} in ${item.where[1]}?`
        const asked = await live.tryDraft({ fact: fresh, isNew: true, question })
        expect(asked.question).toBe(question)
      },
    )

    it.skipIf(
      lacks(
        'signIn',
        'getWorkspace',
        'getLibrary',
        'itemPage',
        'advancedPage',
        'setWritingHelp',
        'startWritingHelp',
        'writingHelp',
        'draftNow',
      ),
    )(
      "keeps writing help off until an admin turns it on, and then writes fields of the person's own draft as its own",
      async () => {
        const live = await signedIn()
        const { fact } = await newItem(live, '', '06')
        const blank = { ...fact, status: 'Draft' as const, summary: '', body: undefined }
        // Off as installed (the mock's demo starts on, so the admin turns it off first): not there
        // to ask, and no draft starts in it.
        const first = (await live.advancedPage()).writingHelp!
        if (first.on) await live.setWritingHelp({ on: false, version: first.version })
        const installed = (await live.advancedPage()).writingHelp!
        expect(installed.on).toBe(false)
        expect((await live.getWorkspace()).writingHelp).toBe(false)
        const refused = await live
          .startWritingHelp({ fact: blank, isNew: true })
          .catch((e: unknown) => e)
        expect(refused).toMatchObject({ message: 'An admin has turned off writing help.' })
        // Only an admin turns it on.
        await api().signIn({ name: bystander })
        const denied = await api()
          .setWritingHelp({ on: true, version: installed.version })
          .catch((e: unknown) => e)
        expect(denied).toMatchObject({ kind: 'forbidden' })
        await api().signIn({ name: person })
        await live.setWritingHelp({ on: true, version: installed.version })
        try {
          expect((await live.advancedPage()).writingHelp).toMatchObject({ on: true })
          expect((await live.getWorkspace()).writingHelp).toBe(true)
          // What the editor holds is kept as the person's own draft, with no title yet.
          const { id } = await live.startWritingHelp({ fact: blank, isNew: true })
          const opened = (await live.draftNow({ id }))!
          expect(opened).toMatchObject({ status: 'Draft', untitled: true })
          const heard: string[] = []
          const reply = await live.writingHelp({
            draftId: id,
            message: 'Ops told us a new customs rule stops our webshop orders to Norway.',
            live: { onEvent: (event) => void heard.push(event.type) },
          })
          expect(reply.stopped).toBeNull()
          expect(reply.reply).not.toBe('')
          expect(reply.changed).toContain('title')
          expect(heard).toContain('progress')
          expect(heard).toContain('written')
          // The draft holds what it wrote, each field stamped as writing help's, and is still a draft.
          const now = (await live.draftNow({ id }))!
          expect(now.title).not.toBe('')
          expect(now.untitled ?? false).toBe(false)
          expect(now.status).toBe('Draft')
          expect(now.session!.revision).toBeGreaterThan(opened.session!.revision)
          expect(now.session!.fields.title).toMatchObject({ by: 'writing_help' })
          // It writes only in the person's own draft.
          await api().signIn({ name: colleague })
          const theirs = await api()
            .writingHelp({ draftId: id, message: 'Change the title.' })
            .catch((e: unknown) => e)
          expect(theirs).toMatchObject({ kind: 'not-found' })
          await api().signIn({ name: person })
        } finally {
          const on = (await live.advancedPage()).writingHelp!
          await live.setWritingHelp({ on: false, version: on.version })
        }
      },
    )

    it.skipIf(lacks('signIn', 'searchScope'))(
      'searches what an item applies to without listing every value of a dimension (FR-107)',
      async () => {
        const live = await signedIn()
        // No words: the person's recent terms, the metrics and each dimension, never a dimension's values.
        const empty = await live.searchScope({ q: '' })
        expect(empty.nextCursor).toBeNull()
        expect(empty.recent.length).toBeLessThanOrEqual(6)
        expect(empty.metrics.length).toBeGreaterThan(0)
        expect(empty.groups.length).toBeGreaterThan(0)
        expect(empty.groups.every((g) => g.values.length === 0)).toBe(true)
        // Another name finds the value, named with its dimension and the name it matched.
        const norge = await live.searchScope({ q: 'norge' })
        expect(norge.groups.find((g) => g.dimension.key === 'dim:market')?.values[0]).toMatchObject(
          {
            key: 'val:market/norway',
            kind: 'dimension_value',
            name: 'Norway',
            alias: 'Norge',
            dimension: { key: 'dim:market', name: 'Market' },
          },
        )
        // Words that match thousands of values give a count and a few, grouped by dimension.
        const wide = await live.searchScope({ q: 'sale' })
        const campaigns = wide.groups.find((g) => g.dimension.key === 'dim:campaign')!
        expect(campaigns).toMatchObject({ named: false, dimension: { kind: 'dimension' } })
        expect(campaigns.count).toBeGreaterThan(100)
        expect(campaigns.values.length).toBeLessThanOrEqual(5)
        // Inside one dimension, a page at a time, in a fixed order.
        const first = await live.searchScope({ q: 'sale', dimension: 'dim:campaign', limit: 20 })
        const next = await live.searchScope({
          q: 'sale',
          dimension: 'dim:campaign',
          limit: 20,
          cursor: first.nextCursor!,
        })
        expect(first.groups[0]!.count).toBe(campaigns.count)
        expect(first.groups[0]!.values).toHaveLength(20)
        expect(first.nextCursor).toBe('20')
        const keys = new Set(first.groups[0]!.values.map((v) => v.key))
        expect(next.groups[0]!.values.some((v) => keys.has(v.key))).toBe(false)
      },
    )

    it.skipIf(lacks('signIn', 'getWorkspace', 'getLibrary', 'itemPage', 'saveItem', 'searchScope'))(
      'keeps a value an item applies to by its key, and offers it again as recent',
      async () => {
        const live = await signedIn()
        const { fact, relations } = await newItem(
          live,
          'Conformance: an item for one campaign',
          '03',
        )
        const hit = (
          await live.searchScope({ q: 'norway spring sale 2026 email', dimension: 'dim:campaign' })
        ).groups[0]!.values[0]!
        const scope = [
          ...(fact.scope ?? []),
          { key: hit.key, kind: 'value' as const, name: hit.name, dimension: 'Campaign' },
        ]
        const { id } = await saveAnswered(live, {
          fact: { ...fact, scope, where: scope.map((t) => t.name) },
          isNew: true,
          relations,
        })
        const page = (await live.itemPage({ id }))!
        expect(page.item.scope).toContainEqual({
          key: 'val:campaign/norway_spring_sale_2026_email',
          kind: 'value',
          name: 'Norway Spring Sale 2026 Email',
          dimension: 'Campaign',
        })
        expect(page.item.where).toContain('Norway Spring Sale 2026 Email')
        expect((await live.searchScope({ q: '' })).recent.map((h) => h.key)).toContain(hit.key)
      },
    )

    it.skipIf(
      lacks(
        'signIn',
        'getWorkspace',
        'getLibrary',
        'itemPage',
        'saveItem',
        'restoreAsDraft',
        'contextPage',
      ),
    )("restores an earlier version's words as a draft, and what agents get stays", async () => {
      const live = await signedIn()
      const { fact, relations } = await newItem(live, 'Conformance: an item to restore', '02')
      const { id } = await saveAnswered(live, { fact, isNew: true, relations })
      const page = (await live.itemPage({ id }))!
      await saveAnswered(live, {
        fact: { ...page.item, title: `${fact.title}, renamed` },
        isNew: false,
        relations,
      })
      const history = (await live.itemPage({ id }))!.history
      const first = history.at(-1)!
      const restored = await live.restoreAsDraft({ id, v: first.v })
      const rows = await live.contextPage()
      expect(rows.find((f) => f.id === restored.id)).toMatchObject({ status: 'Draft' })
      expect(rows.find((f) => f.id === id)).toMatchObject({
        status: 'Live',
        title: `${fact.title}, renamed`,
      })
    })

    it.skipIf(
      lacks('signIn', 'getWorkspace', 'getLibrary', 'itemPage', 'saveItem', 'compareVersions'),
    )('compares any two versions of an item agents got, the latest as it reads now', async () => {
      const live = await signedIn()
      const { fact, relations } = await newItem(live, 'Conformance: an item to compare', '04')
      const { id } = await saveAnswered(live, { fact, isNew: true, relations })
      const page = (await live.itemPage({ id }))!
      const renamed = `${fact.title}, renamed`
      await saveAnswered(live, { fact: { ...page.item, title: renamed }, isNew: false, relations })
      const versions = (await live.itemPage({ id }))!.history.filter((v) => v.comparable)
      expect(versions.length).toBeGreaterThan(1)
      const [latest, earliest] = [versions[0]!.v, versions.at(-1)!.v]
      const pair = (await live.compareVersions({ id, from: earliest, to: latest }))!
      expect(pair.fields.after).toMatchObject({ title: renamed, scope: page.item.where })
      expect([fact.title, renamed]).toContain(pair.fields.before.title)
      expect(pair.source.after).toContain(page.item.summary)
      // A version compared with itself is the same on both sides.
      const self = (await live.compareVersions({ id, from: latest, to: latest }))!
      expect(self.fields.before).toEqual(self.fields.after)
      expect(self.source.before).toBe(self.source.after)
      const back = (await live.compareVersions({ id, from: latest, to: earliest }))!
      expect(back.fields.before).toEqual(pair.fields.after)
      expect(back.fields.after).toEqual(pair.fields.before)
      expect(back.source.before).toBe(pair.source.after)
      expect(back.source.after).toBe(pair.source.before)
      expect(await live.compareVersions({ id, from: latest + 100, to: latest })).toBeNull()
      expect(await live.compareVersions({ id: 'itm_nothere001', from: 1, to: 1 })).toBeNull()
    })

    it.skipIf(
      lacks(
        'signIn',
        'getWorkspace',
        'getLibrary',
        'itemPage',
        'sendSuggestion',
        'withdrawSuggestion',
        'getInbox',
      ),
    )(
      "sends a suggestion to an item's owners, which waits for them until it is withdrawn",
      async () => {
        await api().signIn({ name: colleague })
        const live = api()
        const { domains, people } = await live.getWorkspace()
        const them = people.find((p) => p.name === colleague)!
        const item = (await live.getLibrary()).items.find(
          (f) => f.status === 'Live' && !them.owns.includes(f.domain) && !f.owners,
        )!
        const { item: full } = (await live.itemPage({ id: item.id }))!
        const owner = domains.find((d) => d.id === item.domain)!.owners[0]!
        const sent = {
          factId: item.id,
          title: `${item.title}, as suggested`,
          by: colleague,
          to: owner,
          domain: item.domain,
          at: 'just now',
        }
        const { id } = await live.sendSuggestion({ sent, fact: { ...full, title: sent.title } })
        expect((await live.getInbox()).sent).toContainEqual({ ...sent, id })
        // What agents get stays as it was until an owner decides.
        expect((await live.itemPage({ id: item.id }))!.item.title).toBe(full.title)
        await live.withdrawSuggestion({ id })
        expect((await live.getInbox()).sent.map((x) => x.id)).not.toContain(id)
        await api().signIn({ name: person })
      },
    )

    it.skipIf(lacks('signIn', 'getWorkspace'))(
      'names the domains with their owners, and the people with what they own',
      async () => {
        const { domains, people } = await (await signedIn()).getWorkspace()
        expect(domains.length).toBeGreaterThan(0)
        const names = people.map((p) => p.name)
        expect(names).toContain(person)
        for (const d of domains) {
          expect(d.name, d.id).not.toBe('')
          for (const owner of d.owners) expect(names, d.id).toContain(owner)
        }
        const me = people.find((p) => p.name === person)!
        expect(me.owns.length).toBeGreaterThan(0)
        for (const id of me.owns)
          expect(domains.find((d) => d.id === id)?.owners, id).toContain(person)
      },
    )

    it.skipIf(lacks('signIn', 'getConnectRequest', 'answerConnectRequest'))(
      "an agent's sign-in nobody started has ended: nothing to show, and no answer is taken",
      async () => {
        const live = await signedIn()
        const unknown = 'no-agent-asked-to-connect-with-this-link-00'
        expect(await live.getConnectRequest({ id: unknown })).toBeNull()
        await expect(live.answerConnectRequest({ id: unknown, allow: true })).rejects.toMatchObject(
          {
            kind: 'not-found',
          },
        )
      },
    )

    it.skipIf(lacks('signIn', 'getInbox', 'copyQuestionLink', 'getQuestion'))(
      "passes a card's question on as a link: copied again it is the same link, and its day shows",
      async () => {
        const live = await signedIn()
        const card = (await live.getInbox()).cards.find((c) =>
          c.secondary.includes('Ask someone who knows'),
        )
        expect(card).toBeDefined()
        const first = await live.copyQuestionLink({ card: card!.id })
        expect((await live.copyQuestionLink({ card: card!.id })).id).toBe(first.id)
        const question = await live.getQuestion({ id: first.id })
        expect(question).toMatchObject({
          id: first.id,
          kind: card!.type === 'gap' ? 'gap' : 'check',
          open: true,
        })
        expect(question.topic).not.toBe('')
        expect((await live.getInbox()).cards.find((c) => c.id === card!.id)?.asked?.on).toBeTruthy()
        await expect(
          live.getQuestion({ id: '00000000-0000-4000-8000-0000000000ff' }),
        ).rejects.toMatchObject({ kind: 'not-found' })
      },
    )

    it.skipIf(
      lacks(
        'signIn',
        'getWorkspace',
        'invite',
        'readInvite',
        'resendInvite',
        'revokeInvite',
        'undo',
      ),
    )(
      'invites with a link, lists the invite apart with the domains it will own, and takes it back',
      async () => {
        const live = await signedIn()
        const before = await live.getWorkspace()
        const domain = before.people.find((p) => p.name === person)!.owns[0]!
        const email = `invited.${Date.now()}@larchwood.example`
        const made = await live.invite({ emails: [email, email], admin: false, owns: [domain] })
        expect(made.links.map((l) => l.email)).toEqual([email])
        const token = /#\/signin\?invite=([A-Za-z0-9_-]{43})$/.exec(made.links[0]!.link)?.[1]
        expect(token, made.links[0]!.link).toBeDefined()
        expect(await live.readInvite({ token: token! })).toMatchObject({
          email,
          admin: false,
          domains: [before.domains.find((d) => d.id === domain)!.name],
        })
        const after = await live.getWorkspace()
        const invite = after.invites.find((i) => i.email === email)!
        expect(invite).toMatchObject({ admin: false, willOwn: [domain] })
        // Nobody here yet: never among the members, nor a domain's owners.
        expect(after.people.some((p) => p.email === email)).toBe(false)
        expect(after.domains.find((d) => d.id === domain)!.owners).not.toContain(email)
        // Someone here already, and an open invite, are named, not invited again.
        const mine = emailOf(after.people.find((p) => p.name === person)!)
        const again = await live.invite({ emails: [email, mine], admin: false, owns: [] })
        expect(again.links).toEqual([])
        expect(again.skipped).toEqual([
          { email, why: 'pending' },
          { email: mine, why: 'member' },
        ])
        // Sending it again gives a new link; the old one opens nothing.
        const resent = await live.resendInvite({ id: invite.id })
        expect(resent.link).not.toBe(made.links[0]!.link)
        expect(await live.readInvite({ token: token! })).toBeNull()
        // Taken back, it is gone; Undo invites them again.
        const taken = await live.revokeInvite({ id: invite.id })
        expect((await live.getWorkspace()).invites.some((i) => i.email === email)).toBe(false)
        await live.undo({ token: taken.undo.token })
        const back = (await live.getWorkspace()).invites.find((i) => i.email === email)!
        expect(back).toMatchObject({ willOwn: [domain] })
        await live.revokeInvite({ id: back.id })
      },
    )

    it.skipIf(lacks('signIn', 'getWorkspace', 'setOwner', 'setAdmin', 'removePerson', 'undo'))(
      'changes owners and roles, keeps an owner on every domain, and removes with Undo',
      async () => {
        const live = await signedIn()
        const { domains, people } = await live.getWorkspace()
        const domain = people.find((p) => p.name === person)!.owns[0]!
        const them = people.find((p) => p.name === colleague)!.id
        // A colleague becomes an owner, and stops being one.
        expect(await live.setOwner({ id: them, domain, own: true })).toEqual({ done: true })
        expect((await live.getWorkspace()).domains.find((d) => d.id === domain)!.owners).toContain(
          colleague,
        )
        expect(await live.setOwner({ id: them, domain, own: false })).toEqual({ done: true })
        // The only owner of a domain stays.
        const sole = domains.find((d) => d.owners.length === 1)
        if (sole) {
          const id = people.find((p) => p.name === sole.owners[0])!.id
          expect(await live.setOwner({ id, domain: sole.id, own: false })).toEqual({
            done: false,
            last: true,
          })
        }
        // An admin makes a colleague an admin, and a member again.
        await live.setAdmin({ id: them, admin: true })
        expect((await live.getWorkspace()).people.find((p) => p.name === colleague)!.admin).toBe(
          true,
        )
        await live.setAdmin({ id: them, admin: false })
        expect((await live.getWorkspace()).people.find((p) => p.name === colleague)!.admin).toBe(
          false,
        )
        // Someone who owns a domain alone hands over first; anyone else goes, and Undo brings them back.
        const alone = people.find(
          (p) =>
            p.name !== person &&
            domains.some((d) => d.owners.length === 1 && d.owners[0] === p.name),
        )
        if (alone) {
          const refused = await live.removePerson({ id: alone.id })
          expect(refused).toMatchObject({ removed: false })
          expect((refused as { alone: string[] }).alone.length).toBeGreaterThan(0)
        }
        const leaver = people.find((p) => p.name !== person && !p.owns.length && !p.admin)!
        const removed = await live.removePerson({ id: leaver.id })
        expect(removed).toMatchObject({ removed: true })
        expect((await live.getWorkspace()).people.some((p) => p.name === leaver.name)).toBe(false)
        await live.undo({ token: (removed as Undoable).undo.token })
        expect((await live.getWorkspace()).people.some((p) => p.name === leaver.name)).toBe(true)
      },
    )

    it.skipIf(lacks('signIn', 'getWorkspace'))(
      'names the workspace, as an admin named it',
      async () => {
        expect((await (await signedIn()).getWorkspace()).name).not.toBe('')
      },
    )

    it.skipIf(lacks('signIn', 'getWorkspace', 'addDomain', 'updateDomain', 'removeDomain'))(
      'adds a domain from its page, renames it and writes its text, and deletes it while empty',
      async () => {
        const live = await signedIn()
        const name = `Finance ${Date.now() % 100_000}`
        const { id } = await live.addDomain({ name, owners: [person], text: 'Costs and budgets.' })
        let made = (await live.getWorkspace()).domains.find((d) => d.id === id)
        expect(made).toMatchObject({ name, owners: [person], covers: 'Costs and budgets.' })
        expect(made?.sandbox).toBeFalsy()
        const text = 'Costs, budgets and payroll.\n\nHouse rules: money is in euros.'
        await live.updateDomain({ id, name: `${name} and payroll`, text })
        made = (await live.getWorkspace()).domains.find((d) => d.id === id)
        expect(made).toMatchObject({
          name: `${name} and payroll`,
          text,
          covers: 'Costs, budgets and payroll.',
        })
        await live.removeDomain({ id })
        expect((await live.getWorkspace()).domains.some((d) => d.id === id)).toBe(false)
      },
    )

    it.skipIf(lacks('signIn', 'getWorkspace', 'getLibrary', 'removeDomain'))(
      "doesn't delete a domain with context, nor the sandbox",
      async () => {
        const live = await signedIn()
        const { domains } = await live.getWorkspace()
        const items = (await live.getLibrary()).items
        const held = domains.find((d) =>
          items.some(
            (f) => f.domain === d.id && (f.status === 'Live' || f.status === 'Needs a recheck'),
          ),
        )!
        await expect(live.removeDomain({ id: held.id })).rejects.toMatchObject({
          kind: 'conflict',
          message: expect.stringMatching(/Only an empty domain can be deleted/) as unknown,
        })
        const sandbox = domains.find((d) => d.sandbox)!
        expect(sandbox, 'a sandbox').toBeDefined()
        await expect(live.removeDomain({ id: sandbox.id })).rejects.toMatchObject({
          kind: 'conflict',
        })
        expect((await live.getWorkspace()).domains.map((d) => d.id)).toEqual(
          domains.map((d) => d.id),
        )
      },
    )

    it.skipIf(lacks('signIn', 'getSettings', 'setTool'))(
      'switches a tool agents call off and on again',
      async () => {
        const live = await signedIn()
        const before = await live.getSettings()
        expect(Object.keys(before.tools).sort()).toEqual([
          'find_context',
          'get_context',
          'read_context',
          'read_draft',
          'report',
          'send_draft',
          'write_draft',
        ])
        await live.setTool({ name: 'send_draft', on: false })
        expect((await live.getSettings()).tools.send_draft).toBe(false)
        await live.setTool({ name: 'send_draft', on: true })
        expect((await live.getSettings()).tools.send_draft).toBe(true)
        await live.setTool({ name: 'read_context', on: false })
        expect((await live.getSettings()).tools.read_context).toBe(false)
        await live.setTool({ name: 'read_context', on: true })
        expect((await live.getSettings()).tools.read_context).toBe(true)
      },
    )

    it.skipIf(lacks('signIn', 'getSettings', 'getWorkspace', 'setPause'))(
      'pauses sharing for everything, or for one domain at a time, and lets it go on',
      async () => {
        const live = await signedIn()
        expect((await live.getSettings()).pause).toEqual({ all: false, domain: null })
        await live.setPause({ all: true })
        expect((await live.getSettings()).pause.all).toBe(true)
        await live.setPause({ all: false })
        const [first, second] = (await live.getWorkspace()).domains
        await live.setPause({ domain: first!.id })
        expect((await live.getSettings()).pause).toEqual({ all: false, domain: first!.id })
        // Another domain paused lets the first go on.
        await live.setPause({ domain: second!.id })
        expect((await live.getSettings()).pause.domain).toBe(second!.id)
        await live.setPause({ domain: null })
        expect((await live.getSettings()).pause).toEqual({ all: false, domain: null })
      },
    )

    it.skipIf(lacks('signIn', 'listAgentConnections', 'revokeAgent'))(
      'lists every agent by name, one row each, with what it may do, and revokes one',
      async () => {
        const live = await signedIn()
        const rows = await live.listAgentConnections()
        expect(rows.length).toBeGreaterThan(1)
        expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length)
        for (const r of rows) {
          expect(r.agent).not.toBe('')
          expect(['app', 'key']).toContain(r.kind)
          // Every tool, by the names agents know, each on or off and allowed or not.
          expect(r.tools.map((t) => t.tool)).toEqual([...agentToolNames])
          // An access key can never have a tool that writes or reads as a person.
          if (r.kind === 'key')
            for (const tool of personTools)
              expect(r.tools.find((t) => t.tool === tool)).toMatchObject({
                on: false,
                allowed: false,
              })
          expect(r.since).toMatch(/^\d{1,2} [A-Z][a-z]{2,4} \d{4}$/)
          expect(r.used).not.toBe('')
        }
        // Kofi's Claude Code is named, and so is what it sent.
        const kofi = rows.find((r) => r.agent === 'Claude Code' && r.who === 'Kofi Mensah')
        expect(kofi).toMatchObject({ kind: 'app' })
        expect(toolsOn(kofi!, {})).toEqual([...agentToolNames])
        // An admin switched send_draft off for Ines's, and only that.
        const ines = rows.find((r) => r.who === 'Ines Duarte')!
        expect(ines).toMatchObject({ setBy: { name: 'Jon Abara' } })
        expect(toolsOn(ines, {})).toEqual(agentToolNames.filter((t) => t !== 'send_draft'))
        const gone = rows.find((r) => r.who !== person && r.kind === 'app') ?? rows[0]!
        await live.revokeAgent({ id: gone.id })
        const after = await live.listAgentConnections()
        expect(after.some((r) => r.id === gone.id)).toBe(false)
        expect(after.length).toBe(rows.length - 1)
        await expect(live.revokeAgent({ id: gone.id })).rejects.toMatchObject({ kind: 'not-found' })
      },
    )

    it.skipIf(lacks('signIn', 'listAgentConnections', 'setAgentTool'))(
      'switches one tool per agent, never widening what it was allowed',
      async () => {
        const live = await signedIn()
        const rows = await live.listAgentConnections()
        const app = rows.find((r) => r.kind === 'app' && r.tools.every((t) => t.allowed && t.on))!
        await live.setAgentTool({ id: app.id, tool: 'send_draft', on: false })
        let now = (await live.listAgentConnections()).find((r) => r.id === app.id)!
        expect(toolsOn(now, {})).toEqual(agentToolNames.filter((t) => t !== 'send_draft'))
        expect(now.setBy?.name).toBe(person)
        // Every tool off: the agent is off.
        for (const tool of agentToolNames) await live.setAgentTool({ id: app.id, tool, on: false })
        now = (await live.listAgentConnections()).find((r) => r.id === app.id)!
        expect(toolsOn(now, {})).toEqual([])
        for (const tool of agentToolNames) await live.setAgentTool({ id: app.id, tool, on: true })
        now = (await live.listAgentConnections()).find((r) => r.id === app.id)!
        expect(toolsOn(now, {})).toEqual([...agentToolNames])
        // An app the person allowed only to read never suggests, whatever its switch says.
        const reader = rows.find((r) => r.tools.some((t) => !t.allowed && r.kind === 'app'))
        if (reader) {
          await live.setAgentTool({ id: reader.id, tool: 'send_draft', on: true })
          now = (await live.listAgentConnections()).find((r) => r.id === reader.id)!
          expect(toolsOn(now, {})).not.toContain('send_draft')
        }
      },
    )

    it.skipIf(
      lacks('signIn', 'createAccessKey', 'renameAccessKey', 'listAgentConnections', 'revokeAgent'),
    )('creates a named access key that is shown once, renames it, and revokes it', async () => {
      const live = await signedIn()
      const before = await live.listAgentConnections()
      await expect(live.createAccessKey({ name: '   ' })).rejects.toMatchObject({
        kind: 'invalid',
      })
      const { key } = await live.createAccessKey({ name: 'Weekly sales digest' })
      expect(key.length).toBeGreaterThanOrEqual(32)
      const rows = await live.listAgentConnections()
      const made = rows.filter((r) => r.kind === 'key' && !before.some((b) => b.id === r.id))
      expect(made).toHaveLength(1)
      expect(made[0]).toMatchObject({
        agent: 'Weekly sales digest',
        who: person,
        used: 'Never',
      })
      expect(toolsOn(made[0]!, {})).toEqual(agentToolNames.filter((t) => !personTools.includes(t)))
      expect(made[0]!.since).toMatch(/^\d{1,2} [A-Z][a-z]{2,4} \d{4}$/)
      // Only the answer that made it holds the key: no read says it again.
      expect(JSON.stringify(rows)).not.toContain(key)
      expect(JSON.stringify(await live.getSettings())).not.toContain(key)
      // An access key names no person, so it can never suggest.
      await expect(
        live.setAgentTool({ id: made[0]!.id, tool: 'send_draft', on: true }),
      ).rejects.toMatchObject({ kind: 'not-found' })
      await live.renameAccessKey({ id: made[0]!.id, name: 'Monday sales digest' })
      expect((await live.listAgentConnections()).find((r) => r.id === made[0]!.id)).toMatchObject({
        agent: 'Monday sales digest',
      })
      await live.revokeAgent({ id: made[0]!.id })
      const after = await live.listAgentConnections()
      expect(after.some((r) => r.id === made[0]!.id)).toBe(false)
      expect(after.length).toBe(rows.length - 1)
    })

    it.skipIf(
      lacks(
        'signIn',
        'getWorkspace',
        'listAgentConnections',
        'getAutoPublish',
        'setAutoPublish',
        'getDomainPolicies',
        'setAgentPolicy',
        'endAgentPolicy',
      ),
    )(
      'lets an owner choose an agent that publishes without review, once an admin allows it',
      async () => {
        const live = await signedIn()
        const { people, domains } = await live.getWorkspace()
        const owns = people.find((p) => p.name === person)!.owns
        const domain = owns[0]!
        const app = (await live.listAgentConnections()).find((r) => r.kind === 'app')!
        const policy = { agentId: app.id, domain, perDay: 5 }
        // Off for the workspace as it starts: nobody sets one.
        expect(await live.getAutoPublish()).toEqual({ on: false, open: 0 })
        expect(await live.getDomainPolicies({ domain })).toMatchObject({
          on: false,
          canSet: true,
          policies: [],
        })
        await expect(
          live.setAgentPolicy({ ...policy, reason: 'Its rules were right' }),
        ).rejects.toMatchObject({ kind: 'conflict' })
        // An admin switches it on; the owner sets one, which the agent's row and the domain show.
        await live.setAutoPublish({ on: true })
        // An admin who does not own a domain cannot set one there: only its owners do.
        const other = domains.find((d) => !owns.includes(d.id))
        if (other) {
          expect(await live.getDomainPolicies({ domain: other.id })).toMatchObject({
            canSet: false,
            agents: [],
          })
          await expect(
            live.setAgentPolicy({ ...policy, domain: other.id, reason: 'Not mine' }),
          ).rejects.toMatchObject({ kind: 'forbidden' })
        }
        const set = await live.setAgentPolicy({ ...policy, reason: 'Its rules were right' })
        expect(set).toMatchObject({
          agentId: app.id,
          agent: app.agent,
          who: app.who,
          domain,
          perDay: 5,
          setBy: person,
          reason: 'Its rules were right',
          today: 0,
          canEnd: true,
        })
        expect(set.setOn).toMatch(/^\d{1,2} [A-Z][a-z]{2,4} \d{4}$/)
        expect(
          (await live.listAgentConnections()).find((r) => r.id === app.id)!.policies,
        ).toMatchObject([{ id: set.id, domain }])
        expect((await live.getDomainPolicies({ domain })).policies).toMatchObject([{ id: set.id }])
        expect(await live.getAutoPublish()).toEqual({ on: true, open: 1 })
        // Setting it again replaces it: one policy per agent and domain.
        const again = await live.setAgentPolicy({ ...policy, perDay: 3, reason: 'Fewer a day' })
        expect((await live.getDomainPolicies({ domain })).policies).toMatchObject([
          { id: again.id, perDay: 3 },
        ])
        // Turn off ends it at once; the workspace switch off ends every one.
        await live.endAgentPolicy({ id: again.id, from: 'agents' })
        expect((await live.getDomainPolicies({ domain })).policies).toEqual([])
        await live.setAgentPolicy({ ...policy, reason: 'Back on' })
        expect(await live.setAutoPublish({ on: false })).toEqual({ ended: 1 })
        expect(await live.getAutoPublish()).toEqual({ on: false, open: 0 })
        expect((await live.listAgentConnections()).find((r) => r.id === app.id)!.policies).toEqual(
          [],
        )
      },
    )

    it.skipIf(lacks('signIn', 'checkConnect'))(
      'waits while no agent signed in since the wait began',
      async () => {
        expect(
          await (await signedIn()).checkConnect({ since: Date.now(), agent: 'Claude Code' }),
        ).toEqual({ state: 'waiting' })
      },
    )

    it.skipIf(lacks('signIn', 'integrationsPage', 'integrationPage', 'getSettings'))(
      "lists the tools connected, each with how it is, and opens each one's page",
      async () => {
        const live = await signedIn()
        const { sources, connectable } = await live.integrationsPage()
        expect(sources.length).toBeGreaterThan(0)
        expect(new Set(sources.map((s) => s.id)).size).toBe(sources.length)
        expect(connectable).toEqual(
          expect.arrayContaining(['cube', 'google-drive', 'git-markdown']),
        )
        // Settings' menu counts the same tools.
        expect((await live.getSettings()).connected).toEqual(
          expect.arrayContaining([...new Set(sources.map((s) => s.connector))]),
        )
        for (const s of sources) {
          const tool = connectorById(s.connector)
          expect(tool, s.id).toBeDefined()
          expect(['never', 'ok', 'partial', 'failed', 'refused'], s.id).toContain(s.state.last)
          // A paused tool has no read pending; any other waits for its time, the job or its turn.
          if (s.state.intent === 'active') {
            expect(['scheduled', 'queued', 'reading'], s.id).toContain(s.state.read)
            expect(s.state.next.time, s.id).toMatch(/^\d{2}:\d{2}$/)
          } else expect(s.state, s.id).toEqual({ intent: 'paused', last: s.state.last })
          expect(s.every, s.id).toMatch(/^(every [a-z0-9 ]+|when asked)$/)
          expect(s.staleAfter, s.id).toMatch(/^\d+ (minute|hour|day)s?$/)
          if (s.last) expect(s.last.at.time, s.id).toMatch(/^\d{2}:\d{2}$/)
          // A definitions tool holds definitions, a context tool documents; never both.
          expect(!!(s.definitions && s.documents), s.id).toBe(false)
          if (tool!.kind === 'definitions') expect(s.definitions, s.id).not.toBeNull()
          if (tool!.kind === 'context') expect(s.documents, s.id).not.toBeNull()
          const page = await live.integrationPage({ id: s.id })
          expect(page?.source, s.id).toEqual(s)
          for (const a of page!.activity) {
            expect(['ok', 'changed', 'failed'], s.id).toContain(a.tone)
            expect(a.what, s.id).not.toBe('')
          }
          for (const row of page!.connection) {
            expect(row.label, s.id).not.toBe('')
            // A secret is never shown: only whether one is set.
            expect(row.value, s.id).not.toMatch(/token_|BEGIN PRIVATE KEY|private_key/)
          }
        }
        expect(await live.integrationPage({ id: 'no-such-tool' })).toBeNull()
      },
    )

    it.skipIf(lacks('signIn', 'integrationsPage', 'integrationPage'))(
      "a document tool's page lists what its read made: suggestions waiting for owners, none published by the read",
      async () => {
        const live = await signedIn()
        const drive = (await live.integrationsPage()).sources.find(
          (s) => s.connector === 'google-drive',
        )
        expect(drive?.documents?.waiting).toBeGreaterThan(0)
        expect(drive!.inbox).toMatch(/^\/inbox/)
        const page = (await live.integrationPage({ id: drive!.id }))!
        expect(page.folders.length).toBeGreaterThan(0)
        for (const f of page.folders) {
          expect(f.folder).not.toBe('')
          expect(f.documents).toBeGreaterThanOrEqual(0)
        }
        const waiting = page.documents.filter((d) => d.state === 'waiting')
        expect(waiting.length).toBeGreaterThan(0)
        // Each links to its card in the Inbox where the binding knows it.
        expect(waiting.some((d) => /^\/inbox\?(.*&)?card=/.test(d.href ?? ''))).toBe(true)
        for (const d of page.documents)
          expect(d.href === undefined || d.state === 'waiting').toBe(true)
      },
    )

    it.skipIf(lacks('signIn', 'integrationsPage', 'readIntegration', 'pauseIntegration'))(
      'reads a tool again, and pauses reading it until an admin lets it go on',
      async () => {
        const live = await signedIn()
        const source = async (id: string) =>
          (await live.integrationsPage()).sources.find((s) => s.id === id)!
        const cube = (await live.integrationsPage()).sources.find((s) => s.connector === 'cube')!
        await live.readIntegration({ id: cube.id })
        // Asked to read: queued for the job, or already being read.
        const asked = (await source(cube.id)).state
        expect(asked.intent === 'active' ? asked.read : null).toMatch(/^(queued|reading)$/)
        await live.pauseIntegration({ id: cube.id, paused: true })
        const paused = await source(cube.id)
        expect(paused.state.intent).toBe('paused')
        await expect(live.readIntegration({ id: cube.id })).rejects.toMatchObject({
          kind: 'conflict',
        })
        await live.pauseIntegration({ id: cube.id, paused: false })
        expect((await source(cube.id)).state.intent).toBe('active')
        await expect(live.readIntegration({ id: 'no-such-tool' })).rejects.toMatchObject({
          kind: 'not-found',
        })
      },
    )

    it.skipIf(lacks('signIn', 'connectForm'))(
      "draws a tool's connect form from its connector's manifest, and a connected one's settings without a secret",
      async () => {
        const live = await signedIn()
        const fresh = (await live.connectForm({ id: 'git-markdown' }))!
        expect(fresh).toMatchObject({ connector: 'git-markdown', source: null, chosen: [] })
        const field = (key: string) => fresh.fields.find((f) => f.key === key)
        expect(field('repository')).toMatchObject({ kind: 'address', required: true })
        expect(field('ref')?.value).toBe('main')
        expect(fresh.secrets).toEqual([expect.objectContaining({ key: 'token', set: false })])
        expect(fresh.every).toBe('every day')
        expect(fresh.perDay).toBeGreaterThan(0)
        // A connected tool's form is its settings, by its page's id: secrets only as set or not.
        const drive = (await live.integrationsPage()).sources.find(
          (s) => s.connector === 'google-drive',
        )!
        const settings = (await live.connectForm({ id: drive.id }))!
        expect(settings.source).toMatchObject({ id: drive.id })
        expect(settings.source!.revision).toBeGreaterThan(0)
        expect(settings.chosen.length).toBeGreaterThan(0)
        for (const c of settings.chosen) expect(c.domain, c.id).not.toBeNull()
        expect(settings.secrets.map((s) => s.key)).toEqual(['serviceAccountKey'])
        expect(JSON.stringify(settings)).not.toMatch(/private_key|BEGIN PRIVATE KEY/)
        expect(await live.connectForm({ id: 'no-such-tool' })).toBeNull()
      },
    )

    it.skipIf(lacks('signIn', 'testIntegration'))(
      "tests a tool's settings, keeping nothing: what it may read, or why it can't",
      async () => {
        const live = await signedIn()
        const config = { repository: repository.address, ref: 'main', folder: 'docs' }
        const secrets = { token: repository.token ?? '' }
        const test = await live.testIntegration({ connector: 'git-markdown', config, secrets })
        expect(test.ok, JSON.stringify(test)).toBe(true)
        expect(test.steps.length).toBeGreaterThan(0)
        for (const step of test.steps) expect(step.status, step.title).not.toBe('failed')
        expect(test.scopes.length).toBeGreaterThan(0)
        expect(new Set(test.scopes.map((s) => s.id)).size).toBe(test.scopes.length)
        // Nothing was connected by the test.
        expect(
          (await live.integrationsPage()).sources.some((s) => s.connector === 'git-markdown'),
        ).toBe(false)
        const empty = await live.testIntegration({
          connector: 'git-markdown',
          config: { ...config, repository: '' },
          secrets,
        })
        expect(empty.ok).toBe(false)
      },
    )

    it.skipIf(
      lacks(
        'signIn',
        'testIntegration',
        'connectIntegration',
        'changeIntegration',
        'disconnectIntegration',
        'connectForm',
        'integrationsPage',
        'getLibrary',
      ),
    )(
      'connects a tool, changes its settings and disconnects it; nothing is published by any of it',
      async () => {
        const live = await signedIn()
        const published = async () =>
          (await live.getLibrary()).items.filter((f) => f.status === 'Live').length
        const before = await published()
        const config = { repository: repository.address, ref: 'main', folder: 'docs' }
        const secrets = { token: repository.token ?? '' }
        const test = await live.testIntegration({ connector: 'git-markdown', config, secrets })
        const { domains } = await live.getWorkspace()
        const scope = test.scopes[0]!
        const chosen = [{ id: scope.id, title: scope.title, domain: domains[0]!.id }]
        await expect(
          live.connectIntegration({
            connector: 'git-markdown',
            config,
            secrets,
            chosen,
            readsAll: false,
            reason: '',
          }),
        ).rejects.toMatchObject({ kind: 'invalid' })
        const added = await live.connectIntegration({
          connector: 'git-markdown',
          config,
          secrets,
          chosen,
          readsAll: false,
          reason: 'Our handbook lives in Git',
        })
        const row = (await live.integrationsPage()).sources.find((s) => s.id === added.id)
        expect(row?.connector).toBe('git-markdown')
        const form = (await live.connectForm({ id: added.id }))!
        expect(form.source?.id).toBe(added.id)
        expect(form.chosen).toEqual(chosen)
        expect(form.fields.find((f) => f.key === 'repository')?.value).toBe(repository.address)
        if (repository.token) {
          expect(form.secrets.find((s) => s.key === 'token')?.set).toBe(true)
          expect(JSON.stringify(form)).not.toContain(repository.token)
        }
        // Change settings: a secret left empty stays, and the change keeps what it was given.
        const changed = [{ ...chosen[0]!, domain: domains.at(-1)!.id }]
        await live.changeIntegration({
          id: added.id,
          revision: form.source!.revision,
          config: { ...config, ref: 'main' },
          secrets: { token: '' },
          chosen: changed,
          readsAll: false,
          reason: 'The handbook moved to another domain',
        })
        const after = (await live.connectForm({ id: added.id }))!
        expect(after.chosen).toEqual(changed)
        if (repository.token) expect(after.secrets.find((s) => s.key === 'token')?.set).toBe(true)
        await live.disconnectIntegration({ id: added.id })
        expect((await live.integrationsPage()).sources.some((s) => s.id === added.id)).toBe(false)
        expect(await live.integrationPage({ id: added.id })).toBeNull()
        await expect(live.disconnectIntegration({ id: added.id })).rejects.toMatchObject({
          kind: 'not-found',
        })
        expect(await published()).toBe(before)
      },
    )

    it.skipIf(lacks('signIn', 'advancedPage'))(
      'reads Settings, Advanced: every setting in words, what was deleted, the log, jobs and editions',
      async () => {
        const page = await (await signedIn()).advancedPage()
        const rows = page.settings.flatMap((g) => g.rows)
        expect(rows.map((r) => r.key).sort()).toEqual([...settingKeys].sort())
        expect(page.settings.some((g) => g.group === 'Other')).toBe(false)
        for (const r of rows) {
          expect(r.value, r.key).not.toBe('')
          expect(r.what, r.key).not.toBe('')
          if (r.changed) expect(r.changed.who, r.key).not.toBe('')
        }
        expect(rows.find((r) => r.key === 'privacy.min_count')).toMatchObject({
          value: '5',
          changed: null,
        })
        for (const d of page.deleted) expect(d.hint).toMatch(/^Deleted by .+, .+: .+\.$/)
        expect(new Set(page.deleted.map((d) => d.key)).size).toBe(page.deleted.length)
        expect(page.history.length).toBeGreaterThan(0)
        for (const h of page.history) {
          expect(h.who).not.toBe('')
          expect(h.what).not.toBe('')
        }
        for (const e of page.editions) expect(e.label).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/)
      },
    )

    it.skipIf(lacks('signIn', 'hostingPage'))(
      'reads Settings, Hosting: each listed variable once, a secret only as set or not, for an admin alone',
      async () => {
        const values = await (await signedIn()).hostingPage()
        const keys = values.map((v) => v.key)
        expect([...keys].sort()).toEqual(hostingVariables.map((v) => v.key).sort())
        for (const v of values) {
          const listed = hostingVariables.find((h) => h.key === v.key)!
          expect(v.secret, v.key).toBe(!!listed.secret)
          if (v.secret) expect(v.value, v.key).toBeNull()
          expect(['environment', 'default'], v.key).toContain(v.source)
        }
        // The service always has its database: set, and never shown.
        expect(values.find((v) => v.key === 'DATABASE_URL')).toMatchObject({
          value: null,
          secret: true,
          source: 'environment',
        })
        await api().signIn({ name: bystander })
        await expect(api().hostingPage()).rejects.toMatchObject({ kind: 'forbidden' })
      },
    )

    it.skipIf(lacks('signIn', 'checkHistory', 'exportHistory', 'exportContext'))(
      'checks the history chain, and exports the log and the context as files',
      async () => {
        const live = await signedIn()
        expect((await live.checkHistory()).whole).toBe(true)
        const log = await live.exportHistory()
        expect(log.name).toMatch(/^history-.+\.jsonl$/)
        expect(log.content.split('\n').length).toBeGreaterThan(0)
        for (const line of log.content.split('\n'))
          expect(() => JSON.parse(line) as unknown).not.toThrow()
        const context = await live.exportContext()
        expect(context.name).toMatch(/^context-.+\.json$/)
        expect(JSON.parse(context.content)).toBeTypeOf('object')
      },
    )

    it.skipIf(lacks('signIn', 'getSession', 'getWorkspace', 'setAbout'))(
      'keeps what the business is about',
      async () => {
        const live = await signedIn()
        // The person's workspace has finished its setup: it opens on the Inbox, not the checklist.
        expect((await live.getSession()).install).toBe('normal')
        const text = 'We rent bikes in three cities.\n\n- Ride: one rental, paid when it ends.'
        await live.setAbout({ text })
        const workspace = await live.getWorkspace()
        expect(workspace.about).toBe(text)
      },
    )

    it.skipIf(lacks('signIn', 'getWorkspace', 'getVocabulary', 'draftAbout'))(
      'writes a first version of what the business is about from its names, and saves nothing',
      async () => {
        const live = await signedIn()
        const before = (await live.getWorkspace()).about
        const { text } = await live.draftAbout()
        expect([...text].length).toBeGreaterThan(0)
        expect([...text].length).toBeLessThanOrEqual(ABOUT_BUSINESS_MAX)
        const { metrics } = await live.getVocabulary()
        expect(metrics.some((m) => text.includes(m.name))).toBe(true)
        expect((await live.getWorkspace()).about).toBe(before)
      },
    )

    it.skipIf(lacks('signIn', 'getVocabulary'))(
      'lists the metrics, and the dimensions with their counts and the values context names',
      async () => {
        const vocabulary = await (await signedIn()).getVocabulary()
        expect(vocabulary.metrics.map((m) => m.name)).toContain('Orders')
        const values = vocabulary.dimensions.flatMap((d) => d.values.map((v) => v.name))
        expect(values).toContain('Norway')
        for (const d of vocabulary.dimensions) {
          expect(new Set(d.values.map((v) => v.id)).size).toBe(d.values.length)
          expect(d.count).toBeGreaterThanOrEqual(d.values.length)
        }
        // Campaign's 2,400 values stay on the service: only the ones context names are sent.
        const campaign = vocabulary.dimensions.find((d) => d.name === 'Campaign')!
        expect(campaign.count).toBe(2400)
        expect(campaign.values.length).toBeLessThan(100)
      },
    )

    it.skipIf(lacks('signIn', 'getValuePage', 'getHeldValues'))(
      "pages a dimension's values: by words, the named ones, and the rest A to Z",
      async () => {
        const live = await signedIn()
        const found = await live.getValuePage({ dimension: 'dim:campaign', q: 'norway black 2025' })
        expect(found.total).toBe(2400)
        expect(found.count).toBe(5)
        expect(found.values.map((v) => v.name)).toContain('Norway Black Friday 2025 Email')
        expect(found.nextCursor).toBeNull()
        const rest = await live.getValuePage({ dimension: 'dim:campaign', list: 'rest' })
        expect(rest.values).toHaveLength(50)
        expect(rest.nextCursor).toBe('50')
        const names = rest.values.map((v) => v.name)
        expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')))
        expect(rest.values.every((v) => v.items === 0)).toBe(true)
        const next = await live.getValuePage({
          dimension: 'dim:campaign',
          list: 'rest',
          cursor: '50',
        })
        expect(next.values[0]!.name.localeCompare(names.at(-1)!, 'en')).toBeGreaterThan(0)
        const named = await live.getValuePage({ dimension: 'dim:market', list: 'named' })
        expect(named.values.length).toBeGreaterThan(0)
        const counts = named.values.map((v) => v.items)
        expect(counts.every((n) => n > 0)).toBe(true)
        expect(counts).toEqual([...counts].sort((a, b) => b - a))
        // Another name finds a value, and says which one did.
        const norge = await live.getValuePage({ dimension: 'dim:market', q: 'norge' })
        expect(norge.values[0]).toMatchObject({ name: 'Norway', alias: 'Norge' })
        // What a value being written may not repeat: the value of that name, or of that other name.
        const held = await live.getHeldValues({
          dimension: 'dim:market',
          values: [{ name: 'Norge', aliases: [], writtenAs: [] }],
        })
        expect(held.map((h) => h.name)).toEqual(['Norway'])
      },
    )

    it.skipIf(lacks('signIn', 'getInbox', 'inboxPage', 'getReviews'))(
      "reads the same Inbox both ways, and a review for each of the person's suggestions",
      async () => {
        const live = await signedIn()
        const [inbox, page] = [await live.getInbox(), await live.inboxPage()]
        expect(inbox.cards.map((c) => c.id)).toEqual(page.cards.map((c) => c.id))
        const reviews = await live.getReviews()
        expect(new Set(reviews.map((r) => r.id)).size).toBe(reviews.length)
        // An admin's Inbox holds every domain's suggestions, their own too; one they sent may
        // open as theirs, waiting on its owner (J62), so it is left out here.
        const others = inbox.cards.filter(
          (c) => c.type === 'suggestion' && c.suggestion?.from !== person,
        )
        for (const card of others)
          expect(
            reviews.map((r) => r.id),
            card.id,
          ).toContain(card.id)
        for (const r of reviews) {
          expect(r.title, r.id).not.toBe('')
          expect(['edit', 'new', 'retire'], r.id).toContain(r.mode)
          for (const c of r.counts) expect(c.n, r.id).toBeGreaterThan(0)
        }
      },
    )

    it.skipIf(lacks('signIn', 'getConnectReview'))(
      'shows no live line of a connect review outside one',
      async () => {
        expect(await (await signedIn()).getConnectReview()).toBeNull()
      },
    )

    /** The first undecided card of this type in the person's own Inbox. */
    async function cardOf(type: CardType): Promise<InboxCard> {
      await api().signIn({ name: person })
      const inbox = await api().inboxPage()
      const card = inbox.cards.find((c) => c.type === type && !inbox.done[c.id])
      expect(card, `a ${type} card for ${person}`).toBeDefined()
      return card!
    }

    it.skipIf(lacks('signIn', 'inboxPage', 'markOpened'))(
      'keeps a card the person opened as opened',
      async () => {
        const card = await cardOf('suggestion')
        await api().markOpened({ ids: [card.id] })
        expect((await api().inboxPage()).opened[card.id]).toBe(true)
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'putLater', 'bringBack', 'undo'))(
      'puts a card in Later until a day, deciding nothing, and Undo and Bring back take it back',
      async () => {
        const card = await cardOf('check')
        const until = new Date(Date.now() + 3 * 86_400_000).toISOString()
        const put = await api().putLater({ cards: [card.id], until })
        const page = await api().inboxPage()
        expect(page.later[card.id]).toEqual({ until, back: false })
        // The card still waits where it was: Later is the person's own time, never a decision.
        expect(page.cards.map((c) => c.id)).toContain(card.id)
        expect(page.done[card.id]).toBeUndefined()
        await api().undo({ token: put.undo.token })
        expect((await api().inboxPage()).later[card.id]).toBeUndefined()
        // Bring back now, and its Undo puts the card away again until the same day.
        await api().putLater({ cards: [card.id], until })
        const back = await api().bringBack({ cards: [card.id] })
        expect((await api().inboxPage()).later[card.id]).toBeUndefined()
        await api().undo({ token: back.undo.token })
        expect((await api().inboxPage()).later[card.id]).toEqual({ until, back: false })
        await api().bringBack({ cards: [card.id] })
        const past = new Date(Date.now() - 86_400_000).toISOString()
        await expect(api().putLater({ cards: [card.id], until: past })).rejects.toMatchObject({
          kind: 'invalid',
          message: 'Pick a day after today.',
        })
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'markReviewed'))(
      'keeps a suggestion the person read as read, so it can be published with others',
      async () => {
        const card = await cardOf('suggestion')
        await api().markReviewed({ id: card.id })
        expect((await api().inboxPage()).reviewed[card.id]).toBe(true)
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'completeCard', 'undo'))(
      'closes a report that is not a problem, and Undo opens it again',
      async () => {
        const card = await cardOf('flag')
        const { undo } = await api().completeCard({ card: card.id, outcome: 'Not a problem' })
        expect((await api().inboxPage()).done[card.id]?.label).toBe('Not a problem')
        await api().undo({ token: undo.token })
        expect((await api().inboxPage()).done[card.id]).toBeUndefined()
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'getReviews', 'publishReview', 'undo'))(
      'publishes a suggestion, and Undo puts it back to wait',
      async () => {
        await api().signIn({ name: person })
        const inbox = await api().inboxPage()
        const reviews = await api().getReviews()
        const plain = reviews.find(
          (r) =>
            !r.clash &&
            r.mode !== 'retire' &&
            inbox.cards.some((c) => c.id === r.id && !inbox.done[c.id]),
        )
        expect(plain, `a suggestion for ${person} with no clash`).toBeDefined()
        const { undo } = await api().publishReview({ id: plain!.id })
        expect((await api().inboxPage()).done[plain!.id]?.label).toBe('Published')
        await api().undo({ token: undo.token })
        expect((await api().inboxPage()).done[plain!.id]).toBeUndefined()
      },
    )

    it.skipIf(lacks('signIn', 'getReviews', 'getLibrary', 'publishReview', 'undo'))(
      'publishes each answer to a clash for its own live item: only the one it replaces is archived',
      async () => {
        const live = await signedIn()
        const r = (await live.getReviews()).find((x) => (x.clash?.items.length ?? 0) > 1)
        expect(r, 'a suggestion that overlaps more than one live item').toBeDefined()
        const items = r!.clash!.items
        const replaced = items.at(-1)!
        const status = async (id: string) =>
          (await live.getLibrary()).items.find((f) => f.id === id)?.status
        // An answer for one of them is not an answer for the others: Publish waits.
        await expect(
          live.publishReview({ id: r!.id, relations: { [replaced.factId]: 'replaces' } }),
        ).rejects.toMatchObject({ kind: 'invalid' })
        expect(await status(replaced.factId)).toBe('Live')
        const relations = Object.fromEntries(
          items.map((c) => [c.factId, c === replaced ? 'replaces' : 'unrelated'] as const),
        )
        const { undo } = await live.publishReview({ id: r!.id, relations })
        expect(await status(replaced.factId)).toBe('Archived')
        for (const c of items.filter((x) => x !== replaced))
          expect(await status(c.factId), c.title).toBe('Live')
        await live.undo({ token: undo.token })
        expect(await status(replaced.factId)).toBe('Live')
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'returnReview', 'undo'))(
      'returns a suggestion with a note, and Undo puts it back to wait',
      async () => {
        const card = await cardOf('suggestion')
        const note = {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Which markets?' }] }],
        }
        const { undo } = await api().returnReview({ id: card.id, note })
        expect((await api().inboxPage()).done[card.id]?.label).toBe('Returned')
        await api().undo({ token: undo.token })
        expect((await api().inboxPage()).done[card.id]).toBeUndefined()
      },
    )

    /* ---------- the rules of a decision ---------- */

    const note = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Which markets?' }] }],
    }
    /** A suggestion of `mode` that waits for the person, with no clash to answer: a change someone wrote. */
    async function waiting(mode: 'retire' | 'change') {
      await api().signIn({ name: person })
      const inbox = await api().inboxPage()
      const r = (await api().getReviews()).find(
        (x) =>
          (mode === 'retire' ? x.mode === 'retire' : x.mode !== 'retire' && !x.drafted) &&
          !x.clash &&
          inbox.cards.some((c) => c.id === x.id && !inbox.done[c.id]),
      )
      expect(r, `a waiting ${mode} for ${person}`).toBeDefined()
      return r!
    }
    const doneOf = async (id: string) => (await api().inboxPage()).done[id]?.label

    it.skipIf(lacks('signIn', 'inboxPage', 'getReviews', 'returnReview'))(
      'refuses to return a suggestion to archive: it is archived or closed',
      async () => {
        const r = await waiting('retire')
        await expect(api().returnReview({ id: r.id, note })).rejects.toMatchObject({
          kind: 'conflict',
        })
        expect(await doneOf(r.id)).toBeUndefined()
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'getReviews', 'publishReview', 'returnReview', 'undo'))(
      'refuses a second decision on a decided suggestion, until Undo makes it wait again',
      async () => {
        const r = await waiting('change')
        const { undo } = await api().publishReview({ id: r.id })
        await expect(api().publishReview({ id: r.id })).rejects.toMatchObject({ kind: 'conflict' })
        await expect(api().returnReview({ id: r.id, note })).rejects.toMatchObject({
          kind: 'conflict',
        })
        expect(await doneOf(r.id)).toBe('Published')
        await api().undo({ token: undo.token })
        expect(await doneOf(r.id)).toBeUndefined()
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'getReviews', 'publishReview', 'returnReview'))(
      'refuses a decision from someone who owns no domain and is not an admin',
      async () => {
        const r = await waiting('change')
        await api().signIn({ name: bystander })
        // Not theirs to decide; the http binding cannot even name it, as it is in no Inbox of theirs.
        const kindOf = (write: Promise<unknown>) =>
          write.then(
            () => 'answered',
            (error: unknown) => (error as ApiError).kind,
          )
        expect(['forbidden', 'not-found']).toContain(
          await kindOf(api().publishReview({ id: r.id })),
        )
        expect(['forbidden', 'not-found']).toContain(
          await kindOf(api().returnReview({ id: r.id, note })),
        )
        await api().signIn({ name: person })
        expect(await doneOf(r.id)).toBeUndefined()
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'getReviews', 'publishReview', 'undo'))(
      'undoes a decision for the person who made it, once',
      async () => {
        const r = await waiting('change')
        const { undo } = await api().publishReview({ id: r.id })
        await api().signIn({ name: colleague })
        await expect(api().undo({ token: undo.token })).rejects.toMatchObject({ kind: 'forbidden' })
        await api().signIn({ name: person })
        await api().undo({ token: undo.token })
        expect(await doneOf(r.id)).toBeUndefined()
        await expect(api().undo({ token: undo.token })).rejects.toMatchObject({ kind: 'conflict' })
        expect(await doneOf(r.id)).toBeUndefined()
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'getReviews', 'returnReview', 'undo'))(
      'refuses an Undo once its window has ended: the decision stays',
      async () => {
        const r = await waiting('change')
        const { undo } = await api().returnReview({ id: r.id, note })
        expect(undo.until).not.toBeNull()
        await afterUndoWindow(async () => {
          await expect(api().undo({ token: undo.token })).rejects.toMatchObject({
            kind: 'conflict',
          })
        })
        expect(await doneOf(r.id)).toBe('Returned')
        // Back in the window, it is undone as any other.
        await api().undo({ token: undo.token })
        expect(await doneOf(r.id)).toBeUndefined()
      },
    )

    /* ---------- comments ---------- */

    const comments = [
      'signIn',
      'getLibrary',
      'getComments',
      'postComment',
    ] as const satisfies readonly FootnoteApiMethod[]
    /** A paragraph of words, and a mention of someone when given. */
    const said = (words: string, mention?: string) => ({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: words },
            ...(mention
              ? [{ type: 'mention', attrs: { id: `person:${mention}`, label: mention } }]
              : []),
          ],
        },
      ],
    })
    /** A live item's thread, signed in as `who`, and words of this run so a case finds its own. */
    async function threadAs(who: string) {
      await api().signIn({ name: who })
      const item = (await api().getLibrary()).items.find((f) => f.status === 'Live')!
      return { subject: `context:${item.id}` as Subject, mark: Math.random().toString(36).slice(2) }
    }
    const find = async (subject: Subject, id: string) =>
      ((await api().getComments()).threads[subject] ?? [])
        .flatMap((c) => [c, ...(c.replies ?? [])])
        .find((c) => c.id === id)

    it.skipIf(lacks(...comments))(
      'posts a comment and a reply on a context item, by their author, and reads them back',
      async () => {
        const { subject, mark } = await threadAs(person)
        const { id } = await api().postComment({ subject, content: said(`Still true? ${mark}`) })
        await api().signIn({ name: colleague })
        const reply = await api().postComment({
          subject,
          content: said(`Yes ${mark}`),
          parentId: id,
        })
        const thread = (await api().getComments()).threads[subject] ?? []
        const top = thread.find((c) => c.id === id)
        expect(top).toMatchObject({ author: person })
        expect(plainOf(top!.content)).toBe(`Still true? ${mark}`)
        expect(top!.when).not.toBe('')
        expect(top!.replies?.map((r) => [r.id, r.author, plainOf(r.content)])).toEqual([
          [reply.id, colleague, `Yes ${mark}`],
        ])
      },
    )

    it.skipIf(lacks(...comments, 'editComment', 'removeComment'))(
      'lets only the author edit and delete, and keeps a deleted comment that is answered',
      async () => {
        const { subject, mark } = await threadAs(person)
        const { id } = await api().postComment({ subject, content: said(`First ${mark}`) })
        await api().signIn({ name: colleague })
        await expect(
          api().editComment({ subject, id, content: said(`Mine ${mark}`) }),
        ).rejects.toMatchObject({ kind: 'forbidden' })
        await expect(api().removeComment({ subject, id })).rejects.toMatchObject({
          kind: 'forbidden',
        })
        await api().postComment({ subject, content: said(`Agreed ${mark}`), parentId: id })
        await api().signIn({ name: person })
        await api().editComment({ subject, id, content: said(`Second ${mark}`) })
        const edited = await find(subject, id)
        expect(edited).toMatchObject({ edited: true })
        expect(plainOf(edited!.content)).toBe(`Second ${mark}`)
        await api().removeComment({ subject, id })
        expect(await find(subject, id)).toMatchObject({ deleted: true })
        const alone = await api().postComment({ subject, content: said(`Never mind ${mark}`) })
        await api().removeComment({ subject, id: alone.id })
        expect(await find(subject, alone.id)).toBeUndefined()
      },
    )

    it.skipIf(lacks(...comments, 'reactToComment', 'reactToSubject'))(
      'gives and takes back one of the five reactions, and no other',
      async () => {
        const { subject, mark } = await threadAs(person)
        const mine = (list: { emoji: string; by: string[] }[] | undefined) =>
          (list ?? []).filter((r) => r.by.includes(person)).map((r) => r.emoji)
        const before = mine((await api().getComments()).reactions[subject])
        const emoji = before.includes('🙏') ? '🤔' : '🙏'
        await api().reactToSubject({ subject, emoji })
        expect(mine((await api().getComments()).reactions[subject])).toContain(emoji)
        await api().reactToSubject({ subject, emoji })
        expect(mine((await api().getComments()).reactions[subject])).not.toContain(emoji)
        const { id } = await api().postComment({ subject, content: said(`Shipped ${mark}`) })
        await api().reactToComment({ subject, id, emoji: '✅' })
        expect(mine((await find(subject, id))!.reactions)).toEqual(['✅'])
        await expect(api().reactToSubject({ subject, emoji: '🎉' as '👍' })).rejects.toMatchObject({
          kind: 'invalid',
        })
      },
    )

    it.skipIf(lacks(...comments, 'markMentionSeen'))(
      'brings a mention to the person mentioned until they read it',
      async () => {
        const { subject, mark } = await threadAs(person)
        const { id } = await api().postComment({
          subject,
          content: said(`Can you check? ${mark} `, colleague),
        })
        await api().signIn({ name: colleague })
        const notes = mentionNotesOf(await api().getComments()).get(colleague) ?? []
        expect(notes.find((n) => n.id === id)).toMatchObject({ subject, from: person })
        await api().markMentionSeen({ subject })
        const after = mentionNotesOf(await api().getComments()).get(colleague) ?? []
        expect(after.some((n) => n.subject === subject)).toBe(false)
      },
    )

    it.skipIf(lacks(...comments, 'markThreadSeen'))('opens a thread', async () => {
      const { subject } = await threadAs(person)
      await api().markThreadSeen({ subject })
      expect((await api().getComments()).newReplies[subject]).toBeUndefined()
    })

    it.skipIf(lacks('signIn', 'inboxPage', 'decideCard', 'undo'))(
      'checks a card that is due as still true, and Undo makes it due again',
      async () => {
        const card = await cardOf('check')
        const { undo } = await api().decideCard({ card: card.id, outcome: 'Checked' })
        expect((await api().inboxPage()).done[card.id]?.label).toBe('Checked')
        await api().undo({ token: undo.token })
        expect((await api().inboxPage()).done[card.id]).toBeUndefined()
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'getReviews', 'markReviewed', 'publishReviews', 'undo'))(
      'publishes the plain changes the person read together, and Undo puts all back',
      async () => {
        await api().signIn({ name: person })
        const inbox = await api().inboxPage()
        const plain = (await api().getReviews())
          .filter(
            (r) => readiness(r).bulk && inbox.cards.some((c) => c.id === r.id && !inbox.done[c.id]),
          )
          .slice(0, 2)
        expect(plain, `two plain changes for ${person}`).toHaveLength(2)
        for (const r of plain) await api().markReviewed({ id: r.id })
        const { undo } = await api().publishReviews({ ids: plain.map((r) => r.id) })
        const after = await api().inboxPage()
        for (const r of plain) expect(after.done[r.id]?.label, r.id).toBe('Published')
        await api().undo({ token: undo.token })
        const back = await api().inboxPage()
        for (const r of plain) expect(back.done[r.id], r.id).toBeUndefined()
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'getReviews', 'archiveReview', 'undo'))(
      'archives what a suggestion to archive names, and Undo brings it back',
      async () => {
        await api().signIn({ name: person })
        const inbox = await api().inboxPage()
        const retire = (await api().getReviews()).find(
          (r) => r.mode === 'retire' && inbox.cards.some((c) => c.id === r.id && !inbox.done[c.id]),
        )
        expect(retire, `a suggestion to archive for ${person}`).toBeDefined()
        const { undo } = await api().archiveReview({ id: retire!.id })
        expect((await api().inboxPage()).done[retire!.id]?.label).toBe('Archived')
        await api().undo({ token: undo.token })
        expect((await api().inboxPage()).done[retire!.id]).toBeUndefined()
      },
    )

    /* ---------- threads on a line or a field of a suggestion ---------- */

    /** A thread by its first comment. */
    const threadOf = async (subject: Subject, id: string) =>
      ((await api().getComments()).threads[subject] ?? []).find((c) => c.id === id)

    /** A change waiting for the person, and its thread, with words of this run. */
    async function changeFor() {
      await api().signIn({ name: person })
      const inbox = await api().inboxPage()
      const r = (await api().getReviews()).find(
        (x) => x.mode === 'edit' && inbox.cards.some((c) => c.id === x.id && !inbox.done[c.id]),
      )
      expect(r, `a change waiting for ${person}`).toBeDefined()
      return {
        r: r!,
        subject: `review:${r!.id}` as Subject,
        mark: Math.random().toString(36).slice(2),
      }
    }

    it.skipIf(lacks(...comments, 'inboxPage', 'getReviews', 'resolveComment'))(
      'hangs a thread on a line or a field of a suggestion, and resolves and reopens it, saying who',
      async () => {
        const { r, subject, mark } = await changeFor()
        expect(r.versions.after).not.toBeNull()
        const onLine = { ...r.versions, side: 'after' as const, line: 1 }
        const { id } = await api().postComment({
          subject,
          content: said(`On this line ${mark}`),
          anchor: onLine,
        })
        const field = await api().postComment({
          subject,
          content: said(`On the title ${mark}`),
          anchor: { ...r.versions, field: 'title' },
        })
        await api().postComment({ subject, content: said(`Agreed ${mark}`), parentId: id })
        const thread = await threadOf(subject, id)
        expect(thread).toMatchObject({ author: person, anchor: onLine })
        expect(thread!.resolved).toBeUndefined()
        expect((await threadOf(subject, field.id))?.anchor).toEqual({
          ...r.versions,
          field: 'title',
        })
        await api().resolveComment({ subject, id, resolved: true })
        expect((await threadOf(subject, id))?.resolved?.by).toBe(person)
        // Asking for the state it is in changes nothing.
        await api().resolveComment({ subject, id, resolved: true })
        await api().resolveComment({ subject, id, resolved: false })
        const reopened = await threadOf(subject, id)
        expect(reopened?.resolved).toBeUndefined()
        expect(reopened?.reopened?.by).toBe(person)
        expect(reopened?.replies?.map((x) => 'anchor' in x)).toEqual([false])
      },
    )

    it.skipIf(lacks(...comments, 'inboxPage', 'getReviews', 'resolveComment'))(
      'takes an anchor only on a new thread of a suggestion, and resolves only such a thread',
      async () => {
        const { r, subject, mark } = await changeFor()
        const anchor = { ...r.versions, field: 'kind' as const }
        const plain = await api().postComment({ subject, content: said(`Whole thing ${mark}`) })
        await expect(
          api().postComment({
            subject,
            content: said(`Reply ${mark}`),
            parentId: plain.id,
            anchor,
          }),
        ).rejects.toMatchObject({ kind: 'invalid' })
        const { subject: item } = await threadAs(person)
        await expect(
          api().postComment({ subject: item, content: said(`On an item ${mark}`), anchor }),
        ).rejects.toMatchObject({ kind: 'invalid' })
        await expect(
          api().resolveComment({ subject, id: plain.id, resolved: true }),
        ).rejects.toMatchObject({ kind: 'conflict' })
      },
    )

    /* ---------- a suggestion to archive taken back in the comments ---------- */

    /** The person's suggestion to archive that its sender took back, still waiting. */
    async function withdrawnRetirement() {
      await api().signIn({ name: person })
      const inbox = await api().inboxPage()
      return (await api().getReviews()).find(
        (r) =>
          r.mode === 'retire' &&
          r.retire?.withdrawn &&
          inbox.cards.some((c) => c.id === r.id && !inbox.done[c.id]),
      )
    }

    it.skipIf(lacks('signIn', 'inboxPage', 'getReviews', 'getLibrary', 'closeReview', 'undo'))(
      'closes a suggestion to archive its sender took back: nothing changes, and Undo brings it back',
      async () => {
        const r = await withdrawnRetirement()
        expect(r, `a withdrawn suggestion to archive for ${person}`).toBeDefined()
        expect(r!.retire!.withdrawn).toMatchObject({ by: r!.from })
        expect(r!.retire!.withdrawn!.quote).not.toBe('')
        expect(readiness(r!)).toMatchObject({ ok: false, title: `Withdrawn by ${r!.from}` })
        const live = async () =>
          (await api().getLibrary()).items.find((f) => f.id === r!.retire!.factId)?.status
        const before = await live()
        expect(before).not.toBe('Archived')
        const { undo } = await api().closeReview({ id: r!.id })
        expect((await api().inboxPage()).done[r!.id]?.label).toBe('Closed')
        expect(await live()).toBe(before)
        await api().undo({ token: undo.token })
        expect((await api().inboxPage()).done[r!.id]).toBeUndefined()
        expect((await withdrawnRetirement())?.id).toBe(r!.id)
      },
    )

    it.skipIf(lacks('signIn', 'inboxPage', 'getReviews', 'closeReview'))(
      'closes nothing without its reason',
      async () => {
        await api().signIn({ name: person })
        const inbox = await api().inboxPage()
        const plain = (await api().getReviews()).find(
          (r) =>
            r.mode !== 'retire' &&
            !r.drafted &&
            inbox.cards.some((c) => c.id === r.id && !inbox.done[c.id]),
        )
        expect(plain, `a suggestion for ${person}`).toBeDefined()
        await expect(api().closeReview({ id: plain!.id })).rejects.toMatchObject({
          kind: 'invalid',
        })
        expect((await api().inboxPage()).done[plain!.id]).toBeUndefined()
      },
    )

    it.skipIf(lacks(...comments, 'getReviews', 'removeComment', 'withdrawWithComment'))(
      "takes a suggestion back with a comment only for its sender: not with the owner's words",
      async () => {
        await api().signIn({ name: person })
        const r = (await api().getReviews()).find((x) => x.mode === 'retire' && x.from !== person)
        expect(r, `someone else's suggestion to archive for ${person}`).toBeDefined()
        const subject = `review:${r!.id}` as Subject
        expect((await api().getComments()).withdrawable[subject]).toBeFalsy()
        const { id } = await api().postComment({ subject, content: said('Is January complete?') })
        await expect(
          api().withdrawWithComment({ subject, id, withdrew: true }),
        ).rejects.toMatchObject({ kind: 'conflict' })
        expect((await find(subject, id))?.withdrew).toBeFalsy()
        await api().removeComment({ subject, id })
      },
    )

    it.skipIf(!sender || lacks(...comments, 'getReviews', 'removeComment', 'withdrawWithComment'))(
      'lets its sender take their suggestion to archive back with a comment, and the mark back again',
      async () => {
        await api().signIn({ name: sender! })
        const all = await api().getComments()
        const subject = (Object.keys(all.withdrawable) as Subject[]).find(
          (s) => all.withdrawable[s],
        )
        expect(subject, `a suggestion to archive ${sender} sent`).toBeDefined()
        const marked = () =>
          (all.threads[subject!] ?? [])
            .flatMap((c) => [c, ...(c.replies ?? [])])
            .find((c) => c.withdrew)?.id
        const before = marked()
        const words = 'On second thought, two days are still short.'
        const { id } = await api().postComment({ subject: subject!, content: said(words) })
        await api().withdrawWithComment({ subject: subject!, id, withdrew: true })
        const thread = (await api().getComments()).threads[subject!] ?? []
        expect(
          thread
            .flatMap((c) => [c, ...(c.replies ?? [])])
            .filter((c) => c.withdrew)
            .map((c) => c.id),
        ).toEqual([id])
        // Its owner reads the sender's words in the review.
        await api().signIn({ name: person })
        const review = (await api().getReviews()).find((x) => `review:${x.id}` === subject)
        expect(review?.retire?.withdrawn).toMatchObject({ by: sender, quote: words })
        // The mark goes back, and so does the comment.
        await api().signIn({ name: sender! })
        await api().withdrawWithComment({ subject: subject!, id, withdrew: false })
        expect((await find(subject!, id))?.withdrew).toBeFalsy()
        if (before)
          await api().withdrawWithComment({ subject: subject!, id: before, withdrew: true })
        await api().removeComment({ subject: subject!, id })
      },
    )

    /* ---------- People: what someone checked lately ---------- */

    it.skipIf(lacks('signIn', 'getLibrary', 'getActivity'))(
      'says what someone checked lately: up to three items they checked, newest first, as the library has them',
      async () => {
        const live = await signedIn()
        const { items } = await live.getLibrary()
        const checkers = [...new Set(items.map((f) => f.checkedBy).filter(Boolean))]
        expect(checkers.length).toBeGreaterThan(0)
        for (const name of checkers) {
          const theirs = items.filter((f) => f.checkedBy === name)
          const recent = await live.getActivity({ name })
          expect(recent, name).toHaveLength(Math.min(3, theirs.length))
          for (const line of recent)
            expect(
              theirs.some((f) => line.what === `Checked ${f.title}` && line.when === f.checkedOn),
              `${name}: ${line.what}, ${line.when}`,
            ).toBe(true)
          const days = recent.map((line) => labelDay(line.when) ?? '')
          expect(days, name).toEqual([...days].sort().reverse())
        }
        expect(await live.getActivity({ name: 'Nobody Here' })).toEqual([])
      },
    )

    /* ---------- Ask ---------- */

    const states = ['grounded', 'partial', 'missing', 'conflict', 'stale', 'failed']

    it.skipIf(lacks('signIn', 'readQuestion'))(
      'reads a question as a metric and its values, with no model',
      async () => {
        const read = await (
          await signedIn()
        ).readQuestion({ question: 'How did orders in Norway and Spain do in September?' })
        expect(read.metric).toBe('Orders')
        expect(read.values).toEqual(expect.arrayContaining(['Norway', 'Spain']))
      },
    )

    it.skipIf(lacks('signIn', 'ask', 'getLibrary'))(
      'answers a question with its state, and numbered sources from the library',
      async () => {
        const a = await signedIn()
        const answer = await a.ask({ question: 'Why did orders in Norway drop in August?' })
        const library = new Set((await a.getLibrary()).items.map((f) => f.id))
        expect(states).toContain(answer.state)
        expect(answer).toMatchObject({ metric: 'Orders', values: ['Norway'] })
        expect(answer.sources.length).toBeGreaterThan(0)
        for (const id of answer.sources) expect(library.has(id), id).toBe(true)
        // Every [n] in the words points at a source.
        for (const [, n] of answer.text.matchAll(/\[(\d+)\]/g))
          expect(Number(n)).toBeLessThanOrEqual(answer.sources.length)
      },
    )

    it.skipIf(lacks('signIn', 'askedThisWeek'))(
      'lists what agents asked this week, most first and 5 times or more, each with a state',
      async () => {
        const a = await signedIn()
        const week = await a.askedThisWeek()
        expect(week.rows.length).toBeGreaterThan(0)
        expect(week.asked).toBeGreaterThanOrEqual(5)
        const times = week.rows.map((r) => r.times)
        expect(times).toEqual([...times].sort((x, y) => y - x))
        for (const r of week.rows) {
          expect(r.times, r.title).toBeGreaterThanOrEqual(5)
          expect(states, r.title).toContain(r.state)
        }
      },
    )

    it.skipIf(lacks('signIn', 'getAskExamples', 'ask'))(
      'offers questions to ask, and asking one by its id answers its words',
      async () => {
        const a = await signedIn()
        const examples = await a.getAskExamples()
        expect(examples.length).toBeGreaterThan(0)
        for (const e of examples.slice(0, 3)) {
          const byId = await a.ask({ example: e.id })
          const byWords = await a.ask({ question: e.question })
          expect(byId.question, e.id).toBe(e.question)
          expect(byId.state, e.id).toBe(byWords.state)
          expect(byId.sources, e.id).toEqual(byWords.sources)
        }
      },
    )

    it.skipIf(lacks('signIn', 'listChats', 'saveChat', 'renameChat', 'deleteChat', 'undo'))(
      "keeps the person's chats: a new one first in Today, renamed, deleted, and Undo puts it back",
      async () => {
        const a = await signedIn()
        const id = `chat-${Date.now()}`
        await a.saveChat({ id, question: 'How did orders in Spain change in October 2026?' })
        const [first] = await a.listChats()
        expect(first).toMatchObject({
          id,
          question: 'How did orders in Spain change in October 2026?',
          day: 'Today',
        })
        await a.renameChat({ id, title: 'Spain in October' })
        expect((await a.listChats()).find((t) => t.id === id)?.title).toBe('Spain in October')
        const { undo } = await a.deleteChat({ id })
        expect((await a.listChats()).some((t) => t.id === id)).toBe(false)
        await a.undo({ token: undo.token })
        expect((await a.listChats()).find((t) => t.id === id)?.title).toBe('Spain in October')
      },
    )

    it.skipIf(lacks('signIn', 'ask', 'reportAnswer', 'getMyReports'))(
      "sends a named report on an answer, and lists it as the person's own, sent just now",
      async () => {
        const a = await signedIn()
        const answer = await a.ask({ question: 'Do Norway orders include gift-card money?' })
        expect(answer.sources.length).toBeGreaterThan(0)
        const { id } = await a.reportAnswer({
          question: answer.question,
          part: answer.sources[0]!,
          sources: answer.sources,
          what: 'Gift cards are paid out separately since October.',
        })
        const [latest] = await a.getMyReports()
        expect(latest).toMatchObject({ id, question: answer.question, on: 'just now' })
        expect(latest!.outcome).toBeUndefined()
        // The answer itself is filed on its first source.
        const itself = await a.reportAnswer({
          question: answer.question,
          part: 'answer',
          sources: answer.sources,
          what: 'Both cannot be true.',
          correction: 'Norway orders leave gift cards out.',
          link: 'https://wiki.example/norway-orders',
        })
        expect((await a.getMyReports())[0]?.id).toBe(itself.id)
        // Only the right words for a source are a suggestion; the answer's wording keeps its words.
        expect(id).toBeTypeOf('string')
        expect(itself.suggestion).toBeUndefined()
      },
    )

    it.skipIf(lacks('signIn', 'ask', 'reportAnswer', 'getInbox'))(
      'sends the right words for a source as a suggestion on it, which waits for an owner',
      async () => {
        const a = await signedIn()
        const answer = await a.ask({ question: 'Do Norway orders include gift-card money?' })
        const item = answer.sources[0]!
        const sent = await a.reportAnswer({
          question: answer.question,
          part: item,
          sources: answer.sources,
          what: 'Gift cards are paid out separately since October.',
          correction: 'Norway orders leave gift cards out since 1 October 2026.',
        })
        expect(sent.suggestion).toBeTypeOf('string')
        const inbox = await a.getInbox()
        expect([...inbox.waiting.map((w) => w.card), ...inbox.sent.map((x) => x.id)]).toContain(
          sent.suggestion,
        )
        // Words longer than a summary are refused, and nothing is sent.
        await expect(
          a.reportAnswer({
            question: answer.question,
            part: item,
            sources: answer.sources,
            what: 'Too long.',
            correction: 'word '.repeat(80),
          }),
        ).rejects.toMatchObject({ kind: 'invalid' })
      },
    )

    it.skipIf(lacks('signIn', 'ask', 'shareChat', 'getChatShares', 'getSharedChat', 'stopSharing'))(
      'shares a chat as one link that a colleague opens, and only its sender stops it',
      async () => {
        const a = await signedIn()
        const answer = await a.ask({ question: 'Do Norway orders include gift-card money?' })
        const turns = shareTurnsOf([answer])
        expect(turns).toHaveLength(1)
        const chat = `chat-${Date.now()}`
        const link = await a.shareChat({ chat, title: answer.question, turns })
        expect(link).toMatchObject({ chat, title: answer.question, turns: 1, left: 0 })
        const mine = await a.getChatShares()
        expect(mine.on).toBe(true)
        expect(mine.links[0]).toEqual(link)

        await a.signIn({ name: colleague })
        const shared = await a.getSharedChat({ id: link.id })
        expect(shared).toMatchObject({ id: link.id, mine: false, by: { name: person } })
        expect(shared.turns).toEqual([{ kind: 'turn', ...turns[0] }])
        expect((await a.getChatShares()).links.some((l) => l.id === link.id)).toBe(false)
        // Not theirs to stop: the link stays.
        await a.stopSharing({ ids: [link.id] })
        await a.signIn({ name: person })
        expect((await a.getChatShares()).links.some((l) => l.id === link.id)).toBe(true)
        await a.stopSharing({ ids: [link.id] })
        expect((await a.getChatShares()).links.some((l) => l.id === link.id)).toBe(false)
        await expect(a.getSharedChat({ id: link.id })).rejects.toMatchObject({ kind: 'not-found' })
      },
    )

    it.skipIf(lacks('signIn', 'rateAnswer', 'takeBackRating'))(
      'marks an answer good, and takes that one rating back once',
      async () => {
        const a = await signedIn()
        const { id } = await a.rateAnswer({ verdict: 'helpful', metrics: ['metric:orders'] })
        expect(id).toMatch(/^[0-9a-f-]{36}$/)
        const other = await a.rateAnswer({ verdict: 'wrong', metrics: [] })
        expect(other.id).not.toBe(id)
        expect(await a.takeBackRating({ id })).toEqual({ taken: true })
        expect(await a.takeBackRating({ id })).toEqual({ taken: false })
        expect(await a.takeBackRating({ id: other.id })).toEqual({ taken: true })
      },
    )

    /** FR-614 on a page: no count from one to four, and no shown total that gives one away. */
    const expectDisclosed = (page: ObsData) => {
      const fine = (n: number | null) => n === null || n === 0 || n >= 5
      const left = (total: number, parts: (number | null)[]) =>
        total - parts.reduce<number>((a, b) => a + (b ?? 0), 0)
      const counts = [
        page.numbers.asked,
        page.couldNotRead,
        page.partlyRead.total,
        ...page.agents.map((a) => a.count),
        ...page.bars.flatMap((b) => Object.values(b.counts)),
        ...page.topics.flatMap((t) => [t.total, ...Object.values(t.counts)]),
        ...page.subjects.flatMap((g) => [g.total, ...Object.values(g.counts)]),
        ...page.domains.map((d) => d.total),
      ]
      for (const n of counts) expect(fine(n), `a count of ${n}`).toBe(true)
      // Overview's numbers: what they leave over of everything asked is safe too.
      if (page.numbers.asked !== null)
        expect(fine(left(page.numbers.asked, Object.values(page.numbers.counts))), 'asked').toBe(
          true,
        )
      const byId = new Map(page.topics.map((t) => [t.id, t]))
      for (const t of page.topics)
        if (t.total !== null) expect(fine(left(t.total, Object.values(t.counts))), t.id).toBe(true)
      for (const g of page.subjects) {
        for (const id of g.topics) expect(byId.has(id), `${g.key} names ${id}`).toBe(true)
        if (g.total !== null)
          expect(
            fine(
              left(
                g.total,
                g.topics.map((id) => byId.get(id)!.total),
              ),
            ),
            g.key,
          ).toBe(true)
      }
    }

    it.skipIf(lacks('signIn', 'observabilityPage'))(
      'counts what agents asked as topics and counts, never one under 5 nor one worked out from the rest',
      async () => {
        await api().signIn({ name: person })
        for (const range of [7, 30, 90] as const) {
          const page = await api().observabilityPage({ section: 'overview', range })
          expect(page.state, `${range} days`).toBe('normal')
          expect(page.numbers.asked, `${range} days`).toBeGreaterThanOrEqual(5)
          // What was checked, never what was answered with a warning: the strict share.
          if (range === 7) expect(page.numbers.counts.grounded).toBe(94)
          expect(page.bars).toHaveLength(range === 90 ? 13 : range)
          expect(new Set(page.topics.map((t) => t.id)).size).toBe(page.topics.length)
          expectDisclosed(page)
        }
        const questions = await api().observabilityPage({ section: 'questions', range: 7 })
        expect(questions.topics.length).toBeGreaterThan(0)
        for (const t of questions.topics) {
          expect(t.month, t.id).toMatch(/^\d{4}-\d{2}$/)
          expect(t.where, t.id).not.toBe('')
        }
        expectDisclosed(questions)
      },
    )

    it.skipIf(lacks('signIn', 'observabilityPage', 'getWorkspace'))(
      'narrows the numbers to a domain, and keeps every topic the person sees for Questions',
      async () => {
        await api().signIn({ name: person })
        const all = await api().observabilityPage({ section: 'overview', range: 7 })
        const owned = (await api().getWorkspace()).domains.find((d) => d.owners.includes(person))!
        const one = await api().observabilityPage({
          section: 'overview',
          range: 7,
          domain: owned.id,
        })
        expect(one.numbers.asked).not.toBeNull()
        expect(one.numbers.asked!).toBeLessThan(all.numbers.asked!)
        expect(one.topics.map((t) => t.id).sort()).toEqual(all.topics.map((t) => t.id).sort())
        expectDisclosed(one)
      },
    )

    it.skipIf(lacks('signIn', 'observabilityPage', 'getWorkspace'))(
      "lists what was reported about answers, an agent's by its kind and never by a person's name",
      async () => {
        await api().signIn({ name: person })
        const page = await api().observabilityPage({ section: 'feedback', range: 7 })
        const names = (await api().getWorkspace()).people.map((p) => p.name)
        expect(page.feedback?.reports.length).toBeGreaterThan(0)
        for (const r of page.feedback!.reports.filter((x) => x.agent))
          expect(names, r.id).not.toContain(r.from)
        for (const n of [page.feedback!.week.good, page.feedback!.week.wrong])
          expect(n === null || n === 0 || n >= 5).toBe(true)
      },
    )

    it.skipIf(lacks('signIn', 'observabilityPage'))(
      'counts tool calls by tool and by kind of agent, and the spend against its cap',
      async () => {
        await api().signIn({ name: person })
        const page = await api().observabilityPage({ section: 'usage', range: 7 })
        const usage = page.usage!
        expect(usage.tools.length).toBeGreaterThan(0)
        for (const t of usage.tools)
          expect(t.answered + t.detail + t.nothing + t.failed, t.name).toBeLessThanOrEqual(t.calls)
        for (const a of usage.agents) expect(a.calls === null || a.calls >= 5, a.name).toBe(true)
        expect(usage.spend.total).toBeLessThanOrEqual(usage.spend.cap)
      },
    )

    it.skipIf(lacks('signIn', 'observabilityPage'))(
      "says the range's own 95 of 100: no slower than its slowest day, no faster than its fastest",
      async () => {
        await api().signIn({ name: person })
        for (const range of [7, 30, 90] as const) {
          const { reply, speed } = (await api().observabilityPage({ section: 'usage', range }))
            .usage!
          const days = speed.p95.filter((v) => v !== null)
          expect(days.length).toBeGreaterThan(0)
          expect(reply.p95).not.toBeNull()
          expect(reply.p95!).toBeLessThanOrEqual(Math.max(...days))
          expect(reply.p95!).toBeGreaterThanOrEqual(Math.min(...days))
          expect(reply.median!).toBeLessThanOrEqual(reply.p95!)
        }
      },
    )

    it.skipIf(lacks('signIn', 'getSavedViews', 'saveView', 'removeView'))(
      'saves a view of Overview with its chips for everyone, and removes it',
      async () => {
        await api().signIn({ name: person })
        const name = `Found nothing ${Date.now()}`
        // Its chips, in their order: is, and a metric left out.
        const filters = [
          { key: 'answer' as const, values: ['missing'] },
          { key: 'metric' as const, not: true, values: ['Orders, net'] },
        ]
        const { id } = await api().saveView({ name, filters })
        const saved = (await api().getSavedViews()).find((v) => v.id === id)
        expect(saved).toMatchObject({ name, filters, by: person })
        await api().removeView({ id })
        expect((await api().getSavedViews()).some((v) => v.id === id)).toBe(false)
      },
    )

    const saving = ['signIn', 'getWorkspace', 'getSavedQuestions', 'saveQuestion', 'undo'] as const

    it.skipIf(lacks(...saving, 'removeSavedQuestion'))(
      'saves a question for a domain the person owns, counted once in the one list, and Undo or Remove takes it out',
      async () => {
        const live = await signedIn()
        const { people } = await live.getWorkspace()
        const domain = people.find((p) => p.name === person)!.owns[0]!
        const before = await live.getSavedQuestions()
        const question = 'Why did orders in Norway drop in August?'
        const { id, undo } = await live.saveQuestion({
          question: { question, domain, savedBy: person, expect: '', factId: '' },
          origin: 'typed',
        })
        const all = await live.getSavedQuestions()
        expect(all).toHaveLength(before.length + 1)
        expect(new Set(all.map((q) => q.id)).size).toBe(all.length)
        expect(all.find((q) => q.id === id)).toMatchObject({
          question,
          domain,
          savedBy: person,
          result: 'same',
        })
        for (const q of all) {
          expect(['same', 'changed', 'look'], q.id).toContain(q.result)
          expect(q.why, q.id).not.toBe('')
          expect(q.when, q.id).not.toBe('')
          // A result that moved shows what it said when saved and what it says now.
          expect(!!q.diff, q.id).toBe(q.result !== 'same')
        }
        await live.undo({ token: undo.token })
        expect((await live.getSavedQuestions()).some((q) => q.id === id)).toBe(false)

        const again = await live.saveQuestion({
          question: { question, domain, savedBy: person, expect: '', factId: '' },
          origin: 'typed',
        })
        await live.removeSavedQuestion({ id: again.id })
        expect((await live.getSavedQuestions()).map((q) => q.id)).toEqual(before.map((q) => q.id))
      },
    )

    it.skipIf(lacks('signIn', 'getSavedQuestions', 'keepNewAnswer', 'undo'))(
      'keeps the new answer of a question whose answer moved, and Undo puts its result back',
      async () => {
        const live = await signedIn()
        const moved = (await live.getSavedQuestions()).find((q) => q.result !== 'same')!
        expect(moved).toBeDefined()
        const { undo } = await live.keepNewAnswer({ id: moved.id })
        const kept = (await live.getSavedQuestions()).find((q) => q.id === moved.id)!
        expect(kept).toMatchObject({ result: 'same' })
        expect(kept.diff).toBeUndefined()
        await live.undo({ token: undo.token })
        const back = (await live.getSavedQuestions()).find((q) => q.id === moved.id)!
        expect(back).toMatchObject({ result: moved.result, diff: moved.diff })
      },
    )

    it.skipIf(
      lacks('signIn', 'getWorkspace', 'getSavedQuestions', 'checkSavedQuestions', 'getSavedCheck'),
    )(
      'Check now checks every saved question of a domain, and says where the check stands',
      async () => {
        const live = await signedIn()
        const { people } = await live.getWorkspace()
        const domain = people.find((p) => p.name === person)!.owns[0]!
        const all = await live.getSavedQuestions()
        const { checked } = await live.checkSavedQuestions({ domain })
        expect(checked).toBe(all.filter((q) => q.domain === domain).length)
        // Checked, not changed: the same questions, each with a result.
        expect((await live.getSavedQuestions()).map((q) => q.id)).toEqual(all.map((q) => q.id))
        const status = await live.getSavedCheck()
        expect(status).toMatchObject({ run: 'idle', checked: 0 })
        expect(status.checkedAt).not.toBeNull()
        expect(status.trend.labels).toHaveLength(8)
        expect(status.trend.same).toHaveLength(8)
        expect(status.trend.total).toHaveLength(8)
        for (const [n, same] of status.trend.same.entries())
          expect(same).toBeLessThanOrEqual(status.trend.total[n]!)
      },
    )

    it.skipIf(lacks('signIn', 'getAlerts'))(
      'lists the nine alert rules as sentences, each threshold one its sentence offers, and what they raised lately',
      async () => {
        const { rules, raised: first, settings } = await (await signedIn()).getAlerts()
        const raised = first.raised
        expect(rules.map((r) => r.id)).toEqual([
          'gap',
          'saved',
          'disagree',
          'share',
          'fail',
          'spend',
          'sync',
          'views',
          'due',
        ])
        for (const r of rules) {
          expect(r.name, r.id).not.toBe('')
          expect(r.then, r.id).not.toBe('')
          expect(['owners', 'admins', 'both'], r.id).toContain(r.audience)
          // A threshold sits inside its sentence, at one of the choices it offers.
          expect(r.when.includes('{n}'), r.id).toBe(!!r.threshold)
          if (r.threshold) expect(r.threshold.choices, r.id).toContain(r.threshold.value)
          expect(r.last, r.id).not.toBe('')
        }
        for (const off of settings.off) expect(rules.map((r) => r.id)).toContain(off)
        expect(raised.length).toBeGreaterThan(0)
        expect(new Set(raised.map((r) => r.id)).size).toBe(raised.length)
        for (const r of raised) {
          expect(
            rules.map((x) => x.id),
            r.id,
          ).toContain(r.rule)
          expect(r.title, r.id).not.toBe('')
          expect(r.line, r.id).toMatch(/went to .+\.$/)
          expect(r.when, r.id).not.toBe('')
          expect(r.href, r.id).toMatch(/^\//)
        }
        // The saved-question alert raised a card in the Inbox.
        expect(raised.some((r) => r.rule === 'saved' && r.href.startsWith('/inbox?card='))).toBe(
          true,
        )
      },
    )

    it.skipIf(lacks('signIn', 'getAlerts', 'getRaised'))(
      'says how many raised in all and by rule, lists one rule by itself, and pages to the oldest',
      async () => {
        const live = await signedIn()
        const { raised: first } = await live.getAlerts()
        expect(first.byRule.reduce((n, c) => n + c.count, 0)).toBe(first.total)
        expect(first.raised.length).toBeLessThanOrEqual(Math.min(20, first.total))
        // One rule: each of its raises, and only its.
        const rare = first.byRule.at(-1)!
        const only = await live.getRaised({ rule: rare.rule })
        expect(only.raised.map((r) => r.rule)).toEqual(
          Array.from({ length: Math.min(20, rare.count) }, () => rare.rule),
        )
        expect(only.total).toBe(first.total)
        // Every page after the first, until none is older: each raise once, newest first.
        const seen = [...first.raised]
        for (let next = first.next; next;) {
          const page = await live.getRaised({ after: next })
          seen.push(...page.raised)
          next = page.next
        }
        expect(seen).toHaveLength(first.total)
        expect(new Set(seen.map((r) => r.id)).size).toBe(first.total)
      },
    )

    it.skipIf(lacks('signIn', 'getAlerts', 'setAlertRule', 'setAlertThreshold'))(
      'turns a rule off for everyone and on again, and changes a threshold inside its sentence',
      async () => {
        const live = await signedIn()
        await live.setAlertRule({ id: 'spend', on: false })
        expect((await live.getAlerts()).settings.off).toContain('spend')
        await live.setAlertRule({ id: 'spend', on: true })
        expect((await live.getAlerts()).settings.off).not.toContain('spend')
        const threshold = (a: Awaited<ReturnType<FootnoteApi['getAlerts']>>) => {
          const r = a.rules.find((x) => x.id === 'disagree')!
          return a.settings.thresholds.disagree ?? r.threshold!.value
        }
        const was = threshold(await live.getAlerts())
        const to = was === '5' ? '2' : '5'
        await live.setAlertThreshold({ id: 'disagree', value: to })
        expect(threshold(await live.getAlerts())).toBe(to)
        await live.setAlertThreshold({ id: 'disagree', value: was })
        expect(threshold(await live.getAlerts())).toBe(was)
      },
    )

    it.skipIf(lacks('signIn', 'getWorkspace', 'getAlerts', 'muteAlert'))(
      'mutes a rule for a domain the person owns, and unmutes it',
      async () => {
        const live = await signedIn()
        const { people } = await live.getWorkspace()
        const domain = people.find((p) => p.name === person)!.owns[0]!
        await live.muteAlert({ id: 'due', domains: [domain], muted: true })
        expect((await live.getAlerts()).settings.muted.due).toContain(domain)
        await live.muteAlert({ id: 'due', domains: [domain], muted: false })
        expect((await live.getAlerts()).settings.muted.due ?? []).not.toContain(domain)
      },
    )

    it.skipIf(lacks('signIn', 'observabilityPage', 'replayTopic'))(
      'replays a topic step by step, on what agents get now and before the last publish',
      async () => {
        await api().signIn({ name: person })
        const page = await api().observabilityPage({ section: 'questions', range: 7 })
        const topic = page.topics.find((t) => t.total !== null)!
        const now = await api().replayTopic({ topic: topic.id, when: 'now' })
        expect(now!.steps.map((s) => s.key)).toEqual([
          'scope',
          'looked',
          'left',
          'checked',
          'said',
          'next',
        ])
        expect(['grounded', 'partial', 'missing', 'conflict', 'stale', 'failed']).toContain(
          now!.answer.state,
        )
        expect(now!.before.label).toMatch(/^Before \d{1,2} [A-Z][a-z]{2,4}$/)
        const before = await api().replayTopic({ topic: topic.id, when: 'before' })
        expect(before!.steps).toHaveLength(6)
        expect(await api().replayTopic({ topic: 'no-such-topic', when: 'now' })).toBeNull()
      },
    )

    it.skipIf(lacks('signIn'))('refuses someone the sign-in does not offer', async () => {
      await expect(api().signIn({ name: 'Nobody Here' })).rejects.toMatchObject({
        kind: 'not-found',
      })
    })
  })
}
