import { describe, expect, it } from 'vitest'
import { cardOf } from '../../../src/web/mcp-apps/draft-card-model.ts'

/* What the draft card (Route 2 spike) shows of one read_draft result. */

const field = (value: unknown, by: string | null = 'agent', at = '2026-08-05T09:00:00Z') => ({
  value,
  by,
  at,
  revision: 2,
})

describe('the draft card', () => {
  it("shows the draft's fields in the editor's order and words, and who changed each last", () => {
    const card = cardOf({
      status: 'draft',
      draft_id: 'd-1',
      number: 12,
      revision: 3,
      url: 'https://footnote.example.com/context/new?draft=d-1',
      fields: {
        title: field('Webshop sales to Norway stopped', 'person'),
        text: field('Parcels are held at the border.'),
        summary: field('Online sales to Norway stopped on 4 August 2026.'),
        kind: field('event'),
        area: field('Sales'),
        scope: field({
          metrics: ['Orders', 'Gross sales'],
          dimension_filters: [
            { dimension: 'Country', values: ['Norway'] },
            { dimension: 'Channel', values: [] },
          ],
        }),
        window: field({ from: '2026-08-04' }),
        evidence: field([
          { url: 'https://toll.no/notice', quote: 'Sales stop from 4 August.' },
          { url: null, said_by: 'The customs office, by phone' },
        ]),
        not_to_conclude: field(null),
      },
      blocking: [{ message: 'Add a source.' }],
    })
    expect(card).toEqual({
      kind: 'draft',
      draftId: 'd-1',
      title: 'Webshop sales to Norway stopped',
      state: 'Draft, not sent',
      meta: 'Draft 12, version 3',
      rows: [
        expect.objectContaining({ label: 'Summary', unchecked: true }),
        expect.objectContaining({ label: 'Kind', lines: ['Event'] }),
        expect.objectContaining({ label: 'Domain', lines: ['Sales'] }),
        expect.objectContaining({
          label: 'Applies to',
          lines: ['Orders', 'Gross sales', 'Country: Norway', 'Every Channel'],
        }),
        expect.objectContaining({ label: 'When', lines: ['From 4 Aug 2026'] }),
        expect.objectContaining({
          label: 'Sources',
          lines: ['Sales stop from 4 August.', 'The customs office, by phone'],
        }),
        {
          label: 'Text',
          lines: ['Parcels are held at the border.'],
          changed: 'Your agent, 5 Aug 2026',
          unchecked: true,
        },
      ],
      unchecked: true,
      blocking: ['Add a source.'],
      url: 'https://footnote.example.com/context/new?draft=d-1',
    })
  })

  it("says the person's own changes are theirs, and a sent draft is sent", () => {
    const card = cardOf({
      status: 'sent',
      draft_id: 'd-1',
      fields: {
        summary: field('Stopped.', 'person'),
        window: field({ from: '2026-08-04', to: '2026-08-31' }, null),
      },
    })
    expect(card).toMatchObject({
      state: 'Sent for review',
      title: 'Untitled draft',
      unchecked: false,
      rows: [
        { label: 'Summary', changed: 'You, 5 Aug 2026', unchecked: false },
        { label: 'When', lines: ['4 Aug 2026 to 31 Aug 2026'], changed: null, unchecked: false },
      ],
    })
  })

  it('says why there is no draft to show', () => {
    expect(cardOf({ status: 'refused', message: 'No draft of yours has that draft_id.' })).toEqual({
      kind: 'refused',
      message: 'No draft of yours has that draft_id.',
    })
    expect(cardOf(undefined)).toEqual({ kind: 'refused', message: 'This draft could not be read.' })
  })
})
