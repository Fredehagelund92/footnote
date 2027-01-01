import { describe, expect, it } from 'vitest'
import type { ItemChange, ItemPage, ItemVersionEntry, RelatedContext } from '@contract/context'
import type { TermVersion } from '@contract/terms'
import type { Vocabulary } from '@domain/item'
import {
  dayShiftOf,
  draftOf,
  factOfDraft,
  factOfProposal,
  factOfWaiting,
  factOfPage,
  historyOf,
  itemPageOf,
  linksOfRelated,
  newValuesOf,
  scopeTermsOf,
  logOf,
  serviceDay,
  sessionOf,
  termHistoryOf,
  textFromService,
  textToService,
  versionAt,
  wordsOf,
} from '@/api/http-context'
import type { Names } from '@/api/http-map'
import type { Fact } from '@/model/items'

const vocabulary: Vocabulary = {
  families: [],
  metrics: [
    { id: 'orders', name: 'Orders', group: 'Sales' },
    { id: 'gross_sales', name: 'Gross sales', group: 'Sales' },
  ],
  dimensions: [
    {
      id: 'market',
      name: 'Market',
      count: 2,
      values: [
        { id: 'norway', name: 'Norway', aliases: [] },
        { id: 'spain', name: 'Spain', aliases: [] },
      ],
    },
    // A value with the same name in another dimension, as a market and a selling country can have.
    {
      id: 'selling_country',
      name: 'Selling country',
      count: 1,
      values: [{ id: 'spain', name: 'Spain', aliases: [] }],
    },
  ],
}
const words = wordsOf(vocabulary)

const names: Names = {
  person: (id) =>
    ({ per_jon: 'Jon Abara', per_sofia: 'Sofia Brandt', per_ines: 'Ines Duarte' })[id] ?? 'Someone',
  domainOwners: (areaId) => (areaId === 'area_sales' ? ['Jon Abara', 'Sofia Brandt'] : []),
}

describe('the words a scope and a mention name', () => {
  it('names a metric, a dimension and a value by key, and finds each key by its name', () => {
    expect(words.keyOf('Orders')).toEqual({ kind: 'metric', key: 'metric:orders' })
    expect(words.keyOf('market')).toEqual({ kind: 'dim', key: 'dim:market' })
    expect(words.keyOf('Norway')).toEqual({ kind: 'val', key: 'val:market/norway' })
    expect(words.keyOf('Sales')).toBeUndefined()
    expect(words.nameOf('metric:gross_sales')).toBe('Gross sales')
    expect(words.nameOf('val:market/spain')).toBe('Spain')
    // A key the vocabulary no longer has reads as its id.
    expect(words.nameOf('metric:returns')).toBe('returns')
  })
})

describe('what an item about a split family applies to', () => {
  it('is each former metric of the family, named as the vocabulary names it', () => {
    const split = wordsOf(
      vocabulary,
      [],
      [{ key: 'group:sales', metrics: [{ key: 'metric:orders' }, { key: 'metric:gross_sales' }] }],
    )
    const scope = { metrics: ['group:sales'], dimensions: [], dimensionValues: [] }
    expect(scopeTermsOf(scope, split)).toEqual([
      { key: 'metric:orders', kind: 'metric', name: 'Orders' },
      { key: 'metric:gross_sales', kind: 'metric', name: 'Gross sales' },
    ])
    expect(scopeTermsOf(scope, words).map((t) => t.key)).toEqual(['group:sales'])
  })
})

describe('a value the writer added in Applies to', () => {
  it('goes with the suggestion with its other names, and comes back with them', () => {
    const scope = {
      metrics: [],
      dimensions: [],
      dimensionValues: [
        { dimension: 'dim:market', value: 'val:market/sweden' },
        { dimension: 'dim:market', value: 'val:market/denmark' },
        { dimension: 'dim:market', value: 'val:market/norway' },
      ],
    }
    const added = [
      { key: 'val:market/sweden', name: 'Sweden', aliases: ['Sverige', 'SE market'] },
      { key: 'val:market/denmark', name: 'Denmark' },
    ]
    const terms = scopeTermsOf(scope, words, added)
    expect(terms).toEqual([
      {
        key: 'val:market/sweden',
        kind: 'value',
        name: 'Sweden',
        dimension: 'Market',
        added: true,
        aliases: ['Sverige', 'SE market'],
      },
      {
        key: 'val:market/denmark',
        kind: 'value',
        name: 'Denmark',
        dimension: 'Market',
        added: true,
      },
      { key: 'val:market/norway', kind: 'value', name: 'Norway', dimension: 'Market' },
    ])
    expect(newValuesOf({ scope: terms } as Fact)).toEqual(added)
  })
})

describe('mentions, both ways', () => {
  const app =
    'Compare [@ id="metric:Orders" label="Orders"] in [@ id="value:market/norway" label="Norway"] with ' +
    '[@ id="context:itm_za26xpzv" label="the regulator pause"] for [@ id="domain:area_sales" label="Sales"].'
  const service =
    'Compare @[Orders](metric:orders) in @[Norway](val:market/norway) with ' +
    '@[the regulator pause](item:itm_za26xpzv) for @[Sales](area:area_sales).'

  it("writes the app's tokens as the service's markup, with the words agents read", () => {
    expect(textToService(app, words)).toEqual({
      plain: 'Compare Orders in Norway with the regulator pause for Sales.',
      markup: service,
    })
  })

  it("reads the service's markup as the app's tokens, a value by its key", () => {
    expect(textFromService(service, words)).toBe(app)
  })

  it('writes a value by its key, so a value of another dimension with the same name stays apart', () => {
    const text =
      'In [@ id="value:selling_country/spain" label="Spain"], not [@ id="value:market/spain" label="Spain"].'
    const written = textToService(text, words)
    expect(written.markup).toBe(
      'In @[Spain](val:selling_country/spain), not @[Spain](val:market/spain).',
    )
    expect(textFromService(written.markup!, words)).toBe(text)
  })

  it('keeps a mention the service cannot follow as its words, and leaves plain text as it is', () => {
    expect(
      textToService(
        'A [@ id="term:Webshop" label="Webshop"] order by [@ id="person:Jon Abara" label="Jon"].',
        words,
      ),
    ).toEqual({ plain: 'A Webshop order by Jon.' })
    expect(textToService('Orders fell 4% @ the till.', words)).toEqual({
      plain: 'Orders fell 4% @ the till.',
    })
  })

  it('names a term written in Definitions by its id on the service and by its word in the app', () => {
    const id = '0190a0a0-0000-7000-8000-00000000000b'
    const withTerms = wordsOf(vocabulary, [{ id, name: 'Webshop' }])
    const app = 'A [@ id="term:Webshop" label="webshop"] order.'
    const service = `A @[webshop](term:${id}) order.`
    expect(textToService(app, withTerms)).toEqual({ plain: 'A webshop order.', markup: service })
    expect(textFromService(service, withTerms)).toBe(app)
    // A term no longer there reads as its words.
    expect(textFromService(service, words)).toBe('A webshop order.')
  })

  it("escapes an @ in the words beside a mention, so the service's markup reads them back", () => {
    const written = textToService('Mail @ the desk: [@ id="metric:Orders" label="Orders"]', words)
    expect(written.markup).toBe('Mail \\@ the desk: @[Orders](metric:orders)')
    expect(textFromService(written.markup!, words)).toBe(
      'Mail @ the desk: [@ id="metric:Orders" label="Orders"]',
    )
  })
})

describe('Related, from the service', () => {
  const node = (
    n: Partial<RelatedContext['nodes'][number]> & { id: string; relation: string },
  ) => ({
    type: 'item' as const,
    label: n.id,
    status: 'current',
    ...n,
  })
  const related = (nodes: RelatedContext['nodes']): RelatedContext => ({
    areaId: 'area_marketing',
    nodes,
    withheld: 0,
  })

  it("names each end as the app's mentions do, with how it relates and whose it is", () => {
    const links = linksOfRelated(
      related([
        node({
          id: 'itm_lagtwodays',
          relation: 'replaces',
          status: 'replaced',
          areaId: 'area_marketing',
        }),
        node({ id: 'itm_giftcardonly', relation: 'conflicts_with', areaId: 'area_marketing' }),
        node({
          type: 'metric',
          id: 'metric:orders',
          label: 'Orders',
          relation: 'mentions',
          areaId: 'area_sales',
        }),
        node({
          type: 'dimension_value',
          id: 'val:market/norway',
          label: 'Norway',
          relation: 'mentions',
        }),
        node({ type: 'area', id: 'area_sales', label: 'Sales', relation: 'mentions' }),
        node({ id: 'itm_eprlkrz2', relation: 'mentioned_by', areaId: 'area_marketing' }),
      ]),
      words,
    )
    expect(links).toEqual([
      {
        rel: 'replaces',
        to: {
          id: 'context:itm_lagtwodays',
          kind: 'context',
          label: 'itm_lagtwodays',
          retired: true,
          domain: 'area_marketing',
        },
      },
      {
        rel: 'disagrees',
        to: {
          id: 'context:itm_giftcardonly',
          kind: 'context',
          label: 'itm_giftcardonly',
          retired: false,
          domain: 'area_marketing',
        },
      },
      {
        rel: 'mentions',
        to: {
          id: 'metric:Orders',
          kind: 'metric',
          label: 'Orders',
          retired: false,
          domain: 'area_sales',
        },
      },
      {
        rel: 'mentions',
        to: { id: 'value:market/norway', kind: 'value', label: 'Norway', retired: false },
      },
      {
        rel: 'mentions',
        to: {
          id: 'domain:area_sales',
          kind: 'domain',
          label: 'Sales',
          retired: false,
          domain: 'area_sales',
        },
      },
      {
        rel: 'mentioned_by',
        to: {
          id: 'context:itm_eprlkrz2',
          kind: 'context',
          label: 'itm_eprlkrz2',
          retired: false,
          domain: 'area_marketing',
        },
      },
    ])
  })

  it('names a term written in Definitions by its word', () => {
    const id = '0190a0a0-0000-7000-8000-00000000000d'
    const [link] = linksOfRelated(
      related([node({ type: 'term', id: `term:${id}`, label: 'Webshop', relation: 'mentions' })]),
      wordsOf(vocabulary, [{ id, name: 'Webshop' }]),
    )
    expect(link).toMatchObject({
      rel: 'mentions',
      to: { id: 'term:Webshop', kind: 'term', label: 'Webshop', retired: false },
    })
  })

  it('leaves out what an item applies to, and anything the app cannot name', () => {
    expect(
      linksOfRelated(
        related([
          node({ type: 'metric', id: 'metric:orders', label: 'Orders', relation: 'applies_to' }),
          node({ type: 'other', id: 'group:payments', label: 'Payments', relation: 'mentions' }),
        ]),
        words,
      ),
    ).toEqual([])
  })

  it('marks a definition the source no longer has as not followed', () => {
    const [link] = linksOfRelated(
      related([
        node({
          type: 'metric',
          id: 'metric:returns',
          label: 'Returns',
          relation: 'mentions',
          status: 'source_missing',
        }),
      ]),
      words,
    )
    expect(link?.to).toMatchObject({ id: 'metric:returns', retired: true })
  })
})

describe("the service's day", () => {
  it("counts the days from the clock's day to the service's today, and dates a time by them", () => {
    const shift = dayShiftOf({ today: '2026-10-23', loadedAt: '2026-10-27T10:00:00.000Z' })
    expect(shift).toBe(-4)
    expect(serviceDay('2026-10-27T15:30:00Z', shift)).toBe('2026-10-23')
    expect(dayShiftOf({ today: '2026-10-27', loadedAt: '2026-10-27T23:59:00.000Z' })).toBe(0)
  })
})

const entry = (e: Partial<ItemVersionEntry>): ItemVersionEntry => ({
  version: 1,
  kind: 'published',
  personId: 'per_jon',
  on: '2026-09-01',
  field: '',
  before: '',
  after: '',
  restorable: true,
  ...e,
})

const page = (patch: Partial<ItemPage['item']> = {}, extra: Partial<ItemPage> = {}): ItemPage => ({
  item: {
    id: 'itm_norway_stop',
    kind: 'event',
    areaId: 'area_sales',
    status: 'accepted',
    version: 2,
    title: 'Online sales to Norway stopped',
    summary: 'Orders in Norway fell to nothing.',
    summaryMarkup: '@[Orders](metric:orders) in Norway fell to nothing.',
    body: 'Parcels on their way arrived.',
    references: [],
    // A published item keeps its terms by their ids, not their keys.
    scope: {
      metrics: ['orders'],
      dimensions: [],
      dimensionValues: [{ dimension: 'market', value: 'norway' }],
    },
    validity: { start: '2026-08-04', end: '2026-08-11' },
    reviewDate: null,
    reviewQuestion: 'still_correct',
    evidence: [
      { url: 'https://customs.example/norway', quote: 'Online sales stop.', date: '2026-08-04' },
    ],
    checkFlag: null,
    claimLevel: 'fact_only',
    riskLevel: 'normal',
    notToConclude: "Don't read the drop as demand.",
    audience: { kind: 'everyone' },
    ownerId: 'per_jon',
    changeMarks: {},
    createdVia: 'form',
    proposerId: 'per_ines',
    createdAt: '2026-08-04T08:00:00Z',
    updatedAt: '2026-08-05T08:00:00Z',
    ...patch,
  },
  lastChecked: { on: '2026-10-02', personId: 'per_sofia' },
  trust: 'current',
  check: null,
  chips: ['Orders', 'Norway'],
  owners: [],
  conflicts: [],
  pairs: [],
  history: [
    entry({ version: 2, kind: 'wording', field: 'Text', before: 'Old.', after: 'New.' }),
    entry({ version: 1 }),
  ],
  canChange: true,
  ...extra,
})

describe("a context item's page", () => {
  it('reads the item with its text, its mentions, where it comes from and its dates', () => {
    expect(factOfPage(page(), names, words)).toEqual({
      id: 'itm_norway_stop',
      version: 2,
      title: 'Online sales to Norway stopped',
      summary: '[@ id="metric:Orders" label="Orders"] in Norway fell to nothing.',
      body: 'Parcels on their way arrived.',
      domain: 'area_sales',
      kind: 'event',
      where: ['Orders', 'Norway'],
      scope: [
        { key: 'metric:orders', kind: 'metric', name: 'Orders' },
        { key: 'val:market/norway', kind: 'value', name: 'Norway', dimension: 'Market' },
      ],
      // The service's end is the first day it no longer applies.
      valid: { from: '2026-08-04', until: '2026-08-10' },
      when: '4 to 10 Aug 2026',
      status: 'Live',
      checkedBy: 'Sofia Brandt',
      checkedOn: '2 Oct 2026',
      source: 'https://customs.example/norway',
      quote: 'Online sales stop.',
      dontConclude: "Don't read the drop as demand.",
    })
  })

  it("shows only the writer's own line of what not to conclude, never the default", () => {
    // The default, as the service keeps it and as the web app once wrote it, is no line.
    for (const notToConclude of ['cause not proven', 'Cause not proven.'])
      expect(factOfPage(page({ notToConclude }), names, words)?.dontConclude).toBe('')
  })

  it('names its own owners only when they are not its domain’s, and its trust as its status', () => {
    const own = factOfPage(page({}, { owners: ['per_ines'], trust: 'needs_check' }), names, words)
    expect(own).toMatchObject({ owners: ['Ines Duarte'], status: 'Needs a recheck' })
    const domain = factOfPage(page({}, { owners: ['per_jon', 'per_sofia'] }), names, words)
    expect(domain?.owners).toBeUndefined()
    expect(factOfPage(page({ status: 'retired' }), names, words)?.status).toBe('Archived')
  })

  it('says why it is due, from the check the service names', () => {
    const due = factOfPage(
      page({ reviewDate: '2026-10-02' }, { trust: 'needs_check', check: 'date' }),
      names,
      words,
    )
    expect(due?.outOfDate).toBe('Its check date passed on 2 Oct 2026.')
    expect(factOfPage(page(), names, words)).not.toHaveProperty('outOfDate')
  })

  it('carries what the warning says of its conflict, so the warning needs no read of the pair', () => {
    const pair = { key: 'itm_giftcardonly.itm_norway_stop', canSettle: true, asked: 31 }
    const read = itemPageOf(
      page(
        {},
        { conflicts: ['itm_giftcardonly'], pairs: [{ ...pair, otherId: 'itm_giftcardonly' }] },
      ),
      names,
      words,
      0,
    )
    expect(read?.item.disagreesWith).toBe('itm_giftcardonly')
    expect(read?.conflict).toEqual(pair)
    expect(itemPageOf(page(), names, words, 0)).not.toHaveProperty('conflict')
  })
})

describe("an item's history", () => {
  const entries = [
    entry({
      version: null,
      kind: 'owners',
      after: 'Ines Duarte added as an owner.',
      restorable: false,
    }),
    entry({
      version: 3,
      kind: 'checked',
      personId: 'per_sofia',
      on: '2026-10-27',
      restorable: false,
    }),
    entry({
      version: 2,
      kind: 'moved',
      field: 'Domain',
      before: 'Marketing',
      after: 'Sales',
      restorable: false,
    }),
    entry({ version: 1, personId: null }),
  ]

  it('numbers every row newest first, in the words the list reads, on the service’s day', () => {
    const history = historyOf(entries, names, -4)
    expect(history.map((v) => v.v)).toEqual([4, 3, 2, 1])
    expect(history[0]).toMatchObject({ kind: 'owners', summary: 'Ines Duarte added as an owner.' })
    expect(history[1]).toMatchObject({
      who: 'Sofia Brandt',
      on: '2026-10-23',
      summary: 'Checked against the source: still true.',
    })
    expect(history[2]).toMatchObject({ summary: 'Moved from Marketing to Sales.', field: 'Domain' })
    expect(history[3]).toMatchObject({ who: 'Someone', summary: 'Published.' })
  })

  it('names the text as people do, and finds the version a row restores', () => {
    const [wording] = historyOf(
      [entry({ version: 2, kind: 'wording', field: 'Text', before: 'a', after: 'b' })],
      names,
      0,
    )
    expect(wording).toMatchObject({
      field: 'What agents should know',
      summary: 'Reworded what agents should know.',
    })
    expect(versionAt(entries, 2)).toBe(2)
    expect(versionAt(entries, 1)).toBe(1)
    // An owners change made no version of its own.
    expect(versionAt(entries, 4)).toBeNull()
    expect(versionAt(entries, 9)).toBeNull()
  })
})

describe("a term's history", () => {
  const version = (v: Partial<TermVersion>): TermVersion => ({
    revision: 1,
    change: 'created',
    name: 'Webshop',
    meaning: 'Orders placed online.',
    sameAs: null,
    areaId: 'area_sales',
    personId: 'per_ines',
    at: '2026-07-02T09:00:00Z',
    ...v,
  })

  it('lists each write newest first, with what the meaning was before it', () => {
    const history = termHistoryOf(
      [
        version({}),
        version({ revision: 2, change: 'edited', meaning: 'Orders placed on the webshop.' }),
        version({ revision: 3, change: 'edited', name: 'Web shop', personId: 'per_jon' }),
      ],
      names.person,
      0,
    )
    expect(history.map((v) => [v.v, v.kind, v.who, v.summary])).toEqual([
      [3, 'wording', 'Jon Abara', 'Renamed from Webshop.'],
      [2, 'wording', 'Ines Duarte', 'Reworded.'],
      [1, 'published', 'Ines Duarte', 'Written.'],
    ])
    expect(history[1]).toMatchObject({
      before: 'Orders placed online.',
      after: 'Orders placed on the webshop.',
      on: '2026-07-02',
    })
  })

  it('says what a synonym meant', () => {
    const [synonym] = termHistoryOf(
      [version({ name: 'GMV', meaning: null, sameAs: 'Gross sales' })],
      names.person,
      0,
    )
    expect(synonym?.after).toBe('Other name for Gross sales')
  })
})

describe('the History log of changes to many items', () => {
  const change = (c: Partial<ItemChange>): ItemChange => ({
    id: 'chg_1',
    action: 'archived',
    personId: 'per_jon',
    at: '2026-10-27T09:00:00Z',
    summary: 'Archived “Orders lag” and 1 more.',
    items: [{ id: 'itm_lag_one_day', title: 'Orders lag', areaId: 'area_sales' }],
    withheld: 0,
    undone: false,
    ...c,
  })

  it('lists what is still in force, by who made it, on the service’s day', () => {
    expect(logOf([change({}), change({ id: 'chg_2', undone: true })], names, -4)).toEqual([
      {
        id: 'chg_1',
        on: '2026-10-23',
        who: 'Jon Abara',
        what: 'archived',
        summary: 'Archived “Orders lag” and 1 more.',
        items: [{ id: 'itm_lag_one_day', title: 'Orders lag', domain: 'area_sales' }],
      },
    ])
  })
})

describe('a draft, as the Context list and its page read it', () => {
  it('reads what the draft has so far, by who started it', () => {
    const fact = factOfDraft(
      {
        id: '01a17d1c-0000-7000-8000-000000000001',
        title: 'Black Friday',
        areaId: 'area_sales',
        proposerId: 'per_jon',
        draft: {
          kind: 'event',
          title: 'Black Friday 2026 orders are split over two weeks',
          summary: 'Its weekend orders are counted in week 48.',
          scope: {
            metrics: ['metric:orders'],
            dimensions: [],
            dimensionValues: [{ dimension: 'dim:market', value: 'val:market/spain' }],
          },
          validity: { start: '2026-11-27', end: '2026-12-01' },
        },
      },
      names,
      words,
    )
    expect(fact).toMatchObject({
      title: 'Black Friday 2026 orders are split over two weeks',
      domain: 'area_sales',
      kind: 'event',
      status: 'Draft',
      by: 'Jon Abara',
      where: ['Orders', 'Spain'],
      scope: [
        { key: 'metric:orders', kind: 'metric', name: 'Orders' },
        { key: 'val:market/spain', kind: 'value', name: 'Spain', dimension: 'Market' },
      ],
      valid: { from: '2026-11-27', until: '2026-11-30' },
      source: '',
      dontConclude: '',
    })
  })

  it('names an untitled draft so, and starts it as a Rule', () => {
    const fact = factOfDraft(
      { id: 'x', title: '', areaId: null, proposerId: 'per_ines', draft: {} },
      names,
      words,
    )
    expect(fact).toMatchObject({ title: 'Untitled draft', kind: 'note', where: [], domain: '' })
    // The stand-in is a list's: the editor asks for a title instead of keeping these words.
    expect(fact.untitled).toBe(true)
    const titled = factOfDraft(
      { id: 'x', title: '', areaId: null, proposerId: 'per_ines', draft: { title: 'Norway' } },
      names,
      words,
    )
    expect(titled.untitled).toBeUndefined()
  })
})

describe('the day the words of a suggestion were written', () => {
  const at = (day: string) => `${day}T10:00:00.000Z`
  const proposal = {
    id: 'x',
    title: 'Orders fell',
    areaId: 'area_sales',
    proposerId: 'per_ines',
    draft: { title: 'Orders fell', summary: 'Orders fell in October.' },
    action: 'create',
    channel: 'form',
    provenance: null,
    fieldStamps: {
      title: { by: 'person' as const, revision: 1, at: at('2026-11-20') },
      summary: { by: 'agent' as const, revision: 2, at: at('2026-11-27') },
      validity: { by: 'person' as const, revision: 3, at: at('2026-12-01') },
    },
    submittedAt: at('2026-12-02'),
    createdAt: at('2026-11-20'),
  }
  const day = (more = {}, shift = 0) =>
    factOfProposal({ ...proposal, ...more }, names, words, shift).writtenOn

  it('is the day they last changed, whoever changed them, on the calendar of the service', () => {
    expect(day()).toBe('2026-11-27')
    expect(day({}, -30)).toBe('2026-10-28')
    expect(day({ fieldStamps: {} })).toBe('2026-12-02')
    expect(day({ fieldStamps: {}, submittedAt: null })).toBe('2026-11-20')
  })

  it('is unknown for a change to an item, a file and a document from a source, also once sent', () => {
    for (const older of [
      { action: 'change' },
      { channel: 'import' },
      { provenance: { by: 'source' as const, fields: {}, flags: [] } },
    ]) {
      expect(day(older)).toBeNull()
      const waiting = factOfWaiting({ ...proposal, ...older }, names, words, 0)
      expect(waiting).toMatchObject({ status: 'Waiting', sentAt: '2026-12-02', writtenOn: null })
    }
  })
})

describe('a draft the person writes with their agent, as the editor keeps up with it', () => {
  const at = (s: number) => `2026-11-27T10:00:${String(s).padStart(2, '0')}.000Z`
  it("names each field by the editor's words: the text is the summary and the detail", () => {
    const session = sessionOf({
      revision: 4,
      fieldStamps: {
        title: { by: 'person', revision: 2, at: at(2) },
        summary: { by: 'agent', agent: 'Claude', revision: 1, at: at(1) },
        body: { by: 'agent', agent: 'Claude', revision: 4, at: at(4) },
        validity: { by: 'agent', agent: 'Claude', revision: 3, at: at(3) },
        notToConclude: { by: 'agent', revision: 3, at: at(3) },
      },
      provenance: {
        by: 'agent',
        fields: {
          title: 'confirmed',
          body: 'prefilled',
          summary: 'derived',
          validity: 'derived',
        },
        flags: [],
      },
    })
    expect(session).toEqual({
      revision: 4,
      fields: {
        title: { by: 'person', revision: 2, at: at(2), mark: 'confirmed' },
        // The later of its two parts, with that part's mark.
        text: { by: 'agent', agent: 'Claude', revision: 4, at: at(4), mark: 'prefilled' },
        when: { by: 'agent', agent: 'Claude', revision: 3, at: at(3), mark: 'derived' },
        dontConclude: { by: 'agent', revision: 3, at: at(3) },
      },
    })
  })

  it('has no field for a draft nobody changed since Footnote kept who does', () => {
    expect(sessionOf({ revision: 1, fieldStamps: {}, provenance: null })).toEqual({
      revision: 1,
      fields: {},
    })
  })
})

describe("the editor's item, as the draft the service publishes", () => {
  const before: Fact = factOfPage(page(), names, words)

  it('names only what an edit changes', () => {
    expect(
      draftOf(
        { ...before, title: 'Online sales to Norway stopped in August' },
        words,
        '2026-10-23',
        before,
      ),
    ).toEqual({
      title: 'Online sales to Norway stopped in August',
    })
    expect(
      draftOf(
        { ...before, valid: { from: '2026-08-04', until: '2026-08-12' } },
        words,
        '2026-10-23',
        before,
      ),
    ).toEqual({ validity: { start: '2026-08-04', end: '2026-08-13' } })
    expect(draftOf({ ...before, quote: 'A new sentence.' }, words, '2026-10-23', before)).toEqual({
      evidence: [
        { url: 'https://customs.example/norway', quote: 'A new sentence.', date: '2026-10-23' },
      ],
    })
  })

  it('sends a source with no link as its line, written today, and a link again as a link', () => {
    const said = { ...before, source: '', quote: '', said: ' Customs team, 5 August ' }
    expect(draftOf(said, words, '2026-10-23', before)).toEqual({
      evidence: [{ url: null, quote: 'Customs team, 5 August', date: '2026-10-23' }],
    })
    const back = { ...before, said: '' }
    expect(draftOf(back, words, '2026-10-23', { ...said, said: 'Customs team' })).toEqual({
      evidence: [
        {
          url: 'https://customs.example/norway',
          quote: before.quote,
          date: '2026-10-23',
        },
      ],
    })
  })

  it('sends an item with no start as starting at the beginning, never on the day it is published', () => {
    const start = (valid: Fact['valid']) =>
      draftOf({ ...before, valid }, words, '2026-10-23').validity
    // Always.
    expect(start({})).toEqual({ start: '1900-01-01', end: null })
    // Until a date: a start of today would end before it began.
    expect(start({ until: '2026-01-19' })).toEqual({ start: '1900-01-01', end: '2026-01-20' })
    // A date the writer picked is the date sent.
    expect(start({ from: '2026-10-26', until: '2026-11-01' })).toEqual({
      start: '2026-10-26',
      end: '2026-11-02',
    })
  })

  it('sends the default line when the what-not-to-conclude line is cleared', () => {
    const cautious = { ...before, dontConclude: 'Do not read this as a trend.' }
    expect(draftOf({ ...cautious, dontConclude: '' }, words, '2026-10-23', cautious)).toEqual({
      notToConclude: 'cause not proven',
    })
  })

  it('writes the whole of a new item: its scope by key and its text with its mentions', () => {
    const draft = draftOf(
      {
        ...before,
        id: 'draft',
        summary: '[@ id="metric:Orders" label="Orders"] fell.',
        body: undefined,
        where: ['Orders', 'Market', 'Spain'],
        scope: [
          { key: 'metric:orders', kind: 'metric', name: 'Orders' },
          { key: 'dim:market', kind: 'dimension', name: 'Market' },
          {
            key: 'val:selling_country/spain',
            kind: 'value',
            name: 'Spain',
            dimension: 'Selling country',
          },
        ],
        valid: { from: '2026-10-14' },
      },
      words,
      '2026-10-23',
    )
    expect(draft).toMatchObject({
      areaId: 'area_sales',
      kind: 'event',
      summary: 'Orders fell.',
      summaryMarkup: '@[Orders](metric:orders) fell.',
      body: '',
      scope: {
        metrics: ['metric:orders'],
        dimensions: ['dim:market'],
        dimensionValues: [{ dimension: 'dim:selling_country', value: 'val:selling_country/spain' }],
      },
      validity: { start: '2026-10-14', end: null },
      notToConclude: "Don't read the drop as demand.",
    })
  })

  it('leaves the scope out of an edit that keeps it, and writes it when a term changes', () => {
    expect(draftOf({ ...before, title: 'New' }, words, '2026-10-23', before).scope).toBeUndefined()
    expect(
      draftOf(
        { ...before, scope: before.scope!.slice(0, 1), where: ['Orders'] },
        words,
        '2026-10-23',
        before,
      ).scope,
    ).toEqual({ metrics: ['metric:orders'], dimensions: [], dimensionValues: [] })
  })

  it('finds a term known only by its name, inside its own dimension', () => {
    const { scope: _, ...unread } = before
    expect(
      draftOf(
        {
          ...unread,
          where: ['Spain'],
          scope: [{ key: '', kind: 'value', name: 'Spain', dimension: 'Selling country' }],
        },
        words,
        '2026-10-23',
        unread,
      ).scope,
    ).toEqual({
      metrics: [],
      dimensions: [],
      dimensionValues: [{ dimension: 'dim:selling_country', value: 'val:selling_country/spain' }],
    })
    // An item read only as names, its scope untouched, writes it by them.
    expect(
      draftOf({ ...unread, where: ['Orders', 'Norway'] }, words, '2026-10-23', {
        ...unread,
        where: ['Orders'],
      }).scope,
    ).toEqual({
      metrics: ['metric:orders'],
      dimensions: [],
      dimensionValues: [{ dimension: 'dim:market', value: 'val:market/norway' }],
    })
  })
})

describe('a driver, both ways (FR-150)', () => {
  const moves = {
    from: 'metric:gross_sales',
    to: 'metric:orders',
    way: 'opposite',
    part: false,
  } as const

  it('is read with its two metrics by name, and its check date', () => {
    const fact = factOfDraft(
      {
        id: 'p1',
        title: '',
        areaId: 'area_sales',
        proposerId: 'per_jon',
        draft: { kind: 'driver', summary: 'Why.', moves, reviewDate: '2027-01-06' },
      },
      names,
      words,
    )
    expect(fact.moves).toEqual({ from: 'Gross sales', to: 'Orders', way: 'opposite', part: false })
    expect(fact.checkBy).toBe('2027-01-06')
  })

  it('is written with its two metrics by key, and only when they change', () => {
    const fact: Fact = {
      ...factOfPage(page(), names, words),
      kind: 'driver',
      moves: { from: 'Gross sales', to: 'Orders', way: 'opposite', part: true },
    }
    expect(draftOf(fact, words, '2026-10-23').moves).toEqual({ ...moves, part: true })
    expect(draftOf(fact, words, '2026-10-23', fact)).not.toHaveProperty('moves')
  })
})
