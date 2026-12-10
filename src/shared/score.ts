import type { Day, Score, ScoreRequest } from './types'

export const MAX_DELTA = 1
export const MIN_DELTA = -0.2

export const clampDelta = (d: number): number =>
  Math.round(Math.min(MAX_DELTA, Math.max(MIN_DELTA, d)) * 100) / 100

/**
 * Deterministic fallback when Claude isn't available: difficulty-weighted completion of the
 * non-skipped tasks, mapped linearly so that everything done is +1% and nothing done is -0.2%.
 */
export function localScore(req: ScoreRequest): Score {
  const tasks = req.projects.filter((p) => p.working).flatMap((p) => p.tasks).filter((t) => !t.skipped)
  const total = tasks.reduce((s, t) => s + t.difficulty, 0)
  const done = tasks.filter((t) => t.done).reduce((s, t) => s + t.difficulty, 0)
  const completion = total > 0 ? done / total : null

  const delta = completion === null ? 0 : clampDelta(MIN_DELTA + completion * (MAX_DELTA - MIN_DELTA))

  const headline =
    delta >= 0.85 ? 'A clean day.' : delta >= 0.5 ? 'Real ground taken.' : delta >= 0.15 ? 'Forward.' : delta > -0.15 ? 'Held the line.' : 'Off course.'

  return {
    delta,
    headline,
    rationale:
      completion === null
        ? 'Scored locally: no planned tasks to measure.'
        : `Scored locally: ${Math.round(completion * 100)}% of planned effort completed.`,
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
