import type { Day, Score, ScoreRequest } from './types'

export const MAX_DELTA = 1
export const MIN_DELTA = -0.2

export const clampDelta = (d: number): number =>
  Math.round(Math.min(MAX_DELTA, Math.max(MIN_DELTA, d)) * 100) / 100

/**
 * Deterministic fallback when Claude isn't available.
 * q ∈ [0,1] blends weighted completion with the three reflection ratings,
 * then maps piecewise: 0 → -0.2%, 0.5 → 0%, 1 → +1%.
 */
export function localScore(req: ScoreRequest): Score {
  const working = req.projects.filter((p) => p.working)
  const tasks = working.flatMap((p) => p.tasks).filter((t) => !t.skipped)
  const total = tasks.reduce((s, t) => s + t.difficulty, 0)
  const done = tasks.filter((t) => t.done).reduce((s, t) => s + t.difficulty, 0)
  const completion = total > 0 ? done / total : null

  const ratings = working.flatMap((p) =>
    [p.ratings.planning, p.ratings.alignment, p.ratings.satisfaction].filter(
      (r): r is number => typeof r === 'number'
    )
  )
  const ratingQ = ratings.length ? ratings.reduce((s, r) => s + (r - 1) / 4, 0) / ratings.length : null

  let q: number
  if (completion !== null && ratingQ !== null) q = 0.5 * completion + 0.5 * ratingQ
  else q = completion ?? ratingQ ?? 0.5

  const delta = clampDelta(q >= 0.5 ? ((q - 0.5) / 0.5) * MAX_DELTA : ((0.5 - q) / 0.5) * MIN_DELTA)

  const headline =
    delta >= 0.85 ? 'A clean day.' : delta >= 0.5 ? 'Real ground taken.' : delta >= 0.15 ? 'Forward.' : delta > -0.15 ? 'Held the line.' : 'Off course.'

  const pct = completion === null ? '—' : `${Math.round(completion * 100)}%`
  const avg = ratings.length ? (ratings.reduce((s, r) => s + r, 0) / ratings.length).toFixed(1) : '—'
  return {
    delta,
    headline,
    rationale: `Scored locally: ${pct} of planned effort completed, reflections averaging ${avg}/5.`,
    source: 'local',
    at: new Date().toISOString()
  }
}

export interface IndexPoint {
  date: string
  delta: number
  value: number
}

/** Compounded index over every scored, closed day. Starts at 1. */
export function indexSeries(days: Record<string, Day>): IndexPoint[] {
  let value = 1
  return Object.values(days)
    .filter((d) => d.phase === 'closed' && d.score && !d.skipped)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => {
      value *= 1 + d.score!.delta / 100
      return { date: d.date, delta: d.score!.delta, value }
    })
}
