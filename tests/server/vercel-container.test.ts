import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
  The service image on Vercel (deploy/vercel-container/README.md) copies the service's stages of
  the Dockerfile and the headers and paths of vercel.json, because Vercel cannot pick a stage. These
  fail when a copy drifts from what it copies.
*/

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

/** The instructions from the `service-deps` stage to the end of `service`, without comments. */
function serviceStages(dockerfile: string): string[] {
  const lines = dockerfile
    .replace(/\\\n/g, ' ')
    .split('\n')
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .filter((line) => line && !line.startsWith('#'))
  const start = lines.findIndex((line) => line.endsWith(' AS service-deps'))
  const service = lines.findIndex((line) => line.endsWith(' AS service'))
  if (start === -1 || service < start) throw new Error('no service-deps and service stages')
  const end = lines.findIndex((line, index) => index > service && line.startsWith('FROM '))
  return lines.slice(start, end === -1 ? undefined : end)
}

type Rewrite = { source: string; destination: string | { service: string } }
type VercelConfig = { regions: string[]; rewrites: Rewrite[]; headers: unknown[] }

const config = (path: string) => JSON.parse(read(path)) as VercelConfig

/** The paths sent to the service: to the function on the demo, to the image here. */
const apiPaths = ({ rewrites }: VercelConfig) =>
  rewrites
    .filter(({ destination }) =>
      typeof destination === 'string'
        ? destination === '/api/footnote'
        : destination.service === 'api',
    )
    .map((rewrite) => rewrite.source)

describe('the service image on Vercel', () => {
  const dockerfile = serviceStages(read('Dockerfile'))
  const vercelDockerfile = serviceStages(read('deploy/vercel-container/Dockerfile.vercel'))

  it("builds the Dockerfile's service stages unchanged, but for the start script and the command", () => {
    const own = (line: string) =>
      line.startsWith('HEALTHCHECK ') || line.startsWith('CMD ') || line.includes('footnote-start')
    expect(vercelDockerfile.filter((line) => !own(line))).toEqual(
      dockerfile.filter((line) => !own(line)),
    )
    expect(vercelDockerfile).toContain(
      'COPY --chmod=0755 footnote-start.sh /usr/local/bin/footnote-start',
    )
    expect(vercelDockerfile.at(-1)).toBe('CMD ["footnote-start"]')
  })

  it("sends the service's paths to the image and keeps the repository's headers", () => {
    const live = config('vercel.json')
    const container = config('deploy/vercel-container/vercel.json')
    expect(apiPaths(container)).toEqual(apiPaths(live))
    expect(container.headers).toEqual(live.headers)
    expect(container.regions).toEqual(live.regions)
  })
})
