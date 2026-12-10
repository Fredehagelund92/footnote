import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
  The official MCP Registry lists Footnote from server.json (docs/releasing.md, "The MCP
  Registry"). It takes the service image as Footnote's only when the image carries the label
  io.modelcontextprotocol.server.name with the name server.json gives, letter for letter (the CI
  docker job reads it off the built image), and it refuses a description over 100 characters. Its
  version and image are checked with the others in tests/server/version.test.ts.
*/

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const server = JSON.parse(read('server.json')) as {
  name: string
  description: string
  repository: { url: string }
  packages: { registryType: string; transport: { type: string; url: string } }[]
}

describe('the MCP Registry entry', () => {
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
