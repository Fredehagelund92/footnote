import { listJson } from '../../lib/lists.ts'

export const GET = () =>
  new Response(listJson('glossary.json'), { headers: { 'Content-Type': 'application/json' } })
