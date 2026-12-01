import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { run } from '../../src/cli/commands.ts'
import {
  capRefusal,
  proveFlags,
  proveUsage,
  readProofFile,
  reviewFlags,
  saidYes,
} from '../../src/server/run-prove.ts'

/*
  `footnote prove` without a database or a model: its options, the cap and the yes a real run
  needs before any call, the question file, and the command-line tool handing the command on.
  tests/server/prove-batches.test.ts reads the dated batches, and tests/integration/prove.test.ts
  runs it on a database.
*/

const dir = mkdtempSync(join(tmpdir(), 'footnote-prove-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('the options', () => {
  it('asks three tries on the scripted model unless told otherwise', () => {
    expect(proveFlags([])).toEqual({ tries: 3, real: false, cap: null, detail: false })
    expect(
      proveFlags(['--questions', 'mine.yaml', '--tries', '1', '--real', '--cap', '25']),
    ).toEqual({ tries: 1, real: true, cap: 25_000_000, detail: false, questions: 'mine.yaml' })
    // The interval, p and kappa only when asked for.
    expect(proveFlags(['--detail'])).toMatchObject({ detail: true })
    expect(proveFlags(['--cap', '0.5'])).toMatchObject({ cap: 500_000 })
    expect(proveFlags(['--keep', 'answers.yaml'])).toMatchObject({ keep: 'answers.yaml' })
  })

  it('refuses tries and caps that are not numbers it can use, and options it does not have', () => {
    for (const args of [
      ['--tries', '0'],
      ['--tries', '2.5'],
      ['--tries', '11'],
      ['--cap', '-1'],
      ['--cap', 'lots'],
      ['--cap', 'Infinity'],
      ['--cap', '1e30'],
      ['--cap', '10001'],
      ['--keep', ''],
      ['--yes'],
      ['extra'],
    ])
      expect(proveFlags(args), args.join(' ')).toBeNull()
  })

  it('checks the judge on kept answers: a second judge, or a hand check out and back', () => {
    expect(reviewFlags('second-judge', ['--answers', 'a.yaml'])).toEqual({
      answers: 'a.yaml',
      real: false,
      cap: null,
      detail: false,
    })
    expect(
      reviewFlags('second-judge', [
        '--answers',
        'a.yaml',
        '--judge',
        'openai:gpt-5.5',
        '--real',
        '--cap',
        '2',
        '--run',
        'r1',
      ]),
    ).toEqual({
      answers: 'a.yaml',
      judge: 'openai:gpt-5.5',
      real: true,
      cap: 2_000_000,
      detail: false,
      run: 'r1',
    })
    expect(reviewFlags('hand-check', ['--answers', 'a.yaml', '--out', 'sheet.yaml'])).toEqual({
      answers: 'a.yaml',
      real: false,
      cap: null,
      detail: false,
      out: 'sheet.yaml',
    })
    expect(
      reviewFlags('hand-check', ['--answers', 'a.yaml', '--marks', 's.yaml', '--detail']),
    ).toMatchObject({
      detail: true,
    })
    for (const [command, args] of [
      ['second-judge', []],
      ['second-judge', ['--answers', 'a.yaml', '--out', 'sheet.yaml']],
      ['second-judge', ['--answers', 'a.yaml', '--cap', 'lots']],
      ['hand-check', ['--answers', 'a.yaml']],
      ['hand-check', ['--answers', 'a.yaml', '--out', 's.yaml', '--marks', 's.yaml']],
      ['hand-check', ['--answers', 'a.yaml', '--out', 's.yaml', '--real']],
    ] as const)
      expect(reviewFlags(command, args), `${command} ${args.join(' ')}`).toBeNull()
  })
})

describe('a real run', () => {
  it('needs a cap at or above the estimate, and says the cap that would do', () => {
    expect(capRefusal(7_400_000, 25_000_000)).toBeNull()
    expect(capRefusal(7_400_000, 7_400_000)).toBeNull()
    expect(capRefusal(7_400_000, 5_000_000)).toBe(
      'Estimated cost: USD 7.40. Run again with --cap 7.40 or more.',
    )
    expect(capRefusal(7_400_000, null)).toBe(
      'Estimated cost: USD 7.40. Run again with --cap 7.40 or more.',
    )
  })

  it('goes on only after a yes', () => {
    for (const answer of ['yes', 'Y', ' y\n', 'YES']) expect(saidYes(answer), answer).toBe(true)
    for (const answer of ['', 'no', 'yess', 'sure', 'y es'])
      expect(saidYes(answer), answer).toBe(false)
  })
})

describe('the question file', () => {
  it('reads the template, and names where a file fails the format', async () => {
    const template = fileURLToPath(
      new URL('../../docs/templates/prove-questions.yaml', import.meta.url),
    )
    const read = await readProofFile(template)
    if (!('questions' in read)) throw new Error(read.problems.join('; '))
    expect(read.questions.map((q) => q.id)).toEqual([
      'orders-netherlands-july',
      'orders-united-kingdom-october',
      'orders-france-may',
      'orders-spain-october',
    ])
    const broken = join(dir, 'broken.yaml')
    writeFileSync(broken, 'questions:\n  - id: x\n')
    const unfit = await readProofFile(broken)
    expect(
      'problems' in unfit && unfit.problems.some((p) => p.startsWith('questions.0.id: ')),
    ).toBe(true)
    const missing = join(dir, 'none.yaml')
    expect(await readProofFile(missing)).toEqual({
      problems: [`Cannot read ${missing}: ENOENT`],
    })
    const notYaml = join(dir, 'tabs.yaml')
    writeFileSync(notYaml, 'questions: [\n')
    expect(await readProofFile(notYaml)).toEqual({
      problems: [`${notYaml} is neither YAML nor JSON`],
    })
  })
})

describe('the command-line tool', () => {
  const io = () => {
    const out = { stdout: '', stderr: '' }
    return {
      out,
      io: {
        stdout: (text: string) => void (out.stdout += text),
        stderr: (text: string) => void (out.stderr += text),
        env: { ...process.env },
      },
    }
  }

  it('hands prove and its own options on to the command', { timeout: 60_000 }, async () => {
    const refused = io()
    expect(await run(['prove', '--tries', 'many'], refused.io)).toBe(2)
    expect(refused.out.stderr.trim()).toBe(proveUsage)
    const review = io()
    expect(await run(['prove', 'hand-check', '--answers', 'a.yaml'], review.io)).toBe(2)
    expect(review.out.stderr.trim()).toBe(proveUsage)
    // Checking the judge needs kept answers first, and says how to keep them.
    const none = io()
    const missing = join(dir, 'none-answers.yaml')
    expect(
      await run(['prove', 'second-judge', '--answers', missing], { ...none.io, env: {} }),
    ).toBe(1)
    expect(none.out.stderr.trim()).toBe(
      `No answers are kept in ${missing}. Run the proof with --keep ${missing} first.`,
    )
    const broken = join(dir, 'broken-cli.yaml')
    writeFileSync(broken, 'questions: []\n')
    const unfit = io()
    expect(await run(['prove', '--questions', broken], unfit.io)).toBe(1)
    expect(unfit.out.stderr).toMatch(/does not fit the question format:\n {2}questions: /)
  })

  it('lists prove in its help', async () => {
    const help = io()
    expect(await run(['--help'], help.io)).toBe(0)
    expect(help.out.stdout).toMatch(/^ {2}prove {15}Ask the same questions three ways/m)
  })
})
