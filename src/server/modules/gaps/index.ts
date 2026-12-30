/** Gaps, counts and privacy: topics, week counts, gap detection, notes and a gap's three states. */
export { answeredSince, reopenUnanswered } from './answered.ts'
export { gapDetectionJob } from './detection.ts'
export { createGapsService, gapReportsPerMinute, reportGap, type GapsService } from './service.ts'
