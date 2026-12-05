import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SERVER_NAME } from './server.ts'

/*
  Nothing here is data, and nothing that ships reaches here. Every number comes from code and a
  seed (world.ts), so the folder holds no export someone pasted in. The service image copies src,
  db and docs/help, the Vercel function bundles src, and the site builds on its own: none of them
  names this folder or the server. The lint rule (eslint.boundaries.js) refuses an import from
  src, db and api; this covers the site and the help pages too, which the lint does not read.
*/

const root = fileURLToPath(new URL('../../', import.meta.url))
const here = fileURLToPath(new URL('./', import.meta.url))
const dataFiles = new Set([
  '.csv',
  '.tsv',
  '.parquet',
  '.duckdb',
  '.sqlite',
  '.db',
  '.xlsx',
  '.arrow',
])
const skip = new Set(['node_modules', 'dist', '.astro', '.vercel'])

function files(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (skip.has(entry.name)) return []
    const path = join(folder, entry.name)
    return entry.isDirectory() ? files(path) : [path]
  })
}

describe('tests/figures', () => {
  it('holds no data file', () => {
    const found = files(here).filter(
      (file) =>
        dataFiles.has(extname(file).toLowerCase()) ||
        (extname(file) === '.json' && statSync(file).size > 2048),
    )
    expect(found.map((file) => relative(root, file))).toEqual([])
  })

  it('is named by nothing that ships', () => {
    const shipped = ['src', 'db', 'api', 'site', 'docs/help'].flatMap((folder) =>
      files(join(root, folder)).filter((file) =>
        /\.(ts|tsx|js|mjs|astro|md|mdx|ya?ml)$/.test(file),
      ),
    )
    expect(shipped.length).toBeGreaterThan(100)
    const naming = shipped.filter((file) => {
      const text = readFileSync(file, 'utf8')
      return text.includes('tests/figures') || text.includes(SERVER_NAME)
    })
    expect(naming.map((file) => relative(root, file))).toEqual([])
  })
})
