import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/*
  The guard of the proof's dated batches, run on every pull request (.github/workflows/ci.yml):
  `node scripts/check-proof-batches.ts <base> [<head>]`. The invented company's questions are
  open, one file for each batch in db/seed/prove-questions/, named by the day it was written. A
  run may have asked any batch on the base branch, and a batch changed after a run is no longer
  the batch that run reported, so a pull request fails when it:

  1. changes, deletes or moves a batch that is on the base branch;
  2. adds a file there that is not named by a day, as YYYY-MM-DD.yaml.

  A wrong question stays as it is, and a new batch says so. CI runs the base branch's copy of this
  script, so a pull request cannot loosen the guard that judges it. Whether a new batch fits the
  question format is the unit tests' (tests/server/prove-batches.test.ts). It needs only git and
  node: no install.
*/

export const batchFolder = 'db/seed/prove-questions/'

export type Change = { status: string; path: string; from?: string }

const named = /^\d{4}-\d{2}-\d{2}\.yaml$/

/** Every rule the change breaks, in words; none when it passes. */
export function batchProblems(changes: readonly Change[]): string[] {
  const problems: string[] = []
  for (const c of changes) {
    const from = c.from ?? c.path
    if (from.startsWith(batchFolder) && !c.status.startsWith('A'))
      problems.push(
        `It ${c.status.startsWith('D') ? 'deletes' : c.status.startsWith('M') ? 'changes' : 'moves'} ${from}, a batch a run may have asked. Put a new question, or a correction, in a new batch.`,
      )
    else if (c.path.startsWith(batchFolder) && !named.test(c.path.slice(batchFolder.length)))
      problems.push(
        `It adds ${c.path}: name a batch by the day it was written, as ${batchFolder}YYYY-MM-DD.yaml.`,
      )
  }
  return problems
}

/** What batchProblems reads, from git: the change from `base` to `head`. */
export function readChanges(base: string, head: string): Change[] {
  const run = spawnSync('git', ['diff', '--name-status', '-z', '-M', base, head], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })
  if (run.status !== 0) throw new Error(`git diff ${base} ${head} failed: ${run.stderr.trim()}`)
  // NUL-separated, so a path is never quoted or escaped, however it is spelt.
  const fields = run.stdout.split('\0')
  const changes: Change[] = []
  for (let i = 0; i < fields.length - 1;) {
    const status = fields[i++]!
    if (/^[RC]/.test(status)) changes.push({ status, from: fields[i++]!, path: fields[i++]! })
    else changes.push({ status, path: fields[i++]! })
  }
  return changes
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [base, head = 'HEAD'] = process.argv.slice(2)
  if (!base) {
    console.error('Usage: node scripts/check-proof-batches.ts <base> [<head>]')
    process.exitCode = 2
  } else {
    const problems = batchProblems(readChanges(base, head))
    if (problems.length) {
      console.error(`The proof's dated batches refuse this change:\n- ${problems.join('\n- ')}`)
      process.exitCode = 1
    } else console.log("The proof's dated batches hold: no batch on the base branch changed.")
  }
}
