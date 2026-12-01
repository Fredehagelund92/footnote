import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { stringify } from 'yaml'
import {
  batchFolder,
  batchSpans,
  readProofBatches,
  readQuestions,
} from '../../src/server/run-prove.ts'
import { proofDigest } from '../../src/server/modules/evals/index.ts'

/*
  The invented company's questions, open in dated batches (db/seed/prove-questions/): every batch
  in the repository fits the format, and the folder's rules hold. Whether a merged batch was
  edited is the CI guard's (scripts/check-proof-batches.ts).
*/

const dir = mkdtempSync(join(tmpdir(), 'footnote-prove-batches-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const question = (id: string) => ({
  id,
  as_of: '2026-10-23',
  question: `Why are orders in Norway close to nothing in October 2026 (${id})?`,
  reasons: ['itm_norway001'],
})
const batch = (...ids: string[]) =>
  stringify({ written_by: 'Written by a reader of the demo.', questions: ids.map(question) })
/** A folder of batch files, by name. */
const folder = (name: string, files: Record<string, string>) => {
  const path = join(dir, name)
  mkdirSync(path)
  for (const [file, text] of Object.entries(files)) writeFileSync(join(path, file), text)
  return path
}

describe("the invented company's batches", () => {
  it('fit the format, oldest first, and the first holds the 40 questions written first', async () => {
    const read = await readProofBatches(batchFolder)
    if (!('batches' in read)) throw new Error(read.problems.join('\n'))
    const names = read.batches.map((b) => b.name)
    expect(names).toEqual([...names].sort())
    const [first] = read.batches
    expect(first!.name).toBe('2026-11-30')
    expect(first!.questions).toHaveLength(40)
    expect(first!.questions.filter((q) => q.reasons.length === 0)).toHaveLength(10)
    // Who wrote them and what they saw, so a reader can weigh the batch.
    expect(first!.writtenBy).toMatch(/^Drafted by an agent .* tuned by people who knew the style/)
  })

  it('are what a run asks with no file, each batch with its digest', async () => {
    const read = await readQuestions(undefined)
    if (!('source' in read)) throw new Error(read.problems.join('\n'))
    expect(read.source.questions).toBe("the invented company's")
    const batches = await readProofBatches(batchFolder)
    if (!('batches' in batches)) throw new Error('unreadable')
    expect(read.source.batches).toEqual(await batchSpans(batches.batches))
    expect(read.source.batches![0]).toEqual({
      name: '2026-11-30',
      questions: 40,
      digest: await proofDigest(batches.batches[0]!.questions),
    })
  })
})

describe('a folder of batches', () => {
  it('is read oldest first, whatever order the files were made in', async () => {
    const path = folder('two', {
      '2027-02-01.yaml': batch('second-one'),
      '2026-12-10.yaml': batch('first-one', 'first-two'),
    })
    const read = await readQuestions(path)
    if (!('source' in read)) throw new Error(read.problems.join('\n'))
    expect(read.source.questions).toBe(path)
    expect(read.source.batches!.map((b) => [b.name, b.questions])).toEqual([
      ['2026-12-10', 2],
      ['2027-02-01', 1],
    ])
  })

  it('refuses a file not named by a day, a batch that does not fit, and an id used twice', async () => {
    const read = await readProofBatches(
      folder('broken', {
        'notes.md': 'Not a batch',
        '2026-02-30.yaml': batch('no-such-day'),
        '2026-12-01.yaml': stringify({ questions: [question('no-writer')] }),
        '2026-12-02.yaml': batch('twice'),
        '2026-12-03.yaml': batch('twice'),
      }),
    )
    expect(read).toEqual({
      problems: [
        '2026-02-30.yaml: name a batch by the day it was written, as YYYY-MM-DD.yaml',
        expect.stringMatching(/^2026-12-01\.yaml: written_by: /),
        'notes.md: name a batch by the day it was written, as YYYY-MM-DD.yaml',
      ],
    })
    expect(
      await readProofBatches(
        folder('again', { '2026-12-02.yaml': batch('twice'), '2026-12-03.yaml': batch('twice') }),
      ),
    ).toEqual({ problems: ['An earlier batch has the id of these questions already: twice'] })
    const empty = folder('empty', {})
    expect(await readProofBatches(empty)).toEqual({ problems: [`${empty} holds no batch`] })
  })

  it('holds no cap on all batches together, only on each', async () => {
    const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`)
    const path = folder('many', {
      '2026-12-01.yaml': batch(...ids('first-', 150)),
      '2026-12-02.yaml': batch(...ids('second-', 150)),
    })
    const read = await readQuestions(path)
    if (!('source' in read)) throw new Error(read.problems.join('\n'))
    expect(read.source.batches!.map((b) => b.questions)).toEqual([150, 150])
  })

  it('reads a plain file as it is, with no batches', async () => {
    const file = join(dir, 'mine.yaml')
    writeFileSync(file, stringify({ questions: [question('mine')] }))
    const read = await readQuestions(file)
    if (!('source' in read)) throw new Error(read.problems.join('\n'))
    expect(read.source).toMatchObject({ questions: file, batches: null })
  })
})
