import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { batchFolder, batchProblems } from '../../scripts/check-proof-batches.ts'

/*
  The guard of the proof's dated batches: a change may add a batch, never edit, delete or move
  one that is on the base branch. Each rule is shown failing on its own, then the script is run on
  a real git history.
*/

const first = `${batchFolder}2026-11-30.yaml`

describe("the proof's dated batches", () => {
  it('pass a new batch, and changes elsewhere', () => {
    expect(
      batchProblems([
        { status: 'A', path: `${batchFolder}2027-01-15.yaml` },
        { status: 'M', path: 'src/server/run-prove.ts' },
        { status: 'D', path: 'db/seed/prove-questions.age' },
      ]),
    ).toEqual([])
  })

  it('fail a change to, a deletion of or a move of a batch on the base branch', () => {
    expect(batchProblems([{ status: 'M', path: first }])).toEqual([
      `It changes ${first}, a batch a run may have asked. Put a new question, or a correction, in a new batch.`,
    ])
    expect(batchProblems([{ status: 'D', path: first }])).toEqual([
      expect.stringMatching(/^It deletes db\/seed\/prove-questions\/2026-11-30\.yaml, /),
    ])
    expect(
      batchProblems([{ status: 'R100', from: first, path: `${batchFolder}2026-12-01.yaml` }]),
    ).toEqual([expect.stringMatching(/^It moves db\/seed\/prove-questions\/2026-11-30\.yaml, /)])
  })

  it('fail a new file there that is not named by a day', () => {
    for (const name of ['README.md', '2027-1-15.yaml', '2027-01-15.yml', 'next.yaml'])
      expect(batchProblems([{ status: 'A', path: `${batchFolder}${name}` }]), name).toEqual([
        `It adds ${batchFolder}${name}: name a batch by the day it was written, as ${batchFolder}YYYY-MM-DD.yaml.`,
      ])
  })
})

describe('the guard on a git history', () => {
  const root = mkdtempSync(join(tmpdir(), 'footnote-batch-guard-'))
  const script = fileURLToPath(new URL('../../scripts/check-proof-batches.ts', import.meta.url))
  afterAll(() => rmSync(root, { recursive: true, force: true }))
  const git = (...args: string[]) => {
    const run = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' })
    expect(run.status, run.stderr).toBe(0)
    return run.stdout.trim()
  }
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const commit = (message: string) => {
    git('add', '-A')
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', message)
    return git('rev-parse', 'HEAD')
  }
  const guard = (base: string, head: string) =>
    spawnSync(process.execPath, [script, base, head], { cwd: root, encoding: 'utf8' })

  it('passes a new batch and fails an edit of one already there', () => {
    git('init', '-q')
    write(first, 'questions: []\n')
    const base = commit('base')
    write(`${batchFolder}2027-01-15.yaml`, 'questions: []\n')
    const added = commit('a new batch')
    const passed = guard(base, added)
    expect(passed.status, passed.stderr).toBe(0)
    expect(passed.stdout).toMatch(/dated batches hold/)
    write(first, 'questions: [edited]\n')
    const edited = commit('an edit')
    const failed = guard(added, edited)
    expect(failed.status).toBe(1)
    expect(failed.stderr).toMatch(/refuse this change:\n- It changes db\/seed\/prove-questions\//)
  })
})
