import { listJson } from '../../lib/lists.ts'

export const GET = () =>
  new Response(listJson('tools.json'), { headers: { 'Content-Type': 'application/json' } })
