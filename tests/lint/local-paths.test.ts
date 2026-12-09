import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
  No file says where its author's machine keeps things: a home directory of a real user, a
  worktree pool, a folder of notes outside the repository. A path in a document or a test is
  repo-relative, or a placeholder such as /Users/you, or it is left out. Names that are only
  examples (you, me, a, ana) pass. This fails on the rest in any file git tracks, or would track,
  outside the written-by-a-tool records below. It is shown failing, then run on the repository.
*/

const root = fileURLToPath(new URL('../../', import.meta.url))

const examples = '(?:you|me|a|ana|user|name|example)\\b'
const patterns: readonly { why: string; pattern: RegExp }[] = [
  {
    why: 'a home directory',
    pattern: new RegExp(`/(?:Users|home)/(?!${examples})[A-Za-z][\\w.-]*`),
  },
  { why: 'a Windows home directory', pattern: /[A-Za-z]:\\Users\\/ },
  { why: 'a home directory written with a tilde', pattern: /~\/(?:Documents|Desktop|Downloads)\b/ },
  { why: 'a worktree pool', pattern: /\.treehouse\b/ },
  { why: 'a folder of notes outside the repository', pattern: /\bdata\/footnote-[a-z-]+/ },
  { why: 'a scratch folder of a session', pattern: /\/private\/tmp\/|\/var\/folders\// },
  { why: 'the supervising tool', pattern: /\bfirstmate\b/i },
]

/** The records written by a tool from the commits, never by hand. */
const generated: readonly string[] = ['CHANGELOG.md', 'package-lock.json']

/** Where a machine-specific path appears in one file: its path, then each line that says it. */
function localPaths(path: string, text: string): string[] {
  if (generated.includes(path) || path === 'tests/lint/local-paths.test.ts') return []
  const found: string[] = []
  text.split('\n').forEach((line, i) => {
    const hit = patterns.find(({ pattern }) => pattern.test(line))
    if (hit) found.push(`${path}:${i + 1}: ${hit.why}`)
  })
  return found
}

/** Every file git tracks or would track, with its text; a binary file is skipped. */
function repositoryFiles(): { path: string; text: string }[] {
  const listed = spawnSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: root, encoding: 'utf8' },
  )
  if (listed.status !== 0) throw new Error(`git ls-files failed: ${listed.stderr}`)
  return [...new Set(listed.stdout.split('\0').filter(Boolean))]
    .filter((path) => existsSync(`${root}${path}`))
    .map((path) => {
      const text = readFileSync(`${root}${path}`, 'utf8')
      return { path, text: text.includes('\0') ? '' : text }
    })
}

describe('local paths', () => {
  it('fails on a path of a real machine', () => {
    expect(localPaths('docs/a.md', 'Open /Users/frederik/work/footnote.')).toEqual([
      'docs/a.md:1: a home directory',
    ])
    expect(localPaths('docs/a.md', 'cd /home/jon/footnote')).toHaveLength(1)
    expect(localPaths('docs/a.md', 'C:\\Users\\jon\\footnote')).toHaveLength(1)
    expect(localPaths('docs/a.md', 'see ~/Documents/notes')).toHaveLength(1)
    expect(localPaths('src/a.ts', '// notes in data/footnote-some-scout, section 2')).toHaveLength(
      1,
    )
    expect(localPaths('src/a.ts', 'in /private/tmp/claude-502/x')).toHaveLength(1)
  })

  it('passes placeholders, repo-relative paths and the generated records', () => {
    expect(localPaths('docs/a.md', 'for /Users/you/work and /home/me/.config')).toEqual([])
    expect(localPaths('docs/a.md', 'run tests/figures/stdio.ts from the repository root')).toEqual(
      [],
    )
    expect(localPaths('CHANGELOG.md', 'notes in /Users/frederik/x')).toEqual([])
  })

  it('appears nowhere in the repository', () => {
    const found = repositoryFiles().flatMap(({ path, text }) => localPaths(path, text))
    expect(found).toEqual([])
  })
})
