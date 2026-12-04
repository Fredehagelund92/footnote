/*
  The error bars of the harness's figures (docs/evaluations.md, "Error bars and comparisons"), as
  Miller's "Adding Error Bars to Evals" (2024) gives them. The tries of one case share its
  question, so they are not independent: every figure is first a score a case, the share of its
  tries that passed or whether every try did, and its standard error is that of the mean of those
  scores over the cases, clustered by case. The 95% margin is 1.96 standard errors. Where every
  case scored the same, the spread gives no error at all, so the margin is the rule of three, 3/n:
  the 95% bound on a share no case went against. Two builds or two models are compared case by
  case on the cases both ran, as the mean of the differences and its own margin, which is far
  narrower than the two margins side by side, since a case hard for one is hard for the other.
*/

/** A share with its 95% margin, both from 0 to 1, over `n` cases. */
export type Estimate = { mean: number; margin: number; n: number }

const Z95 = 1.96

/** The mean of some scores, one a case, with the 95% margin clustered by case. */
export function estimate(scores: readonly number[]): Estimate {
  const n = scores.length
  if (!n) return { mean: 0, margin: 0, n }
  const mean = scores.reduce((s, x) => s + x, 0) / n
  const spread = n > 1 ? scores.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) : 0
  const se = Math.sqrt(spread / n)
  return { mean, margin: se > 0 ? Z95 * se : Math.min(1, 3 / n), n }
}

/** A difference of two builds on the same cases, B less A, with its 95% margin. */
export type Paired = Estimate & {
  /** Cases that scored higher on B, and lower. */
  better: number
  worse: number
}

/**
 * B against A on the cases both scored: the mean of each case's difference, with the margin of
 * those differences. Cases only one of them scored are left out.
 */
export function paired(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): Paired {
  const both = [...a.keys()].filter((id) => b.has(id))
  const diffs = both.map((id) => b.get(id)! - a.get(id)!)
  const n = diffs.length
  const mean = n ? diffs.reduce((s, x) => s + x, 0) / n : 0
  const spread = n > 1 ? diffs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) : 0
  const se = Math.sqrt(spread / n)
  return {
    mean,
    // No case moved: the difference is zero, and its margin the rule of three on n cases.
    margin: n ? (se > 0 ? Z95 * se : Math.min(1, 3 / n)) : 0,
    n,
    better: diffs.filter((d) => d > 0).length,
    worse: diffs.filter((d) => d < 0).length,
  }
}

/** Points of a share: 0.62 is 62. */
const points = (x: number) => Math.round(x * 100)

/** A share with its margin, as a report prints it: "62% ± 9". */
export const withMargin = (e: Estimate) =>
  e.n ? `${points(e.mean)}% ± ${points(e.margin)}` : 'no cases'

/** A difference in points with its margin: "+4 points ± 6". */
export const pointsWithMargin = (e: Estimate) => {
  const p = points(e.mean)
  return `${p > 0 ? '+' : ''}${p} points ± ${points(e.margin)}`
}

/** Whether a difference is outside its 95% margin: a real change, not noise. */
export const beyondNoise = (e: Estimate) => e.n > 0 && Math.abs(e.mean) > e.margin
