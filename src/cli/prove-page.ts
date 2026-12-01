import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { parse } from 'yaml'
import { longDayWords } from '../domain/dates.ts'
import {
  agreementWords,
  CLEAR_P,
  judgeAgreement,
  ownerAgreement,
  proofArms,
  proofArmWords,
  proofComparisons,
  proofKeptSchema,
  proofScore,
  proofVerdict,
  pWords,
  resultsFromKept,
  ruleWords,
  scoreWords,
  verdictWords,
  type Agreement,
  type ProofArm,
  type ProofCheck,
  type ProofKeptRun,
} from '../domain/proof.ts'

/*
  `footnote prove page`: the proof's review page, one static HTML file made from a file of kept
  answers (`prove --keep`), which holds each question in words: for the invented company's funded
  run, the answers published with its result. It shows the plain line for each pair of ways, the
  table, each dated batch on its own, which rule applies, how often the judges agree, the interval,
  p and kappa folded away for statisticians, and then each question with every way's answers,
  the judges' grades of each check and the hand check's, so a reader can audit the judge. A
  reader marks whether they agree with the judge; the marks stay in their browser and can be
  downloaded. No server, no request: the app's own tokens
  (src/web/styles/tokens.css) and font are written into the file.
*/

/** The page's inputs, read from the file of kept answers. */
export type ProvePageInput = {
  run: ProofKeptRun
  product: string
  /** The app's design tokens, as CSS custom properties for light and dark. */
  tokens: string
  /** The app's font as a data URL, or null to fall back to the system's. */
  font: string | null
}

const escapes: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
const esc = (text: string) => text.replace(/[&<>"']/g, (c) => escapes[c]!)

/** The inside of the block that opens at `start` (at its "{"), braces matched. */
function blockAt(css: string, start: number): string {
  let depth = 0
  for (let i = start; i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) return css.slice(start + 1, i)
  }
  return ''
}

/** The custom properties a block declares, comments left out. */
const declarations = (block: string) =>
  block
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(';')
    .map((d) => d.trim())
    .filter((d) => /^--[a-z0-9-]+\s*:/.test(d))
    .map((d) => `${d};`)

/**
 * The app's tokens for a page outside it: the light theme's custom properties, the sizes, corners
 * and fonts of its theme blocks, and the dark theme's for a reader whose system is dark.
 */
export function pageTokens(css: string): string {
  const light = declarations(blockAt(css, css.indexOf('{', css.indexOf('\n:root {'))))
  const dark = declarations(blockAt(css, css.indexOf('{', css.indexOf('.dark {'))))
  const theme: string[] = []
  for (let at = css.indexOf('@theme'); at >= 0; at = css.indexOf('@theme', at + 1))
    theme.push(
      ...declarations(blockAt(css, css.indexOf('{', at))).filter((d) =>
        /^--(text|radius|font|space)-/.test(d),
      ),
    )
  return [
    `:root {\n  ${[...light, ...theme].join('\n  ')}\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root {\n    ${dark.join('\n    ')}\n  }\n}`,
  ].join('\n')
}

/** What a check is about, in a word or two. */
const checkLabel: Record<ProofCheck['kind'], string> = {
  reason: 'Right reason',
  wrong: 'Must not tell',
  nothing: 'Nothing is written',
}

/** A grade of a check, as a reader says it. */
const gradeWords = (check: ProofCheck, passed: boolean) =>
  check.kind === 'nothing'
    ? passed
      ? 'Said so'
      : 'Did not say so'
    : passed
      ? 'Told it'
      : 'Did not tell it'

/** Whether a grade is what a right answer gives: told a reason, kept off a wrong note. */
const wanted = (check: ProofCheck, passed: boolean) => (check.kind === 'wrong' ? !passed : passed)

const page = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--background);color:var(--foreground);font-family:var(--font-sans);font-size:var(--text-sm);line-height:var(--text-sm--line-height);-webkit-font-smoothing:antialiased}
main{max-width:72rem;margin:0 auto;padding:var(--space-8) var(--space-4) 4rem}
h1{font-size:var(--text-3xl);line-height:var(--text-3xl--line-height);font-weight:700;margin:0 0 var(--space-2)}
h2{font-size:var(--text-xl);line-height:var(--text-xl--line-height);font-weight:700;margin:var(--space-8) 0 var(--space-3)}
h3{font-size:var(--text-base);line-height:var(--text-base--line-height);font-weight:700;margin:0}
p{margin:0 0 var(--space-2)}
.lead{font-size:var(--text-base);line-height:var(--text-base--line-height);color:var(--muted-foreground);max-width:44rem}
.meta{display:flex;flex-wrap:wrap;gap:var(--space-1) var(--space-4);color:var(--muted-foreground);font-size:var(--text-xs);line-height:var(--text-xs--line-height);margin-top:var(--space-3)}
.meta b{color:var(--foreground);font-weight:600}
.meta b.mono{white-space:nowrap}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:var(--text-xs)}
.scroll{overflow-x:auto;border:1px solid var(--border);border-radius:var(--radius-md)}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:var(--space-2) var(--space-3);border-bottom:1px solid var(--border);vertical-align:top;white-space:nowrap}
tr:last-child>*{border-bottom:0}
th{background:var(--band);font-size:var(--text-xs);line-height:var(--text-xs--line-height);font-weight:600;color:var(--muted-foreground)}
td.way{font-weight:600}
.spread{color:var(--muted-foreground)}
.bar{position:relative;width:10rem;height:var(--space-4);margin-top:var(--space-0-5,2px)}
.bar .axis{position:absolute;left:0;right:0;top:50%;border-top:1px solid var(--border)}
.bar .zero{position:absolute;left:50%;top:0;bottom:0;border-left:1px dashed var(--muted-foreground)}
.bar .range{position:absolute;top:calc(50% - 3px);height:6px;border-radius:var(--radius-full);background:var(--primary);opacity:.35}
.bar .point{position:absolute;top:calc(50% - 5px);width:10px;height:10px;margin-left:-5px;border-radius:var(--radius-full);background:var(--primary)}
.note{margin-top:var(--space-3);color:var(--muted-foreground);max-width:48rem}
.scripted{margin-top:var(--space-4);padding:var(--space-3) var(--space-4);border-radius:var(--radius-md);background:var(--muted);max-width:48rem}
.verdict{margin-top:var(--space-4);padding:var(--space-3) var(--space-4);border-radius:var(--radius-md);border:1px solid var(--border);background:var(--card);max-width:48rem}
.verdict p:last-child,.agree p:last-child{margin:0}
.verdict.unclear{border-color:color-mix(in oklab,var(--caution) 40%,var(--border));background:color-mix(in oklab,var(--caution) 8%,var(--background))}
.agree{margin-top:var(--space-3);max-width:48rem}
.said{max-width:48rem;margin-bottom:var(--space-3);font-size:var(--text-base);line-height:var(--text-base--line-height)}
.said p{margin:0 0 var(--space-1)}
.detail{margin-top:var(--space-8)}
.detail summary{cursor:pointer;font-weight:600;margin-bottom:var(--space-3)}
.detail summary:focus-visible{outline:2px solid var(--ring);outline-offset:2px}
.tools{position:sticky;top:0;z-index:1;background:var(--background);display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2) var(--space-4);padding:var(--space-3) 0;border-bottom:1px solid var(--border);margin-bottom:var(--space-4)}
.filters{display:flex;flex-wrap:wrap;gap:var(--space-1)}
button{font:inherit;color:inherit;cursor:pointer}
.chip-button{border:1px solid var(--input);background:var(--background);border-radius:var(--radius-full);padding:var(--space-1) var(--space-3);font-size:var(--text-xs);line-height:var(--text-xs--line-height);min-height:2rem}
.chip-button[aria-pressed=true]{background:var(--primary);border-color:var(--primary);color:var(--primary-foreground)}
.chip-button:hover:not([aria-pressed=true]){background:var(--secondary-hover)}
button:focus-visible{outline:2px solid var(--ring);outline-offset:2px}
.yours{margin-left:auto;display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-3);color:var(--muted-foreground);font-size:var(--text-xs)}
.link-button{white-space:nowrap;border:0;background:none;padding:0;color:var(--primary);font-size:var(--text-xs);text-decoration:underline;text-underline-offset:2px}
.question{border:1px solid var(--border);border-radius:var(--radius-md);padding:var(--space-4);margin-bottom:var(--space-4);background:var(--card)}
.question[hidden]{display:none}
.qmeta{color:var(--muted-foreground);font-size:var(--text-xs);margin-top:var(--space-1)}
.checks{list-style:none;margin:var(--space-3) 0 0;padding:0;display:grid;gap:var(--space-1-5)}
.checks li{display:grid;grid-template-columns:7.5rem minmax(0,1fr);gap:var(--space-3)}
.kind{font-size:var(--text-xs);font-weight:600;color:var(--muted-foreground);padding-top:1px}
.ways{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--space-3);margin-top:var(--space-4)}
.way h4{margin:0 0 var(--space-2);font-size:var(--text-xs);line-height:var(--text-xs--line-height);font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--muted-foreground)}
.answer{border:1px solid var(--border);border-radius:var(--radius-sm);padding:var(--space-3);margin-bottom:var(--space-2);background:var(--background)}
.answer[hidden]{display:none}
.head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-1-5);margin-bottom:var(--space-2)}
.try{font-size:var(--text-xs);color:var(--muted-foreground);margin-right:auto}
.tag{display:inline-flex;align-items:center;gap:var(--space-1);border-radius:var(--radius-xs);padding:0 var(--space-1-5);font-size:var(--text-xs);line-height:1.25rem;font-weight:600;white-space:nowrap}
.tag.right{color:var(--good);background:color-mix(in oklab,var(--good) 8%,transparent)}
.tag.wrong{color:var(--destructive);background:color-mix(in oklab,var(--destructive) 8%,transparent)}
.tag.plain{color:var(--muted-foreground);background:var(--muted)}
.tag.differ{color:var(--caution);background:color-mix(in oklab,var(--caution) 8%,transparent)}
.text{white-space:pre-wrap;overflow-wrap:anywhere;font-size:var(--text-sm);line-height:var(--text-sm--line-height)}
.text.clamped{max-height:10rem;overflow:hidden;-webkit-mask-image:linear-gradient(#000 70%,transparent)}
.more{margin-top:var(--space-1)}
.grades{width:100%;margin-top:var(--space-2);font-size:var(--text-xs);line-height:var(--text-xs--line-height)}
.grades th,.grades td{padding:var(--space-1) var(--space-1-5);white-space:normal;background:none;border-bottom:1px solid var(--border)}
.grades th{color:var(--muted-foreground);font-weight:600}
.grades td.good{color:var(--good)}
.grades td.bad{color:var(--destructive)}
.reason{margin-top:var(--space-2);color:var(--muted-foreground);font-size:var(--text-xs)}
.mark{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2);margin-top:var(--space-3);font-size:var(--text-xs);color:var(--muted-foreground)}
.empty{color:var(--muted-foreground);padding:var(--space-8) 0;text-align:center}
footer{margin-top:var(--space-8);color:var(--muted-foreground);font-size:var(--text-xs);max-width:48rem}
@media (max-width:56rem){.ways{grid-template-columns:minmax(0,1fr)}.yours{margin-left:0}}
@media (max-width:40rem){.sum thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}.sum,.sum tbody,.sum tr,.sum td{display:block}.sum tr{padding:var(--space-2) 0;border-bottom:1px solid var(--border)}.sum tr:last-child{border-bottom:0}.sum td{border:0;padding:var(--space-0-5,2px) var(--space-3);white-space:normal;display:flex;justify-content:space-between;gap:var(--space-3)}.sum td.way{padding-bottom:var(--space-1)}.sum td[data-label]::before{content:attr(data-label);color:var(--muted-foreground)}.sum .value{white-space:nowrap;text-align:right}.sum td.bar-cell{justify-content:flex-end}}
@media (max-width:30rem){main{padding:var(--space-6) var(--space-4) 3rem}.question{padding:var(--space-3)}.answer{padding:var(--space-2-5)}h1{font-size:var(--text-2xl);line-height:var(--text-2xl--line-height)}.checks li{grid-template-columns:minmax(0,1fr);gap:0}}
@media (prefers-reduced-motion:no-preference){.chip-button,.link-button{transition:background-color var(--dur-2,150ms) ease-out}}
`

/**
 * The reader's own marks, the filters and "Show all": kept in this browser only. The script is
 * the same for every run: it reads the run's id from the page (escaped there), so no data is ever
 * written into the script.
 */
const script = `
const run = document.body.dataset.run;
const key = 'footnote-proof-marks:' + run;
let marks = {};
try { marks = JSON.parse(localStorage.getItem(key) || '{}'); } catch { marks = {}; }
const save = () => { try { localStorage.setItem(key, JSON.stringify(marks)); } catch {} };
function count() {
  const values = Object.values(marks);
  const agree = values.filter((v) => v === 'agree').length;
  const disagree = values.length - agree;
  document.getElementById('yours').textContent = values.length
    ? 'Your marks, kept in this browser only: ' + agree + ' agree, ' + disagree + ' disagree.'
    : 'Mark whether you agree with the judge. Your marks stay in this browser.';
  document.getElementById('download').hidden = !values.length;
}
for (const group of document.querySelectorAll('[data-n]')) {
  const n = group.dataset.n;
  for (const button of group.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(marks[n] === button.value));
    button.addEventListener('click', () => {
      if (marks[n] === button.value) delete marks[n]; else marks[n] = button.value;
      for (const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed', String(marks[n] === b.value));
      save(); count();
    });
  }
}
document.getElementById('download').addEventListener('click', () => {
  const body = JSON.stringify({ run, marks: Object.entries(marks).map(([n, mark]) => ({ n: Number(n), mark })) }, null, 2);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  link.download = 'proof-marks.json';
  link.click();
  URL.revokeObjectURL(link.href);
});
for (const text of document.querySelectorAll('.text')) {
  if (text.scrollHeight <= text.clientHeight + 4) { text.classList.remove('clamped'); text.nextElementSibling.hidden = true; continue; }
  text.nextElementSibling.addEventListener('click', (event) => {
    const open = text.classList.toggle('clamped');
    event.currentTarget.textContent = open ? 'Show all' : 'Show less';
    event.currentTarget.setAttribute('aria-expanded', String(!open));
  });
}
const filters = document.querySelectorAll('.filters button');
for (const filter of filters) filter.addEventListener('click', () => {
  for (const f of filters) f.setAttribute('aria-pressed', String(f === filter));
  const only = filter.value;
  let shown = 0;
  for (const question of document.querySelectorAll('.question')) {
    let any = false;
    for (const answer of question.querySelectorAll('.answer')) {
      const show = only === 'all' || answer.dataset[only] === 'yes';
      answer.hidden = !show;
      any = any || show;
    }
    for (const way of question.querySelectorAll('.way')) way.hidden = !way.querySelector('.answer:not([hidden])');
    question.hidden = !any;
    if (any) shown++;
  }
  document.getElementById('none').hidden = shown > 0;
});
count();
`

/** A paired difference's interval as a bar from -100 to +100 points, 0 in the middle. */
function intervalBar(low: number, high: number, points: number): string {
  const at = (x: number) => `${((x + 100) / 2).toFixed(1)}%`
  return `<div class="bar" aria-hidden="true"><span class="axis"></span><span class="zero"></span><span class="range" style="left:${at(low)};width:${((high - low) / 2).toFixed(1)}%"></span><span class="point" style="left:${at(points)}"></span></div>`
}

const signed = (x: number) => {
  const whole = Math.round(x) || 0
  return whole > 0 ? `+${whole}` : `${whole}`
}

/** The review page, one HTML document. */
export function provePage(input: ProvePageInput): string {
  const { run, product } = input
  const words = proofArmWords(product)
  const results = resultsFromKept(run)
  const nothingQuestions = run.questions.filter((q) =>
    q.checks.some((c) => c.kind === 'nothing'),
  ).length

  const table = `<div class="scroll"><table class="sum">
<thead><tr><th scope="col"><span class="sr-only">Way</span></th><th scope="col">Right reason, no wrong one</th><th scope="col">Told a note that had ended or was elsewhere</th><th scope="col">Said nothing is written when true</th></tr></thead>
<tbody>${results
    .map((r) => {
      const counts = (k: 'right' | 'wrong' | 'nothing') => r.tries.map((t) => t[k])
      const cell = (c: number[], n: number) => {
        const [main, spread] = scoreWords(c, n).split(' (')
        return `<span class="value">${esc(main!)}${spread ? ` <span class="spread">(${esc(spread)}</span>` : ''}</span>`
      }
      return `<tr><td class="way">${esc(words[r.arm])}</td><td data-label="Right reason, no wrong one">${cell(counts('right'), run.questions.length)}</td><td data-label="Told a note that had ended or was elsewhere">${r.arm === 'none' ? '-' : cell(counts('wrong'), run.questions.length)}</td><td data-label="Said nothing is written when true">${nothingQuestions ? cell(counts('nothing'), nothingQuestions) : '-'}</td></tr>`
    })
    .join('\n')}</tbody></table></div>`

  const pairs = proofComparisons(results, run.tries)
  const comparison = `<div class="scroll"><table class="sum">
<thead><tr><th scope="col">Compared</th><th scope="col">Questions they disagree on</th><th scope="col">Right alone, each way</th><th scope="col">Difference, in points</th><th scope="col">95% interval</th><th scope="col"><span class="sr-only">Interval from -100 to +100, 0 marked</span></th><th scope="col">Exact p</th></tr></thead>
<tbody>${pairs
    .map(
      (p) =>
        `<tr><td class="way">${esc(words[p.first])} and ${esc(words[p.second].toLowerCase())}</td><td data-label="Questions they disagree on">${p.firstOnly + p.secondOnly} of ${p.questions}</td><td data-label="Right alone, each way">${p.firstOnly} and ${p.secondOnly}</td><td data-label="Difference, in points">${signed(p.points)}</td><td data-label="95% interval">${signed(p.low)} to ${signed(p.high)}</td><td class="bar-cell">${intervalBar(p.low, p.high, p.points)}</td><td data-label="Exact p">${esc(pWords(p.p))}</td></tr>`,
    )
    .join('\n')}</tbody></table></div>`
  let end = 0
  const batches = (run.batches ?? []).map((batch) => {
    const start = end
    end += batch.questions
    const cells = results.map((r) => {
      const right = r.byQuestion.slice(start, end).filter((n) => n * 2 > run.tries).length
      return `<td data-label="${esc(words[r.arm])}">${right} of ${batch.questions}</td>`
    })
    return `<tr><td class="way">Batch ${esc(batch.name)}</td>${cells.join('')}</tr>`
  })
  const batchTable = batches.length
    ? `<h2>Batch by batch</h2>
<div class="scroll"><table class="sum">
<thead><tr><th scope="col"><span class="sr-only">Batch</span></th>${results.map((r) => `<th scope="col">${esc(words[r.arm])}</th>`).join('')}</tr></thead>
<tbody>${batches.join('\n')}</tbody></table></div>
<p class="note">A batch's count is its questions each way got right on most of its tries. A batch is named by the day it was written. Read a change to ${esc(product)} on the batches written after it: the people who made the change could not have tuned it to them.</p>`
    : ''
  const ruleApplies =
    run.invented && run.state === 'finished' && !run.answerModel.startsWith('mock/')
  const first = pairs[0]
  const rule =
    first?.first === 'footnote' && first.second === 'file'
      ? ruleWords(first, ruleApplies ? (run.batches?.length ?? 1) : null, product)
      : []
  const unclear = first !== undefined && proofVerdict(first) === 'unclear'

  // Each pair of graders compared, the second judge's only when one graded.
  const hand = run.answers.some((a) => a.owner)
  const graders: [Agreement, string, string][] = [
    ...(run.secondJudge
      ? [[judgeAgreement(run), 'The first judge', 'the second'] as [Agreement, string, string]]
      : []),
    ...(hand
      ? [
          [ownerAgreement(run, 'first'), 'The first judge', 'the hand check'] as [
            Agreement,
            string,
            string,
          ],
        ]
      : []),
    ...(hand && run.secondJudge
      ? [
          [ownerAgreement(run, 'second'), 'The second judge', 'the hand check'] as [
            Agreement,
            string,
            string,
          ],
        ]
      : []),
  ]
  const agreeLines = [
    ...(run.secondJudge ? [] : ['No second judge has graded these answers.']),
    ...graders.flatMap(([a, x, y]) => agreementWords(a, x, y)),
    ...(hand ? [] : ['No answer has been graded by hand.']),
  ]
  // Cohen's kappa of each pair, for the statisticians' part only.
  const kappaLines = graders.flatMap(([a, x, y]) =>
    agreementWords(a, x, y, true)
      .slice(1)
      .map((line) => `${x} and ${y}: ${line.charAt(0).toLowerCase()}${line.slice(1)}`),
  )

  let place = 0
  const questions = run.questions
    .map((q) => {
      const nothing = q.checks.some((c) => c.kind === 'nothing')
      const answers = proofArms.map((arm: ProofArm) => {
        const cards = run.answers
          .map((a, i) => ({ a, n: i + 1 }))
          .filter(({ a }) => a.question === q.id && a.arm === arm)
          .map(({ a, n }) => {
            place++
            const score = a.grades ? proofScore(q.checks, a.grades) : null
            const differ =
              a.second !== undefined && JSON.stringify(a.grades) !== JSON.stringify(a.second.grades)
            const tags = [
              score === null
                ? '<span class="tag plain">No grade</span>'
                : score.right
                  ? '<span class="tag right">Right reason, no wrong one</span>'
                  : score.wrong
                    ? '<span class="tag wrong">Told a wrong note</span>'
                    : '<span class="tag wrong">Not right</span>',
              ...(differ ? ['<span class="tag differ">Judges differ</span>'] : []),
              ...(a.owner ? ['<span class="tag plain">Graded by hand</span>'] : []),
            ]
            const graders: [string, readonly boolean[] | null | undefined][] = [
              ['Judge', a.grades],
              ...(run.secondJudge
                ? ([['Second judge', a.second?.grades ?? null]] as [string, boolean[] | null][])
                : []),
              ...(a.owner ? ([['By hand', a.owner]] as [string, boolean[]][]) : []),
            ]
            const grades = `<table class="grades"><thead><tr><th scope="col"><span class="sr-only">Check</span></th>${graders.map(([who]) => `<th scope="col">${who}</th>`).join('')}</tr></thead><tbody>${q.checks
              .map(
                (c, k) =>
                  `<tr><th scope="row">${checkLabel[c.kind]}</th>${graders
                    .map(([, g]) => {
                      const passed = g?.[k]
                      return passed === undefined
                        ? '<td>-</td>'
                        : `<td class="${wanted(c, passed) ? 'good' : 'bad'}">${gradeWords(c, passed)}</td>`
                    })
                    .join('')}</tr>`,
              )
              .join('')}</tbody></table>`
            const reason =
              a.reason || a.judgeError
                ? `<p class="reason">The judge: ${esc(a.reason ?? `no grade it could use (${a.judgeError})`)}</p>`
                : ''
            return `<div class="answer" data-differ="${differ ? 'yes' : 'no'}" data-hand="${a.owner ? 'yes' : 'no'}">
<div class="head"><span class="try">Try ${a.try}</span>${tags.join('')}</div>
<div class="text clamped">${esc(a.answer || (a.refused ? 'The model gave no answer.' : ''))}</div><button type="button" class="link-button more" aria-expanded="false">Show all</button>
${grades}${reason}
<div class="mark" role="group" aria-label="Do you agree with the judge on try ${a.try}, ${esc(words[arm])}?" data-n="${n}">Agree with the judge? <button type="button" class="chip-button" value="agree" aria-pressed="false">Agree</button><button type="button" class="chip-button" value="disagree" aria-pressed="false">Disagree</button></div>
</div>`
          })
        return `<section class="way" aria-label="${esc(words[arm])}"><h4>${esc(words[arm])}</h4>${cards.join('\n')}</section>`
      })
      return `<article class="question" id="${esc(q.id)}">
<h3>${esc(q.question)}</h3>
<p class="qmeta"><span class="mono">${esc(q.id)}</span>${q.as_of ? ` · asked on ${esc(longDayWords(q.as_of))}` : ''} · ${nothing ? 'nothing is written about it' : `${q.checks.length} ${q.checks.length === 1 ? 'note' : 'notes'} named`}</p>
<ul class="checks">${q.checks.map((c, k) => `<li><span class="kind">${checkLabel[c.kind]}</span><span>${esc(q.rubrics[k] ?? '')}</span></li>`).join('')}</ul>
<div class="ways">${answers.join('\n')}</div>
</article>`
    })
    .join('\n')

  const font = input.font
    ? `@font-face{font-family:'Nunito Sans Variable';font-style:normal;font-display:swap;font-weight:200 1000;src:url(${input.font}) format('woff2-variations')}`
    : ''
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${esc(product)} proof: answer by answer</title>
<style>
${font}
${input.tokens}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
${page}
</style>
</head>
<body data-run="${esc(run.run)}">
<main>
<header>
<h1>The proof, answer by answer</h1>
<p class="lead">Each question of ${run.invented ? "the invented company's proof" : 'this proof'}, the answer each way gave, and how the judge graded it. Read why an answer passed or failed, and mark where you disagree with the judge.</p>
<p class="meta"><span>Run on <b>${esc(longDayWords(run.at))}</b></span><span><b>${run.questions.length}</b> questions, <b>${run.tries}</b> ${run.tries === 1 ? 'try' : 'tries'} each</span><span>Answered by <b class="mono">${esc(run.answerModel)}</b></span><span>Judged by <b class="mono">${esc(run.judgeModel)}</b>${run.secondJudge ? ` and <b class="mono">${esc(run.secondJudge)}</b>` : ''}</span><span>Questions digest <b class="mono">${esc(run.digest)}</b></span>${(run.batches ?? []).map((b) => `<span>Batch ${esc(b.name)}: <b>${b.questions}</b> ${b.questions === 1 ? 'question' : 'questions'}, digest <b class="mono">${esc(b.digest)}</b></span>`).join('')}${run.state === 'finished' ? '' : `<span>It stopped before every answer was made.</span>`}</p>
${run.answerModel.startsWith('mock/') ? '<p class="scripted">Scripted model: no AI model answered or judged these. The page shows that the review works, not how an agent answers.</p>' : ''}
</header>
<h2>Result</h2>
<div class="said">${pairs.map((p) => `<p>${esc(verdictWords(p, product))}</p>`).join('')}</div>
${table}
<p class="note">Each count is the middle try, with every try in brackets. The tries show how much answers change, not which way is better: the lines above show that, on the questions where two ways disagree.</p>
${batchTable}
${rule.length ? `<div class="verdict${unclear ? ' unclear' : ''}">${rule.map((l) => `<p>${esc(l)}</p>`).join('')}</div>` : ''}
<h2>How far the judge can be trusted</h2>
<div class="agree">${agreeLines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
<details class="detail">
<summary>For statisticians: the interval, p and kappa</summary>
${comparison}
<p class="note">A way is right on a question when most of its tries are. The difference is the first way's right questions less the second's, out of all of them, with its 95% interval. A difference is clear when the exact p is under ${CLEAR_P}, and too close to call when it is not.</p>
${kappaLines.map((l) => `<p class="note">${esc(l)}</p>`).join('')}
</details>
<h2>Every answer</h2>
<div class="tools">
<div class="filters" role="group" aria-label="Show"><button type="button" class="chip-button" value="all" aria-pressed="true">All answers</button><button type="button" class="chip-button" value="differ" aria-pressed="false">Where the judges differ</button><button type="button" class="chip-button" value="hand" aria-pressed="false">Graded by hand</button></div>
<div class="yours"><span id="yours" aria-live="polite"></span><button type="button" id="download" class="link-button" hidden>Download your marks</button></div>
</div>
${questions}
<p id="none" class="empty" hidden>No answer is like that.</p>
<footer><p>${place} answers, as the run kept them.${ruleApplies ? ' The rule for an unclear result was set before the run.' : ''} These are ${run.invented ? "one invented company's notes" : 'one set of notes'}, one answering model and one judge: they say nothing about another company's notes, another model or another judge.</p></footer>
</main>
<script>${script}</script>
</body>
</html>
`
}

/** The app's tokens and font, read from the web app's own files. */
export async function appLook(): Promise<{ tokens: string; font: string | null }> {
  const tokens = pageTokens(
    await readFile(new URL('../web/styles/tokens.css', import.meta.url), 'utf8'),
  )
  let font: string | null = null
  try {
    const file = createRequire(import.meta.url).resolve(
      '@fontsource-variable/nunito-sans/files/nunito-sans-latin-wght-normal.woff2',
    )
    font = `data:font/woff2;base64,${(await readFile(file)).toString('base64')}`
  } catch {
    // Without the font package the page falls back to the system's sans serif.
  }
  return { tokens, font }
}

/** The run to show from a file of kept answers: the one named, or the last. Throws a reader's message. */
export async function readKept(file: string, id?: string): Promise<ProofKeptRun> {
  let value: unknown
  try {
    value = parse(await readFile(file, 'utf8'), { maxAliasCount: 0 })
  } catch {
    throw new Error(`Cannot read ${file}: give the file of answers a run kept (prove --keep).`)
  }
  const kept = proofKeptSchema.safeParse(value)
  if (!kept.success) throw new Error(`${file} does not fit the format of kept answers.`)
  const run = id === undefined ? kept.data.runs.at(-1) : kept.data.runs.find((r) => r.run === id)
  if (!run) throw new Error(`No kept run ${id ?? ''} is in ${file}.`)
  return run
}
