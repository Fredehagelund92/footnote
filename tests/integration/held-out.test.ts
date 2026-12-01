import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { armor, Encrypter, generateIdentity, identityToRecipient } from 'age-encryption'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stringify } from 'yaml'
import { loadGoldenSet } from '../../db/seed/golden-set.ts'
import {
  formatHeldOut,
  parseKeptProof,
  readKeptProof,
  writeKeptProof,
  seal,
  sealKeptProof,
  sealProof,
  unseal,
} from '../../db/seed/held-out.ts'
import { heldOutArea, planHeldOutArea, sealedProofSource } from '../../db/seed/held-out-runs.ts'
import { systemClock } from '../../src/server/clock.ts'
import { createModelPort } from '../../src/server/modules/models/index.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import { apiDatabase, testDatabase } from './support.ts'

/*
  Held-out runs (FR-525) through the real runners and database, with the scripted mock model and a
  throwaway key made here. The eval area run counts its cases by type and keeps none of their
  words: no answer, verdict, cell or transcript, ids that say nothing, and no line of output.
*/

const { client, url } = testDatabase({ seeded: true })
const database = apiDatabase(url)
const dir = mkdtempSync(join(tmpdir(), 'footnote-held-out-run-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const canary = 'CANARY9C2E'
const golden = loadGoldenSet()
// Agent cases of one area, made held out, with the canary in every text: one the eval runner
// asks, and a conversation, which the test question format cannot hold, so it is skipped.
const area = 'area_commercial'
const marked = (id: string, from: string) => {
  const c = golden.cases.find((g) => g.id === from)!
  return {
    ...c,
    id,
    area,
    split: 'held_out' as const,
    wordings: c.wordings.map((w) => ({ ...w, text: `${w.text} ${canary}` })),
    answer: { ...c.answer, caveat: `${c.answer.caveat ?? 'No caveat'} ${canary}` },
    rubrics: [...c.rubrics, `Says "${canary}"`],
    source: `${c.source} ${canary}`,
    notes: canary,
    ...(c.turns ? { turns: c.turns.map((t) => ({ ...t, text: `${t.text} ${canary}` })) } : {}),
  }
}
const agentCases = [
  marked('test-held-out-area', 'gs-baseline-orders-united-kingdom'),
  marked('test-held-out-talk', 'gs-conversation-orders-and-spain'),
]
// Proof questions about notes of the demo library, with the canary in their words.
const proofQuestions = [
  {
    id: 'orders-united-kingdom-october',
    as_of: '2026-10-23',
    question: `Why are United Kingdom orders higher than usual from 5 to 11 October 2026? ${canary}`,
    reasons: ['itm_7wqlcaps'],
    wrong: ['itm_kqxeychp'],
  },
  {
    id: 'orders-france-may',
    as_of: '2026-06-30',
    question: `Why were some orders in France booked twice from 12 to 18 May 2026? ${canary}`,
    reasons: ['itm_spe2w9kh'],
    wrong: ['itm_v54xt0c3'],
  },
]
let areaFile: string
let proofFile: string
let env: NodeJS.ProcessEnv

beforeAll(async () => {
  const identity = await generateIdentity()
  env = { FOOTNOTE_HELDOUT_KEY: identity }
  areaFile = join(dir, 'golden-held-out-area.age')
  writeFileSync(areaFile, await seal(stringify({ cases: agentCases }), identity))
  proofFile = join(dir, 'prove-questions.age')
  writeFileSync(proofFile, await sealProof(stringify({ questions: proofQuestions }), identity))
})

/** Every row of every table of the database, as text. */
async function everyRow(): Promise<string> {
  const tables = await client.query<{ name: string }>(
    `select format('%I.%I', table_schema, table_name) as name from information_schema.tables
      where table_schema not in ('pg_catalog','information_schema') and table_type='BASE TABLE'`,
  )
  const texts: string[] = []
  for (const { name } of tables.rows) {
    const rows = await client.query<{ t: string | null }>(
      `select string_agg(x::text, ' ') as t from ${name} x`,
    )
    texts.push(rows.rows[0]?.t ?? '')
  }
  return texts.join('\n')
}

it('runs the held-out cases of an area through the eval runner, counts them and keeps none of their words', async () => {
  const deps = { port: createModelPort({ mode: 'mock' }), clock: systemClock('2026-10-08') }
  expect(await planHeldOutArea(database, deps, area, env, areaFile)).toMatchObject({
    ran: true,
    cases: 2,
    runnable: 1,
  })
  const run = await heldOutArea(
    database,
    deps,
    { area, person: null, ceilingMicros: null, signal: new AbortController().signal },
    env,
    areaFile,
  )
  expect(run.ran).toBe(true)
  if (!run.ran) return
  // The baseline case ran (its planted rubric fails it); the conversation was skipped.
  expect(run.counts).toMatchObject({ passed: 0, failed: 1, skipped: 1 })
  expect(Object.keys(run.counts.byType).sort()).toEqual(['baseline', 'conversation'])
  expect(run.state).toBe('finished')
  expect(run.judging.judged).toBeGreaterThan(0)
  const line = formatHeldOut(`area cases (${area})`, run)
  expect(line).toBe(
    `Held-out area cases (${area}): 0 passed, 1 failed, 1 skipped of 2 (baseline 0 passed, 1 failed; conversation 0 passed, 0 failed, 1 skipped).`,
  )
  const [record] = (
    await client.query<{ kind: string; area_id: string | null; cells: number }>(
      `select kind::text,area_id,(select count(*)::int from eval_cells where run_id=r.id) as cells
         from eval_runs r where id=$1`,
      [run.runId],
    )
  ).rows
  expect(record).toEqual({ kind: 'held_out', area_id: null, cells: 0 })
  const rows = await everyRow()
  for (const word of [canary, 'test-held-out-area', 'test-held-out-talk'])
    expect(rows).not.toContain(word)
})

it('asks the sealed proof questions three ways and gives back counts and a digest only', async () => {
  const deps = { port: createModelPort({ mode: 'mock' }), clock: systemClock('2026-11-25') }
  expect(await sealedProofSource({}, proofFile)).toMatchObject({ ran: false })
  const keptFile = join(dir, 'prove-answers.age')
  const opened = await sealedProofSource(env, proofFile, {
    file: keptFile,
    shown: 'prove-answers.age',
  })
  expect(opened.ran).toBe(true)
  if (!opened.ran) return
  const { source } = opened
  expect(source).toMatchObject({
    sealed: true,
    questions: "the invented company's, sealed",
    keeps: 'prove-answers.age',
  })
  const plan = await source.plan(database, deps, 1)
  expect(plan).toMatchObject({ questions: 2, nothing: 0, tries: 1, answers: 6, unserved: [] })
  expect(plan.digest).toMatch(/^[0-9a-f]{16}$/)
  const run = await source.run(database, deps, {
    tries: 1,
    about: "Items: the invented company. Questions: the invented company's, sealed.",
    person: null,
    ceilingMicros: null,
    signal: new AbortController().signal,
    logger: createLogger({ level: 'silent' }),
  })
  expect(run.state).toBe('finished')
  expect(run.results.map((r) => r.arm)).toEqual(['none', 'file', 'footnote'])
  expect(run.results.every((r) => r.tries.length === 1)).toBe(true)
  // The answers went to the sealed file, and the command got their count alone.
  expect(run).toMatchObject({ kept: null, keptAnswers: 6 })
  const sealedText = readFileSync(keptFile, 'utf8')
  expect(sealedText).toMatch(/^-----BEGIN AGE ENCRYPTED FILE-----/)
  const [kept] = parseKeptProof(await unseal(sealedText, env.FOOTNOTE_HELDOUT_KEY!)).runs
  expect(kept).toMatchObject({ run: run.runId, digest: plan.digest, tries: 1, state: 'finished' })
  expect(kept!.questions.map((q) => q.id)).toEqual([
    'orders-united-kingdom-october',
    'orders-france-may',
  ])
  // Each question three ways, in the order planned, each with the judge's grade of every check.
  expect(kept!.answers.map((a) => `${a.question} ${a.arm} ${a.try}`)).toEqual([
    'orders-united-kingdom-october none 1',
    'orders-united-kingdom-october file 1',
    'orders-united-kingdom-october footnote 1',
    'orders-france-may none 1',
    'orders-france-may file 1',
    'orders-france-may footnote 1',
  ])
  for (const answer of kept!.answers) {
    expect(answer.answer.length).toBeGreaterThan(0)
    expect(answer.grades).toHaveLength(
      kept!.questions.find((q) => q.id === answer.question)!.checks.length,
    )
  }
  const [record] = (
    await client.query<{ kind: string; cells: number }>(
      `select kind::text,(select count(*)::int from eval_cells where run_id=r.id) as cells
         from eval_runs r where id=$1`,
      [run.runId],
    )
  ).rows
  expect(record).toEqual({ kind: 'proof', cells: 0 })
  const rows = await everyRow()
  for (const word of [canary, 'orders-united-kingdom-october', 'orders-france-may'])
    expect(rows).not.toContain(word)
})

it('stops before any model is asked when the kept answers file does not open with the key', async () => {
  const wrongKey = await generateIdentity()
  const other = join(dir, 'other-key-answers.age')
  writeFileSync(other, await sealKeptProof('runs: []\n', wrongKey))
  const malformed = join(dir, 'malformed-answers.age')
  const encrypter = new Encrypter()
  encrypter.addRecipient(await identityToRecipient(env.FOOTNOTE_HELDOUT_KEY!))
  writeFileSync(malformed, armor.encode(await encrypter.encrypt('runs: 3\n')))
  for (const file of [other, malformed])
    await expect(
      sealedProofSource(env, proofFile, { file, shown: 'prove-answers.age' }),
    ).rejects.toMatchObject({ name: 'HeldOutError' })
})

it("prints the proof's table from the key holder's command (npm run held-out -- prove)", () => {
  const ran = spawnSync(
    process.execPath,
    [
      'scripts/held-out.ts',
      'prove',
      '--tries',
      '1',
      '--file',
      proofFile,
      '--keep',
      join(dir, 'cli-answers.age'),
    ],
    {
      encoding: 'utf8',
      env: {
        ...withoutKey(),
        ...env,
        DATABASE_URL: url,
        FOOTNOTE_FIXED_TODAY: '2026-11-25',
        LOG_LEVEL: 'silent',
      },
      timeout: 240_000,
    },
  )
  expect(ran.stderr).toBe('')
  expect(ran.status).toBe(0)
  expect(ran.stdout).toMatch(
    /^2 questions about a period and a dimension value, asked three ways, 1 try each: 6 answers\.$/m,
  )
  expect(ran.stdout).toMatch(
    /^Questions: the invented company's, sealed \(digest [0-9a-f]{16}\)\.$/m,
  )
  expect(ran.stdout).toMatch(/^No context +\d of 2 +- +-$/m)
  expect(ran.stdout).toMatch(/^Footnote +\d of 2 +\d of 2 +-$/m)
  // A scripted run keeps its answers only where --keep says, and says where.
  expect(ran.stdout).toMatch(
    /^Answers: each answer and the judge's grades are kept, sealed with the questions' key, in .*cli-answers\.age\.$/m,
  )
  expect(ran.stdout).toMatch(
    /^Kept 6 answers and the judge's grades, sealed, in .*cli-answers\.age\.$/m,
  )
  expect(readFileSync(join(dir, 'cli-answers.age'), 'utf8')).not.toContain(canary)
  for (const word of [canary, 'orders-united-kingdom-october', 'itm_'])
    expect(ran.stdout).not.toContain(word)
}, 300_000)

it('grades the kept answers with a second judge and checks both against a hand check, at no cost', () => {
  const kept = join(dir, 'cli-answers.age')
  const run = (args: string[]) =>
    spawnSync(process.execPath, ['scripts/held-out.ts', ...args], {
      encoding: 'utf8',
      env: {
        ...withoutKey(),
        ...env,
        DATABASE_URL: url,
        FOOTNOTE_FIXED_TODAY: '2026-11-25',
        LOG_LEVEL: 'silent',
      },
      timeout: 240_000,
    })
  const judged = run(['second-judge', '--keep', kept])
  expect(judged.stderr).toBe('')
  expect(judged.status).toBe(0)
  expect(judged.stdout).toMatch(
    /^Second judge: mock\/scripted-judge, on 6 kept answers of proof run /m,
  )
  expect(judged.stdout).toMatch(/^Scripted judge: no AI model is called and nothing is spent\./m)
  // The scripted judges grade by the same rules, so they agree on every answer.
  expect(judged.stdout).toMatch(
    /^The first judge and the second give the same score to 6 of 6 answers \(100%\), and the same grade to \d+ of \d+ checks \(100%\)\.$/m,
  )
  expect(judged.stdout).toContain('Spent: $0.00.')

  // The sheet goes outside the repository, with every answer (fewer than ten), and no grade.
  const sheet = join(dir, 'hand-check.yml')
  const inside = run(['hand-check', '--keep', kept, '--file', proofFile, '--out', 'hand-check.yml'])
  expect(inside.status).toBe(1)
  expect(inside.stderr).toMatch(/is inside a repository/)
  const wrote = run(['hand-check', '--keep', kept, '--file', proofFile, '--out', sheet])
  expect(wrote.stderr).toBe('')
  expect(wrote.stdout).toMatch(
    /^Wrote 6 answers to grade by hand to .*hand-check\.yml \(readable by you only\): 0 where the two judges differ, and 6 at random\.$/m,
  )
  // A sheet is only ever a new file, readable by its owner alone.
  expect(statSync(sheet).mode & 0o777).toBe(0o600)
  const again = run(['hand-check', '--keep', kept, '--file', proofFile, '--out', sheet])
  expect(again.status).toBe(1)
  expect(again.stderr).toMatch(/hand-check\.yml already exists\. Give a new file/)
  const text = readFileSync(sheet, 'utf8')
  expect(text).toContain(canary)
  expect(text).not.toMatch(/Scripted judge|grades:/)
  for (const output of [judged.stdout, wrote.stdout]) expect(output).not.toContain(canary)

  // The owner says no to every check: each judge agrees where it said no too.
  writeFileSync(sheet, text.replaceAll('owner: null', 'owner: no'))
  const marked = run(['hand-check', '--keep', kept, '--marks', sheet])
  expect(marked.stderr).toBe('')
  expect(marked.stdout).toMatch(/^Kept your grades of 6 answers, sealed, in .*cli-answers\.age\.$/m)
  expect(marked.stdout).toMatch(/^The first judge and you give the same score to \d of 6 answers/m)
  expect(marked.stdout).toMatch(/^The second judge and you give the same score to \d of 6 answers/m)
  writeFileSync(sheet, text.replace('owner: null', 'owner: maybe'))
  const wrong = run(['hand-check', '--keep', kept, '--marks', sheet])
  expect(wrong.status).toBe(1)
  expect(wrong.stderr).toMatch(/does not fit the hand check:\n {2}answers\.0\.checks\.0\.owner/)
}, 300_000)

it('refuses a scripted second judge on answers a real model gave, and writes nothing', async () => {
  const real = join(dir, 'real-answers.age')
  const kept = await readKeptProof(env.FOOTNOTE_HELDOUT_KEY!, join(dir, 'cli-answers.age'))
  for (const r of kept.runs) r.answerModel = 'openai:gpt-5.5'
  await writeKeptProof(kept, env.FOOTNOTE_HELDOUT_KEY!, real)
  const before = readFileSync(real, 'utf8')
  const refused = spawnSync(
    process.execPath,
    ['scripts/held-out.ts', 'second-judge', '--keep', real],
    {
      encoding: 'utf8',
      env: {
        ...withoutKey(),
        ...env,
        DATABASE_URL: url,
        FOOTNOTE_FIXED_TODAY: '2026-11-25',
        LOG_LEVEL: 'silent',
      },
      timeout: 240_000,
    },
  )
  expect(refused.status).toBe(1)
  expect(refused.stderr).toMatch(/kept answers came from a real model.*--real --judge/)
  expect(refused.stdout).toBe('')
  expect(readFileSync(real, 'utf8')).toBe(before)
}, 300_000)

it('runs nothing for an area without the key, and says so', async () => {
  const deps = { port: createModelPort({ mode: 'mock' }), clock: systemClock('2026-10-08') }
  expect(await planHeldOutArea(database, deps, area, {}, areaFile)).toMatchObject({ ran: false })
  const run = await heldOutArea(
    database,
    deps,
    { area, person: null, ceilingMicros: null, signal: new AbortController().signal },
    {},
    areaFile,
  )
  expect(run).toMatchObject({ ran: false, runId: null })
})

/** The same, without a database either: the command must find it in .env.local. */
const withoutDatabase = () => {
  const own = withoutKey()
  delete own.DATABASE_URL
  return own
}
/** The environment of this process without a held-out key. */
const withoutKey = () => {
  const own = { ...process.env }
  delete own.FOOTNOTE_HELDOUT_KEY
  delete own.FOOTNOTE_HELDOUT_KEY_FILE
  return own
}

it("prints counts by type only from the key holder's command (npm run held-out -- eval)", () => {
  const keyLine = `FOOTNOTE_HELDOUT_KEY=${env.FOOTNOTE_HELDOUT_KEY!}`
  const command = (key: NodeJS.ProcessEnv) =>
    spawnSync(
      process.execPath,
      ['scripts/held-out.ts', 'eval', '--area', area, '--file', areaFile],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          ...key,
          DATABASE_URL: url,
          FOOTNOTE_FIXED_TODAY: '2026-10-08',
          LOG_LEVEL: 'silent',
        },
        timeout: 240_000,
      },
    )
  const ran = command(env)
  expect(ran.stderr).toBe('')
  expect(ran.stdout).toMatch(
    new RegExp(
      `^Held-out area ${area}, edition \\S+: 2 agent cases, 1 of them in the test question format\\. Estimated cost \\$0\\.00\\.$`,
      'm',
    ),
  )
  expect(ran.stdout).toMatch(
    /^Held-out area cases \(area_commercial\): 0 passed, 1 failed, 1 skipped of 2 /m,
  )
  expect(ran.stdout).toMatch(/^Judge errors: 0 of \d+ judged answers \(0\.0%\)\.$/m)
  expect(ran.stdout).toMatch(
    /^Run [0-9a-f-]{36} \(recorded without their words\): finished\. Cost \$0\.00\.$/m,
  )
  for (const word of [canary, 'test-held-out-area'])
    expect(ran.stdout + ran.stderr).not.toContain(word)
  // A failed or skipped case is not a clean run.
  expect(ran.status).toBe(1)
  // The database may come from .env.local, as for npm run eval; the held-out key never does.
  const local = mkdtempSync(join(dir, 'cwd-'))
  writeFileSync(join(local, '.env.local'), `DATABASE_URL=${url}\n${keyLine}\n`)
  const fromFile = spawnSync(
    process.execPath,
    [join(process.cwd(), 'scripts/held-out.ts'), 'eval', '--area', area, '--file', areaFile],
    {
      encoding: 'utf8',
      cwd: local,
      env: { ...withoutDatabase(), FOOTNOTE_FIXED_TODAY: '2026-10-08', LOG_LEVEL: 'silent' },
      timeout: 240_000,
    },
  )
  expect(fromFile.stdout).toMatch(
    /^Held-out area cases \(area_commercial\): not run\. No held-out key was given/m,
  )
  const none = command({ FOOTNOTE_HELDOUT_KEY: '', FOOTNOTE_HELDOUT_KEY_FILE: '' })
  expect(none.stdout).toMatch(
    /^Held-out area cases \(area_commercial\): not run\. No held-out key was given/m,
  )
  expect(none.status).toBe(1)
  // No sealed file is a state, not a failure: the command says the cases did not run.
  const absent = spawnSync(
    process.execPath,
    ['scripts/held-out.ts', 'eval', '--area', area, '--file', join(dir, 'none.age')],
    {
      encoding: 'utf8',
      env: { ...process.env, ...env, DATABASE_URL: url, LOG_LEVEL: 'silent' },
      timeout: 240_000,
    },
  )
  expect(absent.stdout).toMatch(
    /^Held-out area cases \(area_commercial\): not run\. There are no sealed held-out cases/m,
  )
  expect(absent.status).toBe(0)
}, 300_000)
