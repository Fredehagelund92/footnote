import { listJson } from '../../lib/lists.ts'

export const GET = () =>
  new Response(listJson('answer-states.json'), { headers: { 'Content-Type': 'application/json' } })
