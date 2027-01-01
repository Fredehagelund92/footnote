import { expect, it } from 'vitest'
import { createHttpApi } from '@/api/http'
import type { Fact } from '@/model/items'

// A suggestion the service publishes at once, because its writer came to own the domain since the
// page was read, answers with the check date the publish moved, as every publish does (FR-135).

const fact: Fact = {
  id: 'new',
  title: 'Orders leave out test accounts',
  summary: 'Orders leave out the accounts our teams test with.',
  domain: 'area_sales',
  kind: 'note',
  where: [],
  scope: [],
  valid: { from: '2026-01-01' },
  when: '',
  status: 'Draft',
  checkedBy: '',
  checkedOn: '',
  source: 'https://wiki.example/orders',
  quote: 'Test accounts are left out',
  dontConclude: '',
}

it('passes on the new check date of a suggestion the service published at once', async () => {
  const answers: Record<string, unknown> = {
    '/api/v1/auth/session': {
      person: { id: 'p1', name: 'Ines', permissions: { roles: [] } },
      csrfToken: 'token',
    },
    '/api/v1/vocabulary': { families: [], metrics: [], dimensions: [] },
    '/api/v1/terms': { terms: [] },
    '/api/v1/catalogue': { today: '2026-10-08', terms: [], splits: [] },
    '/api/v1/items/publish': {
      published: true,
      itemId: 'itm_orders001',
      proposalId: '0193b7a0-0000-7000-8000-000000000001',
      edition: null,
      checkDate: '2027-01-06',
      undo: { token: 'decision:1', until: null },
    },
  }
  const fetch: typeof globalThis.fetch = (input, init) =>
    Promise.resolve(
      new Response(JSON.stringify(answers[new URL(new Request(input, init).url).pathname] ?? {}), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
  const api = createHttpApi({ baseUrl: 'https://footnote.example/api/v1', fetch })
  const sent = {
    title: fact.title,
    by: 'Ines',
    to: 'Jon',
    domain: fact.domain,
    at: 'just now',
  }
  expect(await api.sendSuggestion({ sent, fact })).toEqual({
    id: 'itm_orders001',
    published: true,
    checkDates: ['2027-01-06'],
  })
})
