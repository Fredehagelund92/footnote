import { afterEach, expect, it, vi } from 'vitest'
import type { Fact } from '@/model/items'

// What keeping a driver says when its writer is not an owner as the page read it: it waits for the
// owners, or the service published it at once, because they have come to own the domain since.

const world = vi.hoisted(() => ({
  answer: {},
  toasts: [] as { title: string; description?: string }[],
}))
vi.mock('@/lib/workspace', () => ({
  useMe: () => ({ name: 'Ines Duarte', role: 'Member', owns: [], admin: false }),
  useDomains: () => ({ area_sales: { id: 'area_sales', name: 'Sales', owners: ['Jon Abara'] } }),
}))
vi.mock('@/api/queries', () => ({ useWrite: () => () => Promise.resolve(world.answer) }))
vi.mock('@/lib/dock', () => ({ openDock: () => {} }))
vi.mock('@/lib/toast', () => ({
  toast: (title: string, { description }: { description?: string }) =>
    world.toasts.push({ title, ...(description ? { description } : {}) }),
}))

const { useSaveDriver } = await import('@/lib/driver-save')

afterEach(() => {
  world.toasts.length = 0
})

const fact: Fact = {
  id: 'new',
  title: 'Orders move with sessions',
  summary: 'More visits, more orders.',
  domain: 'area_sales',
  kind: 'driver',
  where: [],
  valid: {},
  when: '',
  status: 'Draft',
  checkedBy: '',
  checkedOn: '',
  source: '',
  quote: '',
  dontConclude: '',
}

it.each([
  [
    'waits for an owner',
    { id: 'p1', published: false },
    {
      title: 'Sent to Jon Abara, owner of Sales',
      description: 'It is published once an owner decides.',
    },
  ],
  [
    'was published at once',
    { id: 'itm_orders001', published: true },
    { title: 'Published', description: 'People read it on both metrics.' },
  ],
  [
    'was published at once with a new check date',
    { id: 'itm_orders001', published: true, checkDates: ['2027-01-06'] },
    {
      title: 'Published',
      description:
        'People read it on both metrics. Its check date had passed, so the next one is 6 Jan 2027.',
    },
  ],
])('says that a driver %s', async (_, answer, said) => {
  world.answer = answer
  const save = useSaveDriver()
  expect(await save(fact, { isNew: true })).toBe(answer.id)
  expect(world.toasts).toEqual([said])
})
