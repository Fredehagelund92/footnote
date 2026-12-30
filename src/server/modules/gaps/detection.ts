import { systemClock, type Clock } from '../../clock.ts'
import type { ScheduledJob } from '../jobs/index.ts'
import { coverAnswered } from './answered.ts'

/**
 * FR-606 cases 1, 3 and 4: topics whose agent calls keep finding nothing, negative feedback, and
 * source definitions that changed under recent topics. Case 2 (report) is counted as it
 * arrives. The function runs as the owner, never reopens a wont_fix gap and is safe to repeat.
 * Then each open missing gap agents are answered on now is covered (FR-609), in the same
 * transaction, so a gap detected and answered at once is never seen open.
 */
export function gapDetectionJob({ clock = systemClock() }: { clock?: Clock } = {}): ScheduledJob {
  return {
    name: 'gaps.detect',
    cron: '*/15 * * * *',
    expectedEverySeconds: 60 * 60,
    async run({ database }) {
      return database.transaction(null, async (tx) => {
        const rows = await tx.query<{ what: string; n: string }>(
          'select what, n from cl_gaps_detect()',
        )
        return {
          detected: Object.fromEntries(rows.map((row) => [row.what, Number(row.n)])),
          covered: await coverAnswered(tx, clock.today()),
        }
      })
    },
  }
}
