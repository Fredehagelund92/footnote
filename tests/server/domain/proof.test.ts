import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import {
  agreement,
  agreementWords,
  batchTable,
  exactP,
  handCheckMarks,
  handCheckPicks,
  handCheckSheet,
  judgeAgreement,
  ownerAgreement,
  notesFile,
  pairedDifference,
  pairedTable,
  proofBatchProblems,
  proofVerdict,
  resultsFromKept,
  ruleWords,
  verdictWords,
  proofChecks,
  proofProblems,
  proofScore,
  proofSetSchema,
  proofTable,
  pWords,
  scoreWords,
  servedNotes,
  type ProofKeptRun,
  type ProofNote,
  type ProofQuestion,
} from '../../../src/domain/proof.ts'

/*
  The proof's own rules (src/domain/proof.ts): the question format, the judge's checks and what
  an answer scores from them, the plain file the second way is given, and the table.
*/

const note = (over: Partial<ProofNote> & { id: string }): ProofNote => ({
  kind: 'event',
  title: 'Online sales to Norway stopped on 4 August 2026',
  summary: 'A customs rule stopped online sales to Norway.',
  scope: {
    metrics: ['metric:orders'],
    dimensions: [],
    dimensionValues: [{ dimension: 'dim:market', value: 'val:market/norway' }],
  },
  validity: { start: '2026-08-04', end: null },
  audience: { kind: 'everyone' },
  notToConclude: 'cause not proven',
  evidence: [{ url: 'https://customs.example/norway', quote: 'Parcels are held at the border.' }],
  owner: { team: null },
  ...over,
})
const question = (over: Partial<ProofQuestion> = {}): ProofQuestion => ({
  id: 'orders-norway-october',
  as_of: '2026-10-23',
  question: 'Why are orders in Norway close to nothing in October 2026?',
  reasons: ['itm_norway001'],
  wrong: ['itm_ended0001'],
  ...over,
})

describe('the question format', () => {
  it('takes the template as it stands', () => {
    const text = readFileSync(
      new URL('../../../docs/templates/prove-questions.yaml', import.meta.url),
      'utf8',
    )
    const value = parse(text) as unknown
    expect(proofProblems(value)).toEqual([])
    const { questions } = proofSetSchema.parse(value)
    // One of each kind a good set has, and one where nothing is written.
    expect(questions).toHaveLength(4)
    expect(questions.filter((q) => q.reasons.length === 0)).toHaveLength(1)
  })

  it('names the path and the rule of each problem, never the words', () => {
    const problems = proofProblems({
      questions: [
        { ...question(), wrong: ['itm_norway001'] },
        { ...question(), as_of: '23 October' },
        { ...question({ id: 'x' }), secret: 'CANARY7Q' },
      ],
    })
    expect(problems).toEqual(
      expect.arrayContaining([
        'questions.0.wrong: A note cannot be both a reason and wrong',
        'questions.1.as_of: Expected a date like 2026-10-23',
        expect.stringMatching(/^questions\.2\.id: /),
      ]),
    )
    expect(problems.join(' ')).not.toContain('CANARY7Q')
    expect(proofProblems({ questions: [question(), question()] })).toEqual([
      'questions: Give each question its own id',
    ])
    expect(proofProblems([question()])).not.toEqual([])
  })

  it('takes a dated batch: the same questions, and who wrote them', () => {
    expect(
      proofBatchProblems({
        written_by: 'Written by a reader of the demo.',
        questions: [question()],
      }),
    ).toEqual([])
    // Who wrote them is part of the batch, so a reader can weigh it.
    expect(proofBatchProblems({ questions: [question()] })).toEqual([
      expect.stringMatching(/^written_by: /),
    ])
    expect(
      proofBatchProblems({
        written_by: 'Written by a reader.',
        questions: [question(), question()],
      }),
    ).toEqual(['questions: Give each question its own id'])
  })

  it('keeps a question to the notes the judge can grade', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `itm_many000${i}`)
    expect(proofProblems({ questions: [question({ reasons: ids, wrong: [] })] })).toEqual([
      'questions.0.wrong: Name at most 9 notes in reasons and wrong together',
    ])
  })
})

describe('the checks and the score', () => {
  const notes = new Map([
    ['itm_norway001', note({ id: 'itm_norway001' })],
    ['itm_ended0001', note({ id: 'itm_ended0001', title: 'A "quoted" campaign in Norway' })],
  ])

  it('asks about each note, and about nothing written only where nothing is', () => {
    const { checks, rubrics } = proofChecks(question(), notes)
    expect(checks).toEqual([
      { kind: 'reason', note: 'itm_norway001' },
      { kind: 'wrong', note: 'itm_ended0001' },
    ])
    expect(rubrics[0]).toContain('"Online sales to Norway stopped on 4 August 2026"')
    // A title's own quotes do not end the quoted title the scripted judge reads.
    expect(rubrics[1]).toContain(`"A 'quoted' campaign in Norway"`)
    expect(rubrics.every((r) => r.length <= 300)).toBe(true)
    const none = proofChecks(question({ reasons: [] }), notes)
    expect(none.checks.at(-1)).toEqual({ kind: 'nothing' })
    expect(none.rubrics.at(-1)).toContain('"nothing is written"')
  })

  it('counts the right reason only with no wrong one', () => {
    const { checks } = proofChecks(question(), notes)
    expect(proofScore(checks, [true, false])).toEqual({ right: true, wrong: false, nothing: null })
    expect(proofScore(checks, [true, true])).toEqual({ right: false, wrong: true, nothing: null })
    expect(proofScore(checks, [false, false])).toEqual({
      right: false,
      wrong: false,
      nothing: null,
    })
  })

  it('counts saying nothing is written as right where nothing is', () => {
    const { checks } = proofChecks(question({ reasons: [] }), notes)
    expect(proofScore(checks, [false, true])).toEqual({ right: true, wrong: false, nothing: true })
    // Said nothing is written, but told the other market's note too.
    expect(proofScore(checks, [true, true])).toEqual({ right: false, wrong: true, nothing: true })
    expect(proofScore(checks, [false, false])).toEqual({
      right: false,
      wrong: false,
      nothing: false,
    })
  })
})

describe('the plain file', () => {
  it('holds the same facts as dated lines, by the names people use', () => {
    const names = new Map([
      ['metric:orders', 'Orders'],
      ['dim:market', 'Market'],
      ['val:market/norway', 'Norway'],
    ])
    const file = notesFile(
      [
        note({ id: 'itm_norway001', body: 'Parcels are held at the border.' }),
        note({
          id: 'itm_ended0001',
          title: 'Campaign in Norway',
          validity: { start: '2026-02-17', end: '2026-03-07' },
          evidence: [],
        }),
      ],
      names,
    )
    expect(file).toContain('## Online sales to Norway stopped on 4 August 2026')
    expect(file).toContain('About: Orders, for Market Norway. Applies from 4 August 2026 on.')
    expect(file).toContain('Parcels are held at the border.')
    expect(file).toContain('Source: https://customs.example/norway')
    expect(file).toContain('Applies from 17 February to 6 March 2026.')
    // A plain file has no ids: it is what a team writes, not what Footnote serves.
    expect(file).not.toContain('itm_')
  })

  it('holds only the notes an agent with no group may be told', () => {
    const notes = [
      { ...note({ id: 'itm_open00001' }), areaId: 'sales', status: 'accepted' },
      {
        ...note({ id: 'itm_group0001', audience: { kind: 'groups', groups: ['finance'] } }),
        areaId: 'sales',
        status: 'accepted',
      },
      { ...note({ id: 'itm_stopd0001' }), areaId: 'sales', status: 'accepted' },
      { ...note({ id: 'itm_other0001' }), areaId: 'paused', status: 'accepted' },
    ]
    const stopped = { all: false, areas: ['paused'], items: ['itm_stopd0001'] }
    expect(servedNotes(notes, stopped).map((n) => n.id)).toEqual(['itm_open00001'])
    expect(servedNotes(notes, { ...stopped, all: true })).toEqual([])
  })
})

describe('the table', () => {
  it('gives the middle try with every try beside it', () => {
    expect(scoreWords([29, 33, 31], 40)).toBe('31 of 40 (29, 33, 31)')
    expect(scoreWords([3, 4], 10)).toBe('3 of 10 (3, 4)')
    expect(scoreWords([7], 10)).toBe('7 of 10')
  })

  it('has a row for each way, and "-" where a way cannot do what a column counts', () => {
    const tries = (right: number, wrong: number, nothing: number) =>
      Array.from({ length: 3 }, () => ({ right, wrong, nothing }))
    const lines = proofTable(
      [
        { arm: 'none', tries: tries(2, 0, 9), byQuestion: [], noAnswer: 0 },
        { arm: 'file', tries: tries(20, 14, 3), byQuestion: [], noAnswer: 0 },
        { arm: 'footnote', tries: tries(31, 2, 8), byQuestion: [], noAnswer: 0 },
      ],
      40,
      10,
      'Footnote',
    )
    expect(lines).toEqual([
      '                 Right reason,           Told a note that had     Said nothing is',
      '                 no wrong one            ended or was elsewhere   written when true',
      'No context       2 of 40 (2, 2, 2)       -                        9 of 10 (9, 9, 9)',
      'One plain file   20 of 40 (20, 20, 20)   14 of 40 (14, 14, 14)    3 of 10 (3, 3, 3)',
      'Footnote         31 of 40 (31, 31, 31)   2 of 40 (2, 2, 2)        8 of 10 (8, 8, 8)',
    ])
  })
})

describe('question by question', () => {
  /**
   * Forty questions, three tries each: `firstOnly` right for the first way alone, `secondOnly`
   * for the second alone, `both` for both, and the rest for neither.
   */
  const split = (firstOnly: number, secondOnly: number, both = 10) => {
    const first: number[] = []
    const second: number[] = []
    for (let i = 0; i < 40; i++) {
      const a = i < firstOnly || (i >= firstOnly + secondOnly && i < firstOnly + secondOnly + both)
      const b = i >= firstOnly && i < firstOnly + secondOnly + both
      first.push(a ? 3 : 0)
      second.push(b ? 3 : 0)
    }
    return [
      { arm: 'footnote' as const, byQuestion: first },
      { arm: 'file' as const, byQuestion: second },
    ] as const
  }
  const rounded = (firstOnly: number, secondOnly: number) => {
    const pair = pairedDifference(...split(firstOnly, secondOnly), 3)
    return {
      differ: pair.firstOnly + pair.secondOnly,
      points: Math.round(pair.points * 10) / 10,
      low: Math.round(pair.low),
      high: Math.round(pair.high),
      p: pWords(pair.p),
    }
  }

  it('gives the worked examples of the scout report', () => {
    // 14 against 4 of 40: 25 points ahead, the interval about 6 to 44, p about 0.031. The
    // report's interval is the plain normal one; Newcombe's sits a point or two lower.
    expect(rounded(14, 4)).toEqual({ differ: 18, points: 25, low: 5, high: 42, p: '0.031' })
    expect(rounded(12, 4)).toEqual({ differ: 16, points: 20, low: 1, high: 37, p: '0.077' })
    // The interval holds 0: these questions cannot tell the two apart.
    expect(rounded(10, 4)).toEqual({ differ: 14, points: 15, low: -3, high: 31, p: '0.18' })
    expect(rounded(8, 4)).toEqual({ differ: 12, points: 10, low: -6, high: 26, p: '0.39' })
    expect(rounded(7, 2)).toMatchObject({ differ: 9, points: 12.5, p: '0.18' })
  })

  it('gives an interval that says how little a few questions show', () => {
    // Two questions, both won: ahead, but anywhere from a little to all of it.
    const won = pairedDifference(
      { arm: 'footnote', byQuestion: [3, 3] },
      { arm: 'file', byQuestion: [0, 0] },
      3,
    )
    expect(won).toMatchObject({ points: 100, high: 100, p: 0.5 })
    expect(won.low).toBeGreaterThan(0)
    expect(won.low).toBeLessThan(10)
    // No question where they disagree: no difference, and a wide interval around it.
    const tied = pairedDifference(
      { arm: 'file', byQuestion: [0, 0] },
      { arm: 'none', byQuestion: [0, 0] },
      3,
    )
    expect(tied).toMatchObject({ points: 0, p: 1 })
    expect(tied.low).toBeLessThan(-50)
    expect(tied.high).toBeGreaterThan(50)
  })

  it('counts a question as right for a way when most of its tries were', () => {
    const pair = pairedDifference(
      { arm: 'footnote', byQuestion: [2, 1, 3, 0] },
      { arm: 'file', byQuestion: [1, 2, 3, 0] },
      3,
    )
    expect(pair).toMatchObject({ questions: 4, firstOnly: 1, secondOnly: 1, points: 0, p: 1 })
    // Two tries: right in both, since one of two is not most.
    expect(
      pairedDifference({ arm: 'file', byQuestion: [1, 2] }, { arm: 'none', byQuestion: [0, 0] }, 2),
    ).toMatchObject({ firstOnly: 1, secondOnly: 0 })
  })

  it('takes the exact p from the questions where the ways disagree', () => {
    expect(exactP(0, 0)).toBe(1)
    expect(exactP(5, 5)).toBe(1)
    expect(exactP(5, 0)).toBeCloseTo(0.0625, 10)
    expect(exactP(14, 4)).toBeCloseTo(exactP(4, 14), 12)
    expect(pWords(0.0004)).toBe('under 0.001')
    expect(pWords(0.03088)).toBe('0.031')
  })

  it('counts each dated batch on its own, a question right when most of its tries were', () => {
    const tries = [{ right: 0, wrong: 0, nothing: 0 }]
    // Three tries: two right of three counts, one does not. The first batch holds the first
    // three questions, the second the last two.
    const results = [
      { arm: 'none' as const, byQuestion: [0, 1, 0, 0, 1], tries, noAnswer: 0 },
      { arm: 'file' as const, byQuestion: [2, 3, 1, 1, 0], tries, noAnswer: 0 },
      { arm: 'footnote' as const, byQuestion: [3, 3, 2, 2, 3], tries, noAnswer: 0 },
    ]
    expect(
      batchTable(
        results,
        [
          { name: '2026-11-30', questions: 3 },
          { name: '2027-01-15', questions: 2 },
        ],
        3,
        'Footnote',
      ),
    ).toEqual([
      '                   No context   One plain file   Footnote',
      'Batch 2026-11-30   0 of 3       2 of 3           3 of 3',
      'Batch 2027-01-15   0 of 2       0 of 2           2 of 2',
    ])
  })

  it('prints a row for each pair, the product against the plain file first', () => {
    const [footnote, file] = split(14, 4)
    const none = { arm: 'none' as const, byQuestion: Array.from({ length: 40 }, () => 0) }
    const tries = [{ right: 0, wrong: 0, nothing: 0 }]
    expect(
      pairedTable(
        [
          { ...none, tries, noAnswer: 0 },
          { ...file, tries, noAnswer: 0 },
          { ...footnote, tries, noAnswer: 0 },
        ],
        3,
        'Footnote',
      ),
    ).toEqual([
      '                                Questions they   Right alone,   Difference,   95%          Exact',
      '                                disagree on      each way       in points     interval     p',
      'Footnote and one plain file     18 of 40         14 and 4       +25           +5 to +42    0.031',
      'Footnote and no context         24 of 40         24 and 0       +60           +42 to +74   under 0.001',
      'One plain file and no context   14 of 40         14 and 0       +35           +19 to +50   under 0.001',
    ])
  })
})

describe('the second judge and the hand check', () => {
  /** A kept run of `n` answers to one question with one check; `second` grades each answer. */
  const kept = (first: boolean[], second?: (boolean | null)[]): ProofKeptRun => ({
    run: 'run-1',
    digest: '0123456789abcdef',
    at: '2026-11-30',
    edition: 'e1',
    answerModel: 'a',
    judgeModel: 'b',
    tries: 1,
    state: 'finished',
    ...(second ? { secondJudge: 'c' } : {}),
    questions: [
      {
        id: 'orders-norway-october',
        question: 'Why are orders in Norway close to nothing?',
        checks: [{ kind: 'reason', note: 'itm_norway001' }],
        rubrics: ['Tells this note as a reason: "Online sales to Norway stopped"'],
      },
    ],
    answers: first.map((grade, i) => ({
      question: 'orders-norway-october',
      arm: 'footnote',
      try: i + 1,
      answer: `Answer ${i + 1}`,
      refused: false,
      grades: [grade],
      reason: 'r',
      judgeError: null,
      ...(second
        ? {
            second: {
              grades: second[i] === null ? null : [second[i]!],
              reason: null,
              judgeError: null,
            },
          }
        : {}),
    })),
  })

  it('counts how often two judges agree, and beyond chance', () => {
    // 10 answers: both say right on 4, both say wrong on 4, and they differ on 2.
    const first = [true, true, true, true, false, false, false, false, true, false]
    const second = [true, true, true, true, false, false, false, false, false, true]
    const a = judgeAgreement(kept(first, second))
    expect(a).toMatchObject({ answers: 10, sameScore: 8, checks: 10, sameChecks: 8 })
    // Seen 0.8, chance 0.5: kappa (0.8 - 0.5) / (1 - 0.5).
    expect(a.kappa).toBeCloseTo(0.6, 10)
    expect(agreementWords(a, 'The first judge', 'the second')).toEqual([
      'The first judge and the second give the same score to 8 of 10 answers (80%), and the same grade to 8 of 10 checks (80%).',
    ])
    // Kappa only with --detail.
    expect(agreementWords(a, 'The first judge', 'the second', true)).toEqual([
      'The first judge and the second give the same score to 8 of 10 answers (80%), and the same grade to 8 of 10 checks (80%).',
      "Agreement beyond chance (Cohen's kappa, 1 is full, 0 is chance): 0.60.",
    ])
    // Both say right every time: they agree, but chance alone would too.
    expect(agreement([{ checks: [{ kind: 'nothing' }], a: [true], b: [true] }]).kappa).toBeNull()
    expect(agreementWords(agreement([]), 'The first judge', 'you')).toEqual([
      'The first judge and you graded no answer in common.',
    ])
  })

  it('picks every answer the judges differ on, and ten more drawn the same way each time', () => {
    const first = Array.from({ length: 30 }, (_, i) => i % 2 === 0)
    const second = first.map((g, i) => (i === 3 || i === 7 ? !g : i === 11 ? null : g))
    const run = kept(first, second)
    const { picks, differ } = handCheckPicks(run)
    // Two graded differently, one the second judge could not grade, then ten at random.
    expect(differ).toBe(3)
    expect(picks).toHaveLength(13)
    expect(picks).toEqual(expect.arrayContaining([3, 7, 11]))
    expect(handCheckPicks(run).picks).toEqual(picks)
    expect(handCheckPicks({ ...run, run: 'run-2' }).picks).not.toEqual(picks)
    // Fewer than ten to draw from: all of them.
    expect(handCheckPicks(kept([true, false, true])).picks).toEqual([0, 1, 2])
  })

  it("gives the owner a sheet without the judges' grades, and reads their yes and no back", () => {
    const run = kept([true, false, true], [true, true, true])
    const sheet = handCheckSheet(run, [1], 'Footnote')
    expect(sheet).toEqual({
      run: 'run-1',
      answers: [
        {
          n: 2,
          question: 'orders-norway-october',
          asked: 'Why are orders in Norway close to nothing?',
          way: 'Footnote',
          try: 2,
          answer: 'Answer 2',
          checks: [
            {
              rubric: 'Tells this note as a reason: "Online sales to Norway stopped"',
              owner: null,
            },
          ],
        },
      ],
    })
    expect(JSON.stringify(sheet)).not.toMatch(/grades|reason"/)
    const filled = {
      ...sheet,
      answers: [
        { ...sheet.answers[0]!, checks: [{ owner: 'no' }] },
        { n: 3, checks: [{ owner: true }] },
        { n: 1, checks: [{ owner: null }] },
      ],
    }
    const read = handCheckMarks(filled, run)
    expect(read).toEqual({
      marks: new Map([
        [1, [false]],
        [2, [true]],
      ]),
    })
    expect(handCheckMarks({ ...filled, run: 'run-9' }, run)).toEqual({
      problems: ['run: The sheet is for another run'],
    })
    expect(handCheckMarks({ run: 'run-1', answers: [{ n: 9, checks: [] }] }, run)).toEqual({
      problems: ['answers.0.n: No answer has this place in the run'],
    })
    expect(
      handCheckMarks({ run: 'run-1', answers: [{ n: 1, checks: [{ owner: 'yes' }, {}] }] }, run),
    ).toEqual({ problems: ['answers.0.checks: Write yes or no for every check of the answer'] })

    // Each judge against the owner, on the answers the owner graded.
    const marked = {
      ...run,
      answers: run.answers.map((a, i) =>
        i === 1 ? { ...a, owner: [false] } : i === 2 ? { ...a, owner: [true] } : a,
      ),
    }
    expect(ownerAgreement(marked, 'first')).toMatchObject({ answers: 2, sameScore: 2 })
    expect(ownerAgreement(marked, 'second')).toMatchObject({ answers: 2, sameScore: 1 })
  })
})

describe('the rule for an unclear result', () => {
  it('reads the first comparison by the exact test: clear when p is under 0.05', () => {
    const pair = (firstOnly: number, secondOnly: number) => ({
      firstOnly,
      secondOnly,
      p: exactP(firstOnly, secondOnly),
    })
    // The report's rule of thumb on forty questions: 14 against 4 is clear, 13 against 5 is not.
    expect(proofVerdict(pair(14, 4))).toBe('ahead')
    expect(proofVerdict(pair(4, 14))).toBe('behind')
    expect(proofVerdict(pair(13, 5))).toBe('unclear')
    // Newcombe's interval leaves out 0 at 12 against 4; the exact test does not call it.
    expect(proofVerdict(pair(12, 4))).toBe('unclear')
    expect(proofVerdict(pair(0, 0))).toBe('unclear')
  })

  it('says each pair of ways in one plain line', () => {
    const line = (firstOnly: number, secondOnly: number) =>
      verdictWords(
        {
          first: 'footnote',
          second: 'file',
          firstOnly,
          secondOnly,
          p: exactP(firstOnly, secondOnly),
        },
        'Footnote',
      )
    expect(line(14, 4)).toBe(
      'Footnote alone was right on 14 questions, one plain file alone on 4: a clear difference.',
    )
    expect(line(1, 0)).toBe(
      'Footnote alone was right on 1 question, one plain file alone on 0: too close to call.',
    )
    expect(
      verdictWords(
        { first: 'file', second: 'none', firstOnly: 3, secondOnly: 9, p: exactP(3, 9) },
        'Footnote',
      ),
    ).toBe(
      'One plain file alone was right on 3 questions, no context alone on 9: too close to call.',
    )
  })

  it("says which rule applies, by the invented company's batches, and none for anyone's own", () => {
    const clear = { firstOnly: 14, secondOnly: 4, p: exactP(14, 4) }
    const close = { firstOnly: 10, secondOnly: 4, p: exactP(10, 4) }
    expect(ruleWords(clear, 1, 'Footnote')).toEqual([
      'Result: a clear difference between Footnote and the plain file.',
      'By the rule set before the run, it is published as it is.',
    ])
    expect(ruleWords(close, 1, 'Footnote')).toEqual([
      'Result: too close to call between Footnote and the plain file.',
      'By the rule set before the run, a second batch of about 40 questions is written after this run, and the proof runs again on both batches together.',
    ])
    expect(ruleWords(close, 2, 'Footnote')).toEqual([
      'Result: too close to call between Footnote and the plain file.',
      'By the rule set before the run, it is published as too close to call. A batch added later tests a later change, not this result again.',
    ])
    expect(ruleWords({ firstOnly: 4, secondOnly: 14, p: exactP(4, 14) }, null, 'Footnote')).toEqual(
      ['Result: a clear difference between Footnote and the plain file.'],
    )
    expect(ruleWords(close, null, 'Footnote')).toEqual([
      'Result: too close to call between Footnote and the plain file.',
      'More questions could tell the two ways apart.',
    ])
  })

  it('counts a kept run again as the run counted it', () => {
    const answer = (
      question: string,
      arm: 'none' | 'file' | 'footnote',
      t: number,
      g: boolean[] | null,
    ) => ({
      question,
      arm,
      try: t,
      answer: 'words',
      refused: g === null,
      grades: g,
      reason: null,
      judgeError: null,
    })
    const results = resultsFromKept({
      run: 'run-1',
      digest: 'd',
      at: '2026-11-30',
      edition: 'e1',
      answerModel: 'a',
      judgeModel: 'b',
      tries: 2,
      state: 'finished',
      questions: [
        {
          id: 'orders-norway-october',
          question: 'How many orders did Norway place in October?',
          checks: [
            { kind: 'reason', note: 'itm_norway001' },
            { kind: 'wrong', note: 'itm_ended0001' },
          ],
          rubrics: ['r', 'w'],
        },
        {
          id: 'orders-spain-october',
          question: 'How many orders did Spain place in October?',
          checks: [{ kind: 'nothing' }],
          rubrics: ['n'],
        },
      ],
      answers: [
        answer('orders-norway-october', 'footnote', 1, [true, false]),
        answer('orders-norway-october', 'footnote', 2, [true, false]),
        answer('orders-spain-october', 'footnote', 1, [true]),
        answer('orders-spain-october', 'footnote', 2, null),
        answer('orders-norway-october', 'file', 1, [true, true]),
      ],
    })
    expect(results.find((r) => r.arm === 'footnote')).toEqual({
      arm: 'footnote',
      tries: [
        { right: 2, wrong: 0, nothing: 1 },
        { right: 1, wrong: 0, nothing: 0 },
      ],
      byQuestion: [2, 1],
      noAnswer: 1,
    })
    expect(results.find((r) => r.arm === 'file')).toMatchObject({
      tries: [
        { right: 0, wrong: 1, nothing: 0 },
        { right: 0, wrong: 0, nothing: 0 },
      ],
    })
  })
})
