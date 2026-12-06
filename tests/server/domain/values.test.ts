import { describe, expect, it } from 'vitest'
import {
  heldBy,
  newValuesSchema,
  otherNames,
  pastedLines,
  pastedRows,
  pastedValues,
  takesValues,
  valueClash,
  valueKeyOf,
  valuePart,
  valueRefusal,
  type HeldValue,
} from '../../../src/domain/values.ts'

describe('valueKeyOf', () => {
  it('makes a key from the name, as every key', () => {
    expect(valueKeyOf('dim:market', 'Norway')).toBe('val:market/norway')
    expect(valueKeyOf('dim:market', ' São Paulo ')).toBe('val:market/sao_paulo')
  })

  it('makes the same key for a name in other letters every time, and none for no letters', () => {
    const tokyo = valueKeyOf('dim:market', '東京')
    expect(tokyo).toMatch(/^val:market\/v_[0-9a-f]{8}$/)
    expect(valueKeyOf('dim:market', '東京')).toBe(tokyo)
    expect(valueKeyOf('dim:market', '大阪')).not.toBe(tokyo)
    expect(valueKeyOf('dim:market', '***')).toBeNull()
    expect(valuePart('')).toBe('')
  })
})

describe('pastedValues', () => {
  it('reads one value per line with its other names, once each', () => {
    expect(
      pastedValues('dim:market', 'Norway, Norge\n\nPoland, Polska, EM\nNorway\n***\n'),
    ).toEqual({
      values: [
        { key: 'val:market/norway', name: 'Norway', aliases: ['Norge'], writtenAs: [] },
        { key: 'val:market/poland', name: 'Poland', aliases: ['Polska', 'EM'], writtenAs: [] },
      ],
      unreadable: ['***'],
    })
  })
})

describe('pastedLines', () => {
  it('reads columns copied from a spreadsheet as the code, the name and other names', () => {
    const read = pastedLines(
      'dim:channel',
      'aff\tAffiliate\tPartners, Affiliates\npaid_social\tPaid social\n',
    )
    expect(read.columns).toBe(true)
    expect(read.codeFirst).toBe(true)
    expect(
      read.lines.map(({ name, aliases, writtenAs, key }) => ({ name, aliases, writtenAs, key })),
    ).toEqual([
      {
        name: 'Affiliate',
        aliases: ['Partners', 'Affiliates'],
        writtenAs: ['aff'],
        key: 'val:channel/affiliate',
      },
      {
        name: 'Paid social',
        aliases: [],
        writtenAs: ['paid_social'],
        key: 'val:channel/paid_social',
      },
    ])
  })

  it('reads the first column as the name when it has spaces, or when the person says so', () => {
    const spaced = pastedLines('dim:channel', 'Paid social\tPaid social media')
    expect(spaced.codeFirst).toBe(false)
    expect(spaced.lines[0]).toMatchObject({
      name: 'Paid social',
      aliases: ['Paid social media'],
      writtenAs: [],
    })
    const asked = pastedLines('dim:channel', 'aff\tAffiliate', 'name')
    expect(asked.codeFirst).toBe(false)
    expect(asked.lines[0]).toMatchObject({ name: 'aff', aliases: ['Affiliate'], writtenAs: [] })
  })

  it('keeps a line with a code and no name, to be named', () => {
    const read = pastedLines('dim:channel', 'aff\tAffiliate\nNO\t')
    expect(read.lines[1]).toMatchObject({ at: 1, name: '', writtenAs: ['NO'], key: null })
    expect(pastedRows('Channel', read.lines, held)[1]).toMatchObject({
      status: 'fix',
      why: '“NO” has a code but no name. Write its name.',
    })
  })

  it('splits commas in the name cell of a tabbed line', () => {
    const read = pastedLines('dim:channel', 'NO\tNorway, Norge\nSE\tSweden')
    expect(read.lines[0]).toMatchObject({ name: 'Norway', aliases: ['Norge'], writtenAs: ['NO'] })
    const trailing = pastedLines('dim:channel', 'Display, Banners\t')
    expect(trailing.lines[0]).toMatchObject({
      name: 'Display',
      aliases: ['Banners'],
      writtenAs: [],
    })
  })

  it('keeps a nameless line that has other names, to be named', () => {
    const coded = pastedLines('dim:channel', 'NO\tNorway\tNorge\nSE\t\tSverige')
    expect(coded.codeFirst).toBe(true)
    expect(coded.lines[1]).toMatchObject({
      name: '',
      aliases: ['Sverige'],
      writtenAs: ['SE'],
      key: null,
    })
    const plain = pastedLines('dim:channel', '\tNorge')
    expect(plain.lines[0]).toMatchObject({ name: '', aliases: ['Norge'], writtenAs: [], key: null })
    expect(pastedRows('Channel', plain.lines, held)[0]).toMatchObject({ status: 'fix' })
  })

  it('keeps a line with no code in its column, and a line by hand among columns', () => {
    const read = pastedLines('dim:channel', 'aff\tAffiliate\n\tReferral\nDisplay, Banners')
    expect(read.codeFirst).toBe(true)
    expect(
      read.lines.map(({ at, name, aliases, writtenAs }) => [at, name, aliases, writtenAs]),
    ).toEqual([
      [0, 'Affiliate', [], ['aff']],
      [1, 'Referral', [], []],
      [2, 'Display', ['Banners'], []],
    ])
  })
})

const held: HeldValue[] = [
  {
    key: 'val:channel/email',
    name: 'Email',
    words: ['Email', 'E-mail'],
    codes: [],
    waiting: false,
  },
  {
    key: 'val:channel/paid_search',
    name: 'Paid search',
    words: ['Paid search', 'PPC'],
    codes: ['ps'],
    waiting: false,
  },
  {
    key: 'val:channel/affiliate',
    name: 'Affiliate',
    words: ['Affiliate'],
    codes: [],
    waiting: true,
  },
]

describe('valueClash and valueRefusal', () => {
  const refusal = (value: { name: string; aliases?: string[]; writtenAs?: string[] }) =>
    valueRefusal(
      { name: 'Channel', types: ['string'] },
      { key: valueKeyOf('dim:channel', value.name)!, aliases: [], ...value },
      held,
    )

  it('says the word another value has, and that value', () => {
    expect(refusal({ name: 'Email' })).toBe('Channel has Email already.')
    expect(refusal({ name: 'e-mail' })).toBe(
      '“e-mail” already names Email. A word can name one value only.',
    )
    expect(refusal({ name: 'Newsletter', aliases: ['ppc'] })).toBe(
      '“ppc” already names Paid search. A word can name one value only.',
    )
    expect(refusal({ name: 'Newsletter', aliases: ['email'] })).toBe('Channel has Email already.')
    expect(refusal({ name: 'Affiliate' })).toBe('Affiliate waits for an owner of Channel already.')
    expect(refusal({ name: 'Partners', aliases: ['affiliate'] })).toBe(
      'Affiliate waits for an owner of Channel already.',
    )
  })

  it('refuses a code another value has, written or read from its key, and passes a new one', () => {
    expect(refusal({ name: 'Search ads', writtenAs: ['PS'] })).toBe(
      'Paid search has the code PS in your data already. A code finds one value.',
    )
    expect(refusal({ name: 'Search ads', writtenAs: ['paid_search'] })).toBe(
      'Paid search has the code paid_search in your data already. A code finds one value.',
    )
    expect(refusal({ name: 'Search ads', writtenAs: ['sa'] })).toBeNull()
    expect(
      valueClash(
        { key: 'val:channel/search_ads', name: 'Search ads', aliases: [], writtenAs: ['ps'] },
        held,
      ),
    ).toMatchObject({
      field: 'code',
      other: { name: 'Paid search' },
    })
  })
})

describe('heldBy', () => {
  const holders = (values: { name: string; aliases?: string[]; writtenAs?: string[] }[]) =>
    heldBy(
      'dim:channel',
      values.map((v) => ({ aliases: [], writtenAs: [], ...v })),
      held,
    ).map((h) => h.name)

  it('finds the values a clash would name: by key, by a word, by a code, live or waiting', () => {
    expect(holders([{ name: 'email' }])).toEqual(['Email'])
    expect(holders([{ name: 'Newsletter', aliases: ['ppc'] }])).toEqual(['Paid search'])
    expect(holders([{ name: 'Search ads', writtenAs: ['PS'] }])).toEqual(['Paid search'])
    expect(holders([{ name: 'Search ads', writtenAs: ['paid_search'] }])).toEqual(['Paid search'])
    expect(holders([{ name: 'Partners', aliases: ['affiliate'] }])).toEqual(['Affiliate'])
    expect(holders([{ name: 'Referral' }])).toEqual([])
  })

  it('reads a pasted list at once, and gives each clash the same answer valueClash gives', () => {
    const written = [
      { name: 'E-mail' },
      { name: 'Organic', writtenAs: ['ps'] },
      { name: 'Referral' },
    ]
    expect(holders(written)).toEqual(['Email', 'Paid search'])
    const found = heldBy(
      'dim:channel',
      written.map((v) => ({ aliases: [], writtenAs: [], ...v })),
      held,
    )
    for (const v of written) {
      const value = { key: valueKeyOf('dim:channel', v.name)!, aliases: [], ...v }
      expect(valueClash(value, found)).toEqual(valueClash(value, held))
    }
  })
})

describe('pastedRows', () => {
  it('says what goes in, what is there already, and what needs a change first, and why', () => {
    const read = pastedLines(
      'dim:channel',
      'Referral\nEmail\nNewsletter, email\nReferral\nWord of mouth, referral\n***\nsa\tSearch ads\nps\tPaid ads',
    )
    expect(
      pastedRows('Channel', read.lines, held).map((row) => [
        row.name,
        row.status,
        'why' in row ? row.why : row.status === 'there' ? row.other : null,
        'drop' in row ? row.drop : undefined,
      ]),
    ).toEqual([
      ['Referral', 'new', null, undefined],
      ['Email', 'there', 'Email', undefined],
      ['Newsletter', 'fix', 'Channel has Email already.', { field: 'alias', word: 'email' }],
      ['Referral', 'fix', 'Referral is in your list twice.', undefined],
      [
        'Word of mouth',
        'fix',
        '“referral” names Referral in your list already.',
        { field: 'alias', word: 'referral' },
      ],
      ['***', 'fix', '“***” has no letter or digit to name a value with.', undefined],
      ['Search ads', 'new', null, undefined],
      [
        'Paid ads',
        'fix',
        'Paid search has the code ps in your data already. A code finds one value.',
        { field: 'code', word: 'ps' },
      ],
    ])
  })
})

describe('takesValues', () => {
  it('is false for a dimension of dates, numbers or yes and no', () => {
    expect(takesValues(['string'])).toBe(true)
    expect(takesValues([null])).toBe(true)
    expect(takesValues(['categorical', 'string'])).toBe(true)
    expect(takesValues(['time'])).toBe(false)
    expect(takesValues(['string', 'number'])).toBe(false)
    expect(takesValues(['boolean'])).toBe(false)
  })
})

describe('otherNames', () => {
  it('keeps each other name once whatever its case, never the name itself', () => {
    expect(
      otherNames('Affiliate', [' Partners ', 'partners', 'AFFILIATE', '', 'Affiliates']),
    ).toEqual(['Partners', 'Affiliates'])
  })
})

describe('newValuesSchema', () => {
  it('takes a value added in Applies to with other names, or with none', () => {
    const added = [
      { key: 'val:channel/affiliate', name: 'Affiliate', aliases: ['Partners'] },
      { key: 'val:market/norway', name: 'Norway' },
    ]
    expect(newValuesSchema.parse(added)).toEqual(added)
    expect(
      newValuesSchema.safeParse([
        { key: 'val:channel/affiliate', name: 'Affiliate', aliases: Array(21).fill('x') },
      ]).success,
    ).toBe(false)
    expect(
      newValuesSchema.safeParse([
        { key: 'val:channel/affiliate', name: 'Affiliate', aliases: [' '] },
      ]).success,
    ).toBe(false)
  })
})
