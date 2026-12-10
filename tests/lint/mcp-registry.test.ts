import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
  The official MCP Registry lists Footnote from server.json (docs/releasing.md, "The MCP
  Registry"). It takes the service image as Footnote's only when the image carries the label
  io.modelcontextprotocol.server.name with the name server.json gives, letter for letter, and it
  refuses a description over 100 characters. Its version and image are checked with the others in
  tests/server/version.test.ts.
*/

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const server = JSON.parse(read('server.json')) as {
  name: string
  description: string
  repository: { url: string }
  packages: { registryType: string; transport: { type: string; url: string } }[]
}

/** The lines of one stage of the Dockerfile, from its FROM to the next. */
function stage(dockerfile: string, name: string) {
  const lines = dockerfile.split('\n')
  const start = lines.findIndex((line) => line.startsWith('FROM ') && line.endsWith(` AS ${name}`))
  const end = lines.findIndex((line, index) => index > start && line.startsWith('FROM '))
  return lines.slice(start, end === -1 ? undefined : end)
}

describe('the MCP Registry entry', () => {
  it("is the service image's own, by the label the registry reads", () => {
    const labels = stage(read('Dockerfile'), 'service').filter((line) =>
      line.startsWith('LABEL io.modelcontextprotocol.server.name='),
    )
    expect(labels).toEqual([`LABEL io.modelcontextprotocol.server.name="${server.name}"`])
  })

  it("is named for the repository's owner on GitHub, which is how the owner signs in to publish", () => {
    const owner = /^https:\/\/github\.com\/([^/]+)\/footnote$/.exec(server.repository.url)?.[1]
    expect(server.name).toBe(`io.github.${owner}/footnote`)
  })

  it('has a description the registry takes', () => {
    expect(server.description.length).toBeLessThanOrEqual(100)
  })

  it('is the service image, whose MCP server answers at /mcp on port 3000', () => {
    expect(server.packages).toMatchObject([
      {
        registryType: 'oci',
        transport: { type: 'streamable-http', url: 'http://localhost:3000/mcp' },
      },
    ])
  })
})
