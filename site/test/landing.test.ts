import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { demoDefinitions } from '../../db/seed/fixtures/cube-model.ts'
import { dimensionItems } from '../../db/seed/fixtures/dimension-items.ts'
import { demoDrivers } from '../../db/seed/fixtures/drivers.ts'
import { storyFacts } from '../../db/seed/fixtures/story-facts.ts'
import { ANSWER_LINES } from '../../src/domain/answer-state.ts'
import { toolNames } from '../../src/server/mcp/tools.ts'
import { contextOutput } from '../../src/server/mcp/schemas.ts'
import { ownerRole } from '../../src/domain/served-review.ts'
import { contextSaid, contextVoice, scopeWords } from '../../src/domain/say.ts'
import * as agents from '../landing/agents.ts'
import * as chats from '../landing/chats.ts'
import withFootnote from '../landing/runs/norway-with-footnote.json'
import withoutFootnote from '../landing/runs/norway-without-footnote.json'
import { answers, lines } from '../landing/demo.ts'
import { dimensions, drivers, listed, metrics, notes } from '../landing/definitions.ts'
import * as meaning from '../landing/meaning.ts'
import { asks, dayWords, fits, monthWords, note as scoped, row, rows } from '../landing/scope.ts'
import { caption, checked, note, steps, thread } from '../landing/said.ts'
import { repoRoot } from '../lib/pages.ts'

/*
  The landing page promises that what it shows of the demo is the demo's own. These hold it to the
  data the demo is made of, imported and compared by value (the answer lines, the hand-written
  story facts, the Cube model's definitions).
  db/seed/story.ts cannot be imported here: it pulls in the server, Fastify, pg and the MCP
  clients. So the notes only it publishes (the Norway note and the two United Kingdom notes) are
  held to docs/design/demo-world.md, the demo's design: their titles and the names beside them.
  Their quote, source, don't-conclude line and wording are not checked here.
  What the page shows was asked of a fresh install of the demo through get_context on 26 Nov 2026
  (landing/demo.ts).
  The two chats with Claude (landing/chats.ts) show two real runs, kept in landing/runs, so they are
  held to them: every word of an answer is the recorded answer's, cut and never changed, and the
  pacing is the runs' own. The reply they show is held to the agent contract: its say line and
  what was asked to get_context's own words, who checked as the role an agent gets, and the tools
  to the server's.
  The definitions window (landing/definitions.ts) draws the demo's own drivers, held to the ones
  the demo publishes, and the items about the other dimensions to their fixture, kind and all.
  The section on a Slack thread that becomes a note (landing/said.ts) is a demonstration with an
  invented story, so it is held to the app's own words instead: the answer line, and a source that
  is a link and a sentence copied from it.
*/

const read = (path: string) => readFileSync(join(repoRoot, path), 'utf8')
/** The words of a file as a reader sees them: no Markdown marks, one space between words. */
const words = (path: string) =>
  read(path)
    .replace(/`|\*\*/g, '')
    .replace(/\s+/g, ' ')

const world = words('docs/design/demo-world.md')
const shortMonth = (name: string) =>
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(name)

describe("the window's four questions", () => {
  it('name notes and people the demo holds', () => {
    for (const answer of answers)
      for (const note of answer.notes) {
        expect(world.includes(note.title), note.title).toBe(true)
        for (const who of note.who) expect(world.includes(who.name), who.name).toBe(true)
      }
  })

  it("quote Germany's note as the demo's story fact holds it", () => {
    const germany = answers.find((answer) => answer.key === 'germany')!
    const fact = storyFacts['itm_0tmqp7o1']!
    const [said] = germany.says as readonly { text: string }[]
    const [note] = germany.notes
    expect(fact.summary).toBe(`${said!.text} ${germany.next}`)
    expect(fact.notToConclude).toBe(note!.dont)
    expect(fact.source.quote).toBe(note!.quote!.text)
    expect(fact.source.url).toBe(`https://${note!.quote!.source}`)
  })

  it('start with the answer lines the app gives, in its words', () => {
    for (const { label, says } of Object.values(lines)) {
      const line = ANSWER_LINES.find((candidate) => candidate.label === label)
      expect(line, label).toBeDefined()
      expect(`${says}.`, label).toBe(line!.sentence)
    }
  })
})

describe('the definitions window', () => {
  const demo = (key: string) =>
    demoDefinitions.find((definition) => definition.name.endsWith(`.${key}`))

  /** A value's id in the demo, from its name: Paid search is paid_search. */
  const id = (name: string) => name.toLowerCase().replace(/ /g, '_')

  it("shows the demo's own metrics: name, group, other name and definition", () => {
    for (const metric of metrics) {
      const row = `${metric.key} ${metric.name} | ${metric.group} | ${metric.definition ?? 'No description'}`
      expect(world.includes(row), row).toBe(true)
      if (metric.aka)
        expect(
          world.includes(`${metric.aka} | ${metric.name} |`),
          `${metric.aka} | ${metric.name} |`,
        ).toBe(true)
    }
  })

  it("gives each definition as the demo's Cube model words it", () => {
    for (const metric of metrics)
      expect(metric.definition, metric.key).toBe(demo(metric.key)!.descriptionCopy)
  })

  it('draws every driver the demo publishes, as its owner wrote it, and each metric it names opens', () => {
    expect(
      drivers.map((d) => ({
        from: d.from,
        to: d.to,
        way: d.way,
        part: d.part,
        markets: d.where && [id(d.where)],
        summary: d.why,
      })),
    ).toEqual(
      demoDrivers.map((d) => ({
        from: d.from,
        to: d.to,
        way: d.way,
        part: d.part,
        markets: d.markets,
        summary: d.summary,
      })),
    )
    const keys = new Set(metrics.map((m) => m.key))
    for (const d of drivers)
      expect(
        [d.from, d.to].filter((k) => !keys.has(k)),
        d.why,
      ).toEqual([])
  })

  it('names notes the demo holds, with their kind and where they apply', () => {
    for (const note of notes) {
      const item = dimensionItems.find((i) => i.title === note.title)
      if (!item) {
        expect(world.includes(note.title), note.title).toBe(true)
        continue
      }
      expect(item.kind, note.title).toBe(note.kind)
      expect(item.metrics, note.title).toContain(note.metric)
      expect(item.values?.map((v) => v.value) ?? [], note.title).toEqual(note.values.map(id))
      expect(item.dimensions ?? [], note.title).toEqual(note.any ? [id(note.any)] : [])
    }
  })

  it("shows each dimension as the Cube model words it, with the demo's values", () => {
    for (const dimension of dimensions) {
      expect(dimension.definition, dimension.key).toBe(
        demoDefinitions.find((d) => d.name === `segments.${dimension.key}`)!.descriptionCopy,
      )
      for (const value of dimension.values) {
        expect(world.includes(value.name), value.name).toBe(true)
        for (const aka of value.aka?.split(', ') ?? []) expect(world.includes(aka), aka).toBe(true)
      }
      for (const title of dimension.notes) {
        const note = notes.find((n) => n.title === title)
        expect(note, title).toBeDefined()
        const names = dimension.values.map((v) => v.name)
        expect(
          note!.values.some((v) => names.includes(v)) || note!.any === dimension.name,
          title,
        ).toBe(true)
      }
    }
  })

  it('lists only metrics and dimensions it can open', () => {
    for (const key of listed.metrics) expect(metrics.map((m) => m.key)).toContain(key)
    for (const key of listed.dimensions) expect(dimensions.map((d) => d.key)).toContain(key)
  })
})

describe('the notes section', () => {
  const person = (text: string) =>
    [
      ...answers.flatMap((a) => a.notes.flatMap((n) => n.who.map((w) => w.name))),
      meaning.note.writer,
    ].some((name) => text.includes(name))

  it("shows the demo's Norway note, the first screen's footnote, with its place, dates and check date", () => {
    const norway = answers[0]!.notes[0]!
    expect(world.includes(scoped.title), scoped.title).toBe(true)
    expect(scoped.title).toBe(chats.withIt.footnote.title)
    expect([scoped.about, scoped.place, scoped.dates]).toEqual(norway.scope)
    expect(scoped.dates).toBe(`From ${dayWords(scoped.from).replace(' August', ' Aug')}`)
    expect(scoped.checkBy).toBe(dayWords(scoped.checkOn).replace(' January', ' Jan'))
  })

  it('gives the note a check date 90 days after its owner checked it, as the demo sets one', () => {
    const [day, month, year] = meaning.note.checkedOn.split(' ')
    const checkedOn = Date.UTC(Number(year), shortMonth(month!), Number(day))
    expect(Date.parse(scoped.checkOn) - checkedOn).toBe(90 * 24 * 60 * 60 * 1000)
    expect(scoped.checked).toContain(meaning.note.checkedOn)
  })

  it('decides each question by the note: lit when its place and month fit, struck when not', () => {
    expect(rows.map(({ fit }) => [fit.place, fit.dates, fit.sent, fit.outdated])).toEqual([
      [true, true, true, false],
      [false, true, false, false],
      [true, false, false, false],
      [true, true, true, true],
    ])
  })

  it('takes the first day of the note as inside it, and the day before as outside', () => {
    expect(fits({ place: 'Norway', month: '2026-08' }).dates).toBe(true)
    expect(fits({ place: 'Norway', month: '2026-07' }).dates).toBe(false)
    expect(fits({ place: 'Norway', month: '2026-10', on: '2026-12-31' }).outdated).toBe(false)
    expect(fits({ place: 'Norway', month: '2026-10', on: '2027-01-01' }).outdated).toBe(true)
  })

  it('never warns about a note it does not send', () => {
    expect(fits({ place: 'Sweden', month: '2026-10', on: '2027-06-01' })).toMatchObject({
      sent: false,
      outdated: false,
    })
  })

  it("badges each row in the app's words: Sent and Not sent are new, Outdated is the answer line's", () => {
    expect(rows.map((r) => r.label)).toEqual([
      'Sent',
      'Not sent',
      'Not sent',
      `Sent, marked ${lines.stale.label}`,
    ])
    expect(Object.values(lines).map((l) => l.label)).not.toContain('Sent')
    expect(Object.values(lines).map((l) => l.label)).not.toContain('Not sent')
  })

  it('says why in the note’s own words, with its dates and check date', () => {
    const [sent, sweden, march, late] = rows
    expect(sent!.why).toContain('place and the dates both fit')
    expect(sweden!.why).toContain(`about ${scoped.place}`)
    expect(sweden!.why).toContain('Sweden')
    expect(march!.why).toContain('starts on 4 August 2026')
    expect(march!.why).toContain('March')
    expect(late!.why).toContain(`check date, ${scoped.checkBy}, has passed`)
  })

  it('asks about the months and days it names, and names no person', () => {
    expect(monthWords('2026-10')).toBe('October 2026')
    expect(dayWords('2027-01-02')).toBe('2 January 2027')
    for (const r of rows) {
      expect(person(`${r.label} ${r.why}`), r.why).toBe(false)
      expect(asks).toContain(r.ask)
    }
    expect(row({ place: 'Norway', month: '2026-10' })).toEqual(rows[0])
  })
})

describe('the meaning section', () => {
  it("names the demo's Norway note, its writer, its owner and its check date", () => {
    expect(world.includes(meaning.note.title), meaning.note.title).toBe(true)
    for (const name of [meaning.note.writer, meaning.note.checker])
      expect(world.includes(name), name).toBe(true)
    expect(meaning.note.checkedOn).toBe('3 Oct 2026')
  })

  it('puts the stop in the week that takes in Tuesday 4 August 2026', () => {
    expect(meaning.weeks[meaning.stop]!.monday).toBe('2026-08-03')
    expect(meaning.week(meaning.stop).dates).toBe('3 to 9 Aug, takes in 4 Aug')
    expect(meaning.week(meaning.opening).day).toBe('10 Aug 2026')
  })

  it('tells the note only for weeks from the stop on', () => {
    for (let i = 0; i <= meaning.last; i++) {
      const week = meaning.week(i)
      expect(week.applies, week.day).toBe(i >= meaning.stop)
      if (week.applies) expect(week.says, week.day).toContain('stopped on 4 August')
      else expect(week.says, week.day).toContain('Nothing is written about that week.')
    }
  })

  it('shows no figure: each week is said in words, with no number but a date', () => {
    for (let i = 0; i <= meaning.last; i++) {
      const week = meaning.week(i)
      expect(week.move, week.day).not.toMatch(/\d/)
      expect(week.says.replace('4 August', ''), week.day).not.toMatch(/\d/)
    }
  })
})

describe('the Slack thread that becomes a note', () => {
  it('names the people who own Sales, and an answer line the app has', () => {
    expect(world).toContain(`${checked.owner.name} (owner of Sales`)
    expect(ANSWER_LINES.some((line) => line.label === checked.line)).toBe(true)
  })

  it("quotes its sentence as copied from the message, with the message's link as its source", () => {
    const noted = thread.messages.filter((m) => m.noted)
    expect(noted).toHaveLength(1)
    expect(noted[0]!.text.startsWith(note.quote)).toBe(true)
    const link = new URL(note.source)
    expect(link.protocol).toBe('https:')
    expect(link.hostname.endsWith('.slack.com')).toBe(true)
    expect(link.pathname).toMatch(/^\/archives\/C[A-Z0-9]+\/p\d+$/)
  })

  it('says it is a demonstration with invented people, and that Footnote never reads Slack', () => {
    expect(caption).toContain('A demonstration the page plays, not a recording.')
    expect(caption).toContain('invented')
    expect(caption).toContain(
      'Footnote has no Slack app: you copy the message and its link, and Footnote never reads Slack.',
    )
    expect(steps[0].title).toBe('Copy the message and its link')
    // Elena Ruiz and the Spain story are the section's own, not the demo's.
    expect(world).not.toContain('Elena Ruiz')
    expect(world).not.toContain(note.title)
  })
})

describe('the two chats with Claude', () => {
  const names = {
    terms: [
      { key: 'orders', name: 'Orders' },
      { key: 'norway', name: 'Norway' },
    ],
  }
  const scope = {
    metrics: ['orders'],
    filters: { market: ['norway'] },
    window: { start: '2026-10-01', end: '2026-11-01' },
  }
  /** A recorded answer as a reader sees it: no Markdown marks, one space between words. */
  const plain = (answer: string) => answer.replace(/\*\*/g, '').replace(/\s+/g, ' ')

  it("shows only the recorded answers' words, cut and never changed, in their order", () => {
    for (const [pane, run] of [
      [chats.without, withoutFootnote],
      [chats.withIt, withFootnote],
    ] as const) {
      const answer = plain(run.answer)
      let from = 0
      for (const paragraph of pane.answer as chats.Paragraph[])
        for (const piece of paragraph.runs) {
          const said = chats.words(piece)
          const at = answer.indexOf(said, from)
          expect(at, said).toBeGreaterThanOrEqual(from)
          from = at + said.length
        }
    }
  })

  it('asks the question both runs were asked, and marks one sentence in each answer', () => {
    expect(withoutFootnote.question).toBe(withFootnote.question)
    // The window's Norway question, and why.
    const norway = answers.find((answer) => answer.key === 'norway')!.question
    expect(chats.question).toBe(`${norway.slice(0, -1)}, and why?`)
    for (const pane of [chats.without, chats.withIt]) {
      const marks = (pane.answer as chats.Paragraph[]).flatMap((p) =>
        p.runs.flat().filter((piece) => typeof piece !== 'string'),
      )
      expect(marks).toHaveLength(1)
    }
  })

  it('shows the first line and first note of the reply get_context sent, as the contract words it', () => {
    const reply = withFootnote.get_context
    const said = contextSaid(
      names,
      {
        status: reply.status as 'matched',
        scope,
        issues: [],
        question: withFootnote.question,
        delivered: 5,
        partial: 1,
        cut: 0,
        withheld: [],
        assumed: null,
      },
      contextVoice,
    )
    expect(reply.say).toBe(said.say)
    expect(reply.asked).toBe(scopeWords(names, scope))
    expect(contextOutput.shape.status.options).toContain(reply.status)
    const { footnote } = chats.withIt
    expect(`${footnote.line}. ${footnote.first}`).toBe(
      said.say.split('. ').slice(0, 2).join('. ') + '.',
    )
    expect(ANSWER_LINES.some((line) => line.label === footnote.line)).toBe(true)
    expect(world.includes(footnote.title), footnote.title).toBe(true)
    expect(footnote.title).toBe(answers.find((answer) => answer.key === 'norway')!.notes[0]!.title)
    expect(footnote.role).toBe(ownerRole('Sales'))
  })

  it('names the tools each run called, Footnote first, and counts the calls', () => {
    expect(toolNames).toContain(chats.withIt.footnote.tool)
    expect(withFootnote.calls[0]!.server).toBe('footnote')
    expect(withoutFootnote.calls.some((call) => call.server === 'footnote')).toBe(false)
    expect(chats.withIt.figures).toEqual({ tools: ['load'], calls: 1 })
    expect(chats.without.figures).toEqual({ tools: ['meta', 'load'], calls: 6 })
  })

  it('is paced like the runs, so the chat with Footnote finishes first, inside the take', () => {
    expect(chats.withIt.ms).toBe(withFootnote.duration_ms)
    expect(chats.without.ms).toBe(withoutFootnote.duration_ms)
    expect(chats.withIt.ms).toBeLessThan(chats.without.ms)
    expect(chats.thinking + chats.without.ms).toBeLessThan(chats.length)
  })

  it('names who checked as the role an agent gets, never a person', () => {
    // Only the footnote under the chats names people: it is the note as people see it in the app.
    const { footnote, ...shown } = chats
    const words = JSON.stringify([shown, withFootnote, withoutFootnote])
    for (const answer of answers)
      for (const note of answer.notes)
        for (const who of note.who) if (who.face) expect(words).not.toContain(who.name)
    expect(footnote.who.map((who) => who.name)).toEqual(['Maria Lindqvist', 'Jon Abara'])
  })

  it('puts under them the note the reply named first, as the demo holds it', () => {
    const norway = answers.find((answer) => answer.key === 'norway')!.notes[0]!
    expect(chats.withIt.footnote.title).toBe(withFootnote.get_context.first_item.title)
    expect(chats.footnote).toEqual({ title: norway.title, quote: norway.quote, who: norway.who })
  })
})

describe('the lists under the chats', () => {
  it('lists the seven tools the server has, each once', () => {
    const shown = agents.tools.flatMap((group) => [...group.names])
    expect([...shown].sort()).toEqual([...toolNames].sort())
  })

  it('lists only what is built', () => {
    expect(agents.sources.map((source) => source.name)).toEqual([
      'Cube',
      'dbt MetricFlow',
      'Snowflake',
      'Databricks',
      'Markdown in Git',
      'Google Drive',
    ])
    expect(JSON.stringify(agents)).not.toContain('Notion')
  })
})
