import { describe, expect, it } from 'vitest'
import {
  failedLine,
  filledLine,
  hasWords,
  keptLine,
  ruleFill,
  ruleLine,
} from '@/model/draft-from-text'
import type { SessionForm } from '@/model/draft-session'

// Draft from text in the editor's dock, where no AI model is connected (slice A2): the rule fills
// the fields of an empty draft that are still empty, says so in the app's own words, and its one
// line says what it cannot do, with the guide for an admin.

const blank: SessionForm = {
  title: '',
  body: '',
  kind: 'event',
  domain: 'sales',
  owners: ['Jon Abara'],
  where: [],
  when: 'always',
  from: '',
  until: '',
  source: '',
  quote: '',
  said: '',
  dontConclude: '',
}
const norway = { key: 'market:norway', name: 'Norway', kind: 'value' as const, dimension: 'Market' }
const orders = { key: 'orders', name: 'Orders', kind: 'metric' as const }
const read: SessionForm = {
  ...blank,
  title: 'Online sales to Norway stopped on 4 August 2026.',
  body: 'Online sales to Norway stopped on 4 August 2026. A new customs rule holds parcels.',
  kind: 'note',
  domain: 'ops',
  owners: ['Ana Ortiz'],
  where: [norway],
  when: 'from',
  from: '2026-08-04',
}
const known = (domain: string) => ['sales', 'ops'].includes(domain)

describe('the rule fills an empty draft in', () => {
  it('writes every field the rule read, the domain with where it applies', () => {
    const { form, fields } = ruleFill(blank, read, known)
    expect(form).toEqual(read)
    expect(fields).toEqual(['title', 'text', 'kind', 'domain', 'where', 'when'])
  })

  it('keeps what the draft holds already, such as where a card of Ask said it applies', () => {
    const fromAsk = { ...blank, where: [orders] }
    const { form, fields } = ruleFill(fromAsk, read, known)
    expect(form.where).toEqual([orders])
    // The domain follows where it applies, which stayed the draft's.
    expect(form.domain).toBe('sales')
    expect(fields).toEqual(['title', 'text', 'kind', 'when'])
  })

  it('keeps the draft’s domain when the rule names one the workspace does not have', () => {
    const { form, fields } = ruleFill(blank, { ...read, domain: 'gone' }, known)
    expect(form.domain).toBe('sales')
    expect(fields).not.toContain('domain')
  })

  it('leaves a source with no link as the person said it', () => {
    const said = { ...blank, said: 'Ops on the Monday call' }
    const { form, fields } = ruleFill(
      said,
      { ...read, source: 'https://customs.example.org' },
      known,
    )
    expect(form.source).toBe('')
    expect(fields).not.toContain('source')
  })

  it('knows a draft with a title or a text has words of its own', () => {
    expect(hasWords(blank)).toBe(false)
    expect(hasWords({ ...blank, title: '  ' })).toBe(false)
    expect(hasWords({ ...blank, body: 'Returns are counted on the refund day.' })).toBe(true)
  })
})

describe('what the dock says', () => {
  it('says what it does with no model and what it cannot, with the guide for an admin', () => {
    const line =
      "No AI model is connected, so this fills in fields from your words. It can't talk the draft through."
    expect(ruleLine({ admin: true })).toEqual({
      text: line,
      link: { to: 'model-guide', label: 'How to connect a model' },
    })
    expect(ruleLine({ admin: false })).toEqual({
      text: `${line} An admin can connect one in Settings.`,
    })
  })

  it('says what it filled in, in its own words, never an "I"', () => {
    expect(filledLine(['title', 'text', 'where', 'when'])).toBe(
      'Filled in 4 fields from your message. Check each one.',
    )
    expect(filledLine(['title'])).toBe('Filled in Title from your message. Check it.')
    expect(filledLine([])).toBe('Nothing in your message fills a field that is still empty.')
  })

  it('leaves a draft with words, and says what the person can do instead', () => {
    expect(keptLine({ admin: true })).toBe(
      'This fills in an empty draft only, and this one has words in it. Change a field yourself, or connect an AI model to talk the draft through.',
    )
    expect(keptLine({ admin: false })).toBe(
      'This fills in an empty draft only, and this one has words in it. Change a field yourself.',
    )
  })

  it('says the service’s own refusal, or that it got no answer', () => {
    expect(
      failedLine("Reading links is off in this workspace. Paste the page's text instead."),
    ).toBe("Reading links is off in this workspace. Paste the page's text instead.")
    expect(failedLine(null)).toBe(
      "Couldn't read your message just now. Nothing changed. Try again.",
    )
  })
})
