import { readdirSync, statSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
  Nothing here is data. Every number comes from code and a seed (world.ts), so the folder holds
  no export someone pasted in.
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
})
