import { readSettings } from '../../lib/settings.ts'
import { robotsTxt } from '../../lib/robots.ts'

export const GET = () =>
  new Response(robotsTxt(readSettings(process.env)), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
