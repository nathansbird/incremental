import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import type { Data, ScoreRequest } from '../../../shared/types'
import { indexSeries, type IndexPoint } from '../../../shared/score'
import { IndexChart } from '../components/charts'
import { usePrism } from '../components/Prism'
import { Button, Label, Roll, Screen, ease, useSubmitKey } from '../components/ui'
import { bridge } from '../lib/bridge'
import { longDate } from '../lib/date'
import { projectById, tasksFor, useStore } from '../lib/store'
import { pct } from '../lib/text'

function buildRequest(data: Data, date: string): ScoreRequest {
  const day = data.days[date]
  const recent = indexSeries(data.days)
    .filter((p) => p.date < date)
    .slice(-10)
    .map(({ date, delta }) => ({ date, delta }))
  return {
    date,
    model: data.settings.model,
    recent,
    projects: day.order
      .filter((id) => projectById(data, id))
      .map((id) => {
        const p = projectById(data, id)!
        const pd = day.projects[id]
        return {
          name: p.name,
          thesis: p.thesis,
          working: !!pd.working,
          urgency: pd.urgency,
          difficulty: pd.difficulty,
          morning: pd.morning,
          night: pd.night,
          ratings: pd.ratings,
          tasks: tasksFor(day, id).map((t) => ({ title: t.title, difficulty: t.difficulty, done: t.done }))
        }
      })
  }
}

/** Compounded pace projected over a working year. */
export function projection(series: IndexPoint[]): number | null {
  const recent = series.slice(-30)
  if (recent.length < 3) return null
  const avg = recent.reduce((s, p) => s + p.delta, 0) / recent.length
  return Math.pow(1 + avg / 100, 250)
}

export function Reveal({ date }: { date: string }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const score = day.score
  const asked = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (score || asked.current) return
    asked.current = true
    bridge
      .score(buildRequest(data, date))
      .then((s) => update((d) => void (d.days[date].score = s)))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [score, data, date, update, attempt])

  // a burst of light as the number lands, then it settles
  const [burst, setBurst] = useState(false)
  useEffect(() => {
    if (!score) return
    setBurst(true)
    const t = window.setTimeout(() => setBurst(false), 1400)
    return () => window.clearTimeout(t)
  }, [score])

  usePrism(
    score
      ? { intensity: burst ? 1.9 : 0.95, x: 0.8, y: 0.06, spread: burst ? 1.25 : 0.95, angle: 0.42 }
      : { intensity: 0.55, x: 0.5, y: 0.36, spread: 0.12, angle: 0 }
  )

  // series as it will be once this day closes
  const before = indexSeries(data.days).filter((p) => p.date < date)
  const prevValue = before.length ? before[before.length - 1].value : 1
  const series: IndexPoint[] = score ? [...before, { date, delta: score.delta, value: prevValue * (1 + score.delta / 100) }] : before
  const value = series.length ? series[series.length - 1].value : 1
  const proj = projection(series)

  const close = () =>
    update((d) => {
      const dd = d.days[date]
      dd.phase = 'closed'
      dd.closedAt = new Date().toISOString()
    })
  useSubmitKey(close, !!score)

  return (
    <Screen className="reveal">
      <AnimatePresence mode="wait">
        {!score ? (
          <motion.div key="measuring" className="measuring" exit={{ opacity: 0, scale: 1.1, filter: 'blur(12px)' }} transition={{ duration: 0.8, ease }}>
            {error ? (
              <>
                <p className="muted">{error}</p>
                <Button variant="ghost" onClick={() => {
                    asked.current = false
                    setError(null)
                    setAttempt((a) => a + 1)
                  }}>
                  Retry
                </Button>
              </>
            ) : (
              <motion.div className="label" animate={{ opacity: [0.25, 1, 0.25] }} transition={{ duration: 2.4, repeat: Infinity }}>
                Measuring
              </motion.div>
            )}
          </motion.div>
        ) : (
          <motion.div key="score" className="col wide reveal-body">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2, duration: 1 }}>
              <Label>{longDate(date)}</Label>
            </motion.div>

            <motion.div
              className={`delta ${score.delta >= 0 ? 'up' : 'down'}`}
              initial={{ opacity: 0, scale: 0.86, filter: 'blur(24px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              transition={{ duration: 1.6, delay: 0.4, ease }}
            >
              <Roll to={score.delta} format={(v) => pct(v)} duration={2.2} delay={0.5} />
            </motion.div>

            <motion.div className="index-line" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 2.1, duration: 0.9, ease }}>
              <span className="label">Index</span>
              <span className="mono index-val">
                <Roll from={prevValue} to={value} format={(v) => v.toFixed(4)} duration={1.6} delay={2.3} />
              </span>
              {proj !== null && (
                <span className="mono muted proj" title="Average of recent days, compounded over 250 workdays">
                  {proj.toFixed(2)}× a year at this pace
                </span>
              )}
            </motion.div>

            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.6, duration: 0.6 }}>
              <IndexChart points={series} height={240} delay={2.7} />
            </motion.div>

            <motion.div className="verdict-text" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 4.2, duration: 1, ease }}>
              {score.headline && <h2 className="title">{score.headline}</h2>}
              <p className="muted">{score.rationale}</p>
            </motion.div>

            <motion.div className="row end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 4.8, duration: 0.8 }}>
              <Button onClick={close} hint="⌘↵">
                Close the day
              </Button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Screen>
  )
}
