import { afterEach, expect, it, vi } from 'vitest'
import { loadDemo, seedDemo } from '../../db/seed/demo.ts'
import { loadStory, norwayStop } from '../../db/seed/story.ts'
import { demoTestQuestions } from '../../db/seed/test-questions.ts'
import { demoDrivers } from '../../db/seed/fixtures/drivers.ts'
import { FIXTURE_TODAY, checkDateOn } from '../../db/seed/fixtures/reference-data.ts'
import { gapFixtures } from '../../db/seed/fixtures/gaps.ts'
import { generateItems, regression } from '../../db/seed/fixtures/items.ts'
import type { LoopTurn } from '../../src/contract/answer.ts'
import exampleAnswers from '../../src/web/api/mock/data/loop-answers-examples.json'
import { answerOf, installAnswers } from '../web/integration/demo-examples.ts'
import { testDatabase } from './support.ts'

const { client, url } = testDatabase()

/*
  The day the demo is installed, and the present its story is told at: two months after the
  fixture library's own today (FIXTURE_TODAY), the day after a Sales note on orders falls due as
  the fixtures write it. The demo must read as it does on FIXTURE_TODAY, so its check dates move
  with the install day; without that, fresh demos from 6 December 2026 answered every question
  about orders Outdated, Norway's included. It is a day already past, since the service stamps
  what people send it (reports from Ask) with the database's clock. The process clock is set years
  after it, so whatever still reads the wall clock instead of the present fails here at once, not
  on the day the calendar reaches a check date.
*/
const installDay = '2026-12-07'
const storyNow = new Date(`${installDay}T15:00:00Z`)
const wallClock = new Date('2031-06-16T10:00:00Z')

afterEach(() => {
  vi.useRealTimers()
})

/*
  The demo's quality history on the bulk seed (db/seed/demo.ts). The seed checks its own story
  (every weekly run passes but the newest Sales one, which fails the regression on its
  note), so a change to the library or to get_context that breaks it fails here. Then the demo's
  present (db/seed/story.ts): what the README shows a new install.
*/
it(
  'adds weekly runs, retrieval passes, gaps and the regression to the bulk seed, then the present',
  {
    timeout: 600_000,
  },
  async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: wallClock, shouldAdvanceTime: true })
    await client.query('reset role')
    await expect(seedDemo(client)).rejects.toThrow('bulk seed of the 1,500 fixture items first')
    await loadDemo(client, { items: generateItems() }, installDay)
    // The check dates fell due as long after the install day as after FIXTURE_TODAY.
    const { rows: due } = await client.query<{ day: string }>(
      `select review_date::text as day from item_versions where item_id = 'itm_ctka1wio'`,
    )
    const written = generateItems().find((item) => item.id === 'itm_ctka1wio')!.reviewDate!
    expect(due).toEqual([{ day: checkDateOn(written, installDay) }])
    expect(written > FIXTURE_TODAY && written < installDay).toBe(true)

    const [counts] = (
      await client.query<{
        questions: number
        runs: number
        passes: number
        gaps: number
        live: boolean
      }>(
        `select (select count(*)::int from golden_questions) as questions,
              (select count(*)::int from eval_runs where kind='scheduled' and state='finished') as runs,
              (select count(*)::int from retrieval_runs) as passes,
              (select count(*)::int from gaps) as gaps,
              (select seq=(select max(seq) from editions) from live_edition) as live`,
      )
    ).rows
    expect(counts).toMatchObject({
      questions: demoTestQuestions.length,
      // Every domain is run each Monday once it has test questions: twelve Mondays for Sales,
      // Marketing and Sandbox, three for Customer value (from 15 September) and one for Paid media
      // (from 2 October).
      runs: 40,
      gaps: gapFixtures.length,
      live: true,
    })
    expect(counts!.passes).toBeGreaterThan(50)

    const { rows: newest } = await client.query<{ day: string; regressions: string[] }>(
      `select (finished_at at time zone 'UTC')::date::text as day,
            summary->'result'->'scorecard'->'regressions' as regressions
       from eval_runs where area_id='area_sales' order by finished_at desc limit 1`,
    )
    expect(newest).toEqual([{ day: '2026-10-05', regressions: [regression.question] }])

    await expect(seedDemo(client)).rejects.toThrow('never replaces them')

    // Its present (db/seed/story.ts), as a new install gets it: what the README shows.
    expect(await loadStory(url, storyNow)).toMatchObject({
      items: 3 + demoDrivers.length,
      suggestions: 3,
    })
    const { rows: norway } = await client.query<{ id: string; area: string }>(
      `select id, area_id as area from v_item_list where title = $1 and status = 'accepted'`,
      [norwayStop.title],
    )
    expect(norway.map((item) => item.area)).toEqual(['area_sales'])
    const { rows: present } = await client.query<{
      waiting: string[]
      conflicts: number
      gap: string
      ask: boolean
      askedAgain: boolean
      saved: number
      alert: string[]
    }>(
      `select (select array_agg(action::text order by action::text) from proposals
                where state = 'submitted' and area_id = 'area_sales') as waiting,
              (select count(*)::int from item_version_conflicts c join item_version_service s
                  on s.version_id = c.version_id and upper_inf(s.editions)) as conflicts,
              (select status::text from gaps where topic_id = (select id from topics
                where key = 'area_sales|metric:orders|val:market/norway|2026-10')) as gap,
              exists (select 1 from setup_marks where step = 'ask') as ask,
              -- The setup's write-and-ask-again step: Ask used after the first item was published.
              (select done_at from setup_marks where step = 'ask') >=
                (select min(e.created_at) from editions e
                   join item_version_service s on s.editions @> e.seq) as "askedAgain",
              (select count(*)::int from saved_questions) as saved,
              (select array_agg(rule order by rule) from alert_raises) as alert`,
    )
    expect(present).toEqual([
      {
        waiting: ['change', 'create', 'retire'],
        conflicts: 1,
        gap: 'resolved',
        ask: true,
        askedAgain: true,
        saved: 4,
        alert: ['disagree', 'saved'],
      },
    ])
    // Every Observability page has something at 7 days: saved questions in all three states,
    // reports from Ask and from agents, answers marked in Ask, and spend this month.
    const { rows: said } = await client.query<{
      results: string[]
      reports: number
      agents: number
      good: number
      wrong: number
      spend: number
    }>(
      `select (select array_agg(r.result order by r.result) from saved_questions q
                cross join lateral (select result from saved_question_results x where x.question_id = q.id
                                     order by x.checked_at desc limit 1) r) as results,
              (select count(*)::int from reports where created_at > $1::timestamptz - interval '7 days') as reports,
              (select count(*)::int from feedback where created_hour > $1::timestamptz - interval '7 days') as agents,
              (select count(*)::int from assistant_ratings
                where verdict = 'helpful' and created_hour >= ($1::timestamptz at time zone 'UTC')::date - 7
                  and created_hour < ($1::timestamptz at time zone 'UTC')::date) as good,
              (select count(*)::int from assistant_ratings
                where verdict = 'wrong' and created_hour >= ($1::timestamptz at time zone 'UTC')::date - 7
                  and created_hour < ($1::timestamptz at time zone 'UTC')::date) as wrong,
              (select sum(cost_micros)::int from llm_spend_monthly
                where month = date_trunc('month', $1::timestamptz at time zone 'UTC')::date) as spend`,
      [storyNow.toISOString()],
    )
    expect(said[0]!.results).toEqual(['changed', 'look', 'same', 'same'])
    expect(said[0]).toMatchObject({ reports: 2, agents: 6, spend: 5_090_000 })
    // Enough each way in the 7 days Feedback counts, up to yesterday, that the share of good
    // answers can show (FR-614): every such week holds five working days.
    expect(said[0]!.good).toBeGreaterThanOrEqual(5)
    expect(said[0]!.wrong).toBeGreaterThanOrEqual(5)
    // What agents asked: every answer line, from the apps people use, and the
    // README's question about orders in Norway answered Checked with the Norway item first, on an
    // install day after a check date as the fixtures write it. The demo still has its Outdated
    // answers: each call is answered at its own hour, and the newest about Germany's last day is
    // Outdated, since the note on it was due for a check a month before the install, as it was
    // before FIXTURE_TODAY.
    const { rows: calls } = await client.query<{
      states: string[]
      families: string[]
      norway: { state: string; first: string }[]
      germany: string
    }>(
      `select (select array_agg(distinct answer_state order by answer_state) from deliveries
                where answer_state is not null) as states,
              (select array_agg(distinct app_family order by app_family) from mcp_requests
                where tool <> 'protocol') as families,
              (select jsonb_agg(distinct jsonb_build_object('state', d.answer_state, 'first', d.delivered->0->>'id'))
                 from deliveries d join topics t on t.id = d.topic_id
                where t.key = 'area_sales|metric:orders|val:market/norway|2026-10') as norway,
              (select d.answer_state from deliveries d join topics t on t.id = d.topic_id
                where t.key = 'area_sales|metric:orders|val:market/germany|2026-11'
                order by d.delivered_hour desc limit 1) as germany`,
    )
    expect(calls[0]!.states).toEqual(
      expect.arrayContaining(['conflict', 'grounded', 'missing', 'stale']),
    )
    expect(calls[0]!.families).toEqual(['chatgpt', 'claude_ai', 'claude_code', 'cursor'])
    expect(calls[0]!.norway).toEqual([{ state: 'grounded', first: norway[0]!.id }])
    expect(calls[0]!.germany).toBe('stale')
  },
)

/*
  The browser demo answers Ask's example questions with turns recorded on this demo
  (tests/web/integration/ask-demo-examples.test.ts), so a reader who asks them in the browser and
  on a local install gets the same answer: here, on the present above, each still answers as
  recorded, in the same state, with as many items applying and the same items in the same order.
  A change to the seed or to how the service answers that moves one fails here; record the turns
  again.
*/
it(
  "answers Ask's example questions as the browser demo shows them",
  { timeout: 120_000 },
  async () => {
    const turns = await installAnswers(url, installDay)
    const recorded = exampleAnswers as unknown as Record<string, LoopTurn>
    expect(Object.keys(turns)).toEqual(Object.keys(recorded))
    for (const [question, turn] of Object.entries(turns))
      expect(answerOf(turn), question).toEqual(answerOf(recorded[question]!))
  },
)
