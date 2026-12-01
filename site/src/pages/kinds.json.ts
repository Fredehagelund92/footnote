import { listJson } from '../../lib/lists.ts'

export const GET = () =>
  new Response(listJson('kinds.json'), { headers: { 'Content-Type': 'application/json' } })
