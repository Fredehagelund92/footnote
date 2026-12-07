import { afterEach, expect, it, vi } from 'vitest'
import { createHttpApi } from '@/api/http'

// The vocabulary carries only the values context names, as of its read (the big values scout,
// way A). A draft that writing help or the person's agent saved since can name a value the words
// had no name for: reading the draft asks for the words again, once, and names the value as people
// read it, never by its key's id. A draft that names only known values reads nothing more.

const DRAFT = '0193b7a0-0000-7000-8000-000000000001'

afterEach(() => vi.useRealTimers())
/** A minute on: a read shared by the reads of one moment is asked again. */
const later = () => vi.setSystemTime(Date.now() + 60_000)

it('reads the words again for a value a draft names that they had no name for, once', async () => {
  const reads: string[] = []
  const vocabulary = (values: { id: string; name: string }[]) => ({
    families: [],
    metrics: [{ id: 'orders', name: 'Orders', group: '' }],
    dimensions: [
      {
        id: 'campaign',
        name: 'Campaign',
        count: 2400,
        values: values.map((v) => ({ ...v, aliases: [] })),
      },
    ],
  })
  let named: { id: string; name: string }[] = []
  let scope: { dimension: string; value: string }[] = []
  const proposal = () => ({
    id: DRAFT,
    subject: 'item',
    state: 'draft',
    proposerId: 'p1',
    title: 'Black Friday mail went out late',
    areaId: 'area_sales',
    revision: 1,
    fieldStamps: {},
    provenance: null,
    draft: {
      title: 'Black Friday mail went out late',
      scope: { metrics: [], dimensions: [], dimensionValues: scope },
    },
  })
  const fetch: typeof globalThis.fetch = (input, init) => {
    const request = new Request(input, init)
    const path = new URL(request.url).pathname
    if (request.method === 'GET') reads.push(path)
    const answers: Record<string, unknown> = {
      '/api/v1/auth/session': {
        person: { id: 'p1', name: 'Ines', permissions: { roles: [] } },
        csrfToken: 'token',
      },
      '/api/v1/vocabulary': vocabulary(named),
      '/api/v1/terms': { terms: [] },
      '/api/v1/catalogue': { today: '2026-12-06', terms: [], splits: [] },
      [`/api/v1/proposals/${DRAFT}`]: proposal(),
    }
    return Promise.resolve(
      new Response(JSON.stringify(answers[path] ?? {}), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
  }
  vi.useFakeTimers({ toFake: ['Date'] })
  const api = createHttpApi({ baseUrl: 'https://footnote.example/api/v1', fetch })
  const wordsRead = () => reads.filter((path) => path === '/api/v1/vocabulary').length

  // The words are read before writing help named the campaign in the draft, which the service
  // then names, since the person's draft applies to it.
  later()
  await api.draftNow({ id: DRAFT })
  expect(wordsRead()).toBe(1)
  named = [{ id: 'norway_black_friday_2025_email', name: 'Norway Black Friday 2025 Email' }]
  scope = [{ dimension: 'dim:campaign', value: 'val:campaign/norway_black_friday_2025_email' }]
  later()
  const draft = await api.draftNow({ id: DRAFT })
  expect(draft?.scope?.map((t) => t.name)).toEqual(['Norway Black Friday 2025 Email'])
  expect(wordsRead()).toBe(2)
  // Known now: nothing more is read.
  later()
  await api.draftNow({ id: DRAFT })
  expect(wordsRead()).toBe(2)
  // A value the service names in no read (closed since) is asked for once, not on every read.
  scope = [{ dimension: 'dim:campaign', value: 'val:campaign/gone' }]
  later()
  await api.draftNow({ id: DRAFT })
  later()
  await api.draftNow({ id: DRAFT })
  expect(wordsRead()).toBe(3)
})
