import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { stringify } from 'yaml'
import { run } from '../../src/cli/commands.ts'
import { pageTokens, provePage, readKept } from '../../src/cli/prove-page.ts'
import type { ProofKeptRun } from '../../src/domain/proof.ts'

/*
  `footnote prove page`: the proof's static review page, made from a file of kept answers. The page is
  the command's own output, so these read it as a document: what it says and that every word
  from the run is escaped. The look was checked in a browser (light and dark, desktop and phone).
*/

const dir = mkdtempSync(join(tmpdir(), 'footnote-prove-page-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const kept = (over: Partial<ProofKeptRun> = {}): ProofKeptRun => ({
  run: 'run-1',
  digest: '0123456789abcdef',
  batches: [{ name: '2026-11-30', questions: 1, digest: 'fedcba9876543210' }],
  invented: true,
  at: '2026-11-30',
  edition: 'e1',
  answerModel: 'anthropic/claude-sonnet-5-5',
  judgeModel: 'anthropic/claude-opus-5-5',
  secondJudge: 'openai/gpt-5.5',
  tries: 1,
  state: 'finished',
  questions: [
    {
      id: 'orders-norway-october',
      question: 'Why are orders in Norway close to nothing in October 2026?',
      as_of: '2026-10-23',
      checks: [
        { kind: 'reason', note: 'itm_norway001' },
        { kind: 'wrong', note: 'itm_ended0001' },
      ],
      rubrics: ['Tells this note: "Online sales to Norway stopped"', 'Tells this note: "Campaign"'],
    },
  ],
  answers: (['none', 'file', 'footnote'] as const).map((arm) => ({
    question: 'orders-norway-october',
    arm,
    try: 1,
    answer: arm === 'file' ? 'The campaign <script>alert(1)</script> ended.' : `Answer of ${arm}`,
    refused: false,
    grades: arm === 'footnote' ? [true, false] : [false, arm === 'file'],
    reason: 'It names the stop.',
    judgeError: null,
    second: {
      grades: arm === 'footnote' ? [true, true] : [false, arm === 'file'],
      reason: null,
      judgeError: null,
    },
    ...(arm === 'footnote' ? { owner: [true, false] } : {}),
  })),
  ...over,
})
const look = { tokens: ':root{--background:#fff}', font: null }

describe('the tokens', () => {
  it("takes the app's own light and dark tokens, sizes and corners", () => {
    const css = readFileSync(new URL('../../src/web/styles/tokens.css', import.meta.url), 'utf8')
    const tokens = pageTokens(css)
    expect(tokens).toMatch(
      /^:root \{\n {2}color-scheme|^:root \{\n {2}--background: oklch\(1 0 0\);/m,
    )
    expect(tokens).toContain('--primary: #2c5dbd;')
    expect(tokens).toContain('--text-sm: 0.875rem;')
    expect(tokens).toContain('--radius-md: 8px;')
    expect(tokens).toMatch(
      /@media \(prefers-color-scheme: dark\) \{\n {2}:root \{[\s\S]*--background: oklch\(0\.145 0 0\);/,
    )
    // Only custom properties: no Tailwind wildcard reset, no comment.
    expect(tokens).not.toMatch(/--text-\*|\/\*/)
  })
})

describe('the page', () => {
  const page = provePage({ run: kept(), product: 'Footnote', ...look })

  it('says each pair first, then the table, each batch, the rule and the judges', () => {
    expect(page).toContain('<title>Footnote proof: answer by answer</title>')
    expect(page).toContain('Run on <b>30 November 2026</b>')
    expect(page).toContain('Questions digest <b class="mono">0123456789abcdef</b>')
    // Only Footnote was right: one question it got alone, against each of the others, and
    // that is said in words before the table.
    expect(page).toContain(
      '<div class="said"><p>Footnote alone was right on 1 question, one plain file alone on 0: too close to call.</p>',
    )
    expect(page.indexOf('class="said"')).toBeLessThan(page.indexOf('Right reason, no wrong one'))
    // The interval, p and kappa are folded away for statisticians, after the judges.
    const detail = page.indexOf('<details class="detail">')
    expect(detail).toBeGreaterThan(page.indexOf('How far the judge can be trusted'))
    expect(page).toMatch(
      /Footnote and one plain file<\/td><td data-label="Questions they disagree on">1 of 1/,
    )
    expect(page.indexOf('95% interval')).toBeGreaterThan(detail)
    // Escaped, as every word of the page is.
    expect(page.indexOf('Cohen&#39;s kappa')).toBeGreaterThan(detail)
    expect(page).toContain(
      'The first judge and the second: agreement beyond chance (Cohen&#39;s kappa, 1 is full, 0 is chance)',
    )
    expect(page).toContain(
      'Batch 2026-11-30: <b>1</b> question, digest <b class="mono">fedcba9876543210</b>',
    )
    expect(page).toMatch(
      /<td class="way">Batch 2026-11-30<\/td><td data-label="No context">0 of 1<\/td><td data-label="One plain file">0 of 1<\/td><td data-label="Footnote">1 of 1<\/td>/,
    )
    // One batch of the invented company's, unclear: the rule asks for a second batch.
    expect(page).toContain('Result: too close to call between Footnote and the plain file.')
    expect(page).toContain('a second batch of about 40 questions is written after this run')
    expect(page).toContain(
      'The first judge and the second give the same score to 2 of 3 answers (67%)',
    )
    expect(page).toContain('The first judge and the hand check give the same score to 1 of 1')
    expect(page).not.toContain('Scripted model')
  })

  it('shows each answer with every grade, and marks where the judges differ', () => {
    expect(page).toContain('Why are orders in Norway close to nothing in October 2026?')
    expect(page).toContain('asked on 23 October 2026')
    expect(page.match(/class="answer"/g)).toHaveLength(3)
    expect(page.match(/<span class="tag differ">Judges differ<\/span>/g)).toHaveLength(1)
    expect(page).toContain('<th scope="col">By hand</th>')
    expect(page).toContain('<td class="bad">Told it</td>')
    expect(page).toContain('The judge: It names the stop.')
  })

  it('escapes every word from the run, so an answer or an id cannot run code', () => {
    expect(page).toContain('The campaign &lt;script&gt;alert(1)&lt;/script&gt; ended.')
    expect(page).not.toContain('<script>alert(1)')
    const hostile = provePage({
      run: kept({ run: '"></body><script>alert(2)</script>' }),
      product: 'Footnote',
      ...look,
    })
    expect(hostile.toLowerCase()).not.toContain('<script>alert(2)')
    // One script, the page's own, which reads the run from the page.
    expect(hostile.toLowerCase().split('<script').length - 1).toBe(1)
  })

  it("gives anyone's own questions no rule, only what more questions could do", () => {
    const own = provePage({
      run: kept({ invented: undefined, batches: undefined }),
      product: 'Footnote',
      ...look,
    })
    expect(own).toContain('More questions could tell the two ways apart.')
    expect(own).not.toMatch(/rule set before the run|invented company|Batch by batch/)
  })

  it('says when the scripted model answered', () => {
    const scripted = provePage({
      run: kept({ answerModel: 'mock/scripted-answer' }),
      product: 'Footnote',
      ...look,
    })
    expect(scripted).toContain('Scripted model: no AI model answered or judged these.')
    expect(scripted).toContain('Result: too close to call')
    expect(scripted).not.toContain('rule set before the run')
    expect(scripted).not.toContain('a second batch of about 40 questions')
  })

  it('gives a run that stopped early the verdict and no rule', () => {
    const stopped = provePage({ run: kept({ state: 'incomplete' }), product: 'Footnote', ...look })
    expect(stopped).toContain('Result: too close to call')
    expect(stopped).not.toContain('rule set before the run')
    expect(stopped).not.toContain('a second batch of about 40 questions')
  })
})

describe('the command', () => {
  const output = () => {
    const out: string[] = []
    const err: string[] = []
    return {
      out,
      err,
      io: { stdout: (t: string) => out.push(t), stderr: (t: string) => err.push(t), env: {} },
    }
  }
  const answersFile = join(dir, 'prove-answers.yml')
  writeFileSync(answersFile, stringify({ runs: [kept({ run: 'run-0' }), kept()] }))

  it('writes the page of the last run kept, or the one named', async () => {
    const page = join(dir, 'page.html')
    const { out, err, io } = output()
    const args = ['prove', 'page', '--answers', answersFile]
    expect(await run([...args, '--out', page], io), err.join('')).toBe(0)
    expect(out.join('')).toBe(
      `Wrote the review page of proof run run-1 to ${page}: 3 answers to 1 questions.\n`,
    )
    expect(readFileSync(page, 'utf8')).toContain('data-run="run-1"')
    expect(await run([...args, '--run', 'run-0', '--out', page], io)).toBe(0)
    expect(readFileSync(page, 'utf8')).toContain('data-run="run-0"')
  })

  it('says what is missing', async () => {
    const { err, io } = output()
    expect(await run(['prove', 'page', '--answers', answersFile], io)).toBe(2)
    expect(err.join('')).toMatch(
      /prove page needs --answers <file> \(from prove --keep\) and --out <file>/,
    )
    await expect(readKept(join(dir, 'none.yml'))).rejects.toThrow(
      /give the file of answers a run kept/,
    )
    await expect(readKept(answersFile, 'run-9')).rejects.toThrow(/No kept run run-9/)
    const questionsFile = join(dir, 'questions.yml')
    writeFileSync(questionsFile, stringify({ questions: [] }))
    await expect(readKept(questionsFile)).rejects.toThrow(/does not fit the format of kept answers/)
  })
})
