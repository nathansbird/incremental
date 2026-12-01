import { useState } from 'react'
import type { Data, Day } from '../../../shared/types'
import { Donut, type Slice } from '../components/charts'
import { usePrism } from '../components/Prism'
import { Display } from '../looks'
import { Button, Label, Rise, Roll, Screen, useSubmitKey } from '../components/ui'
import { slotColor } from '../lib/palette'
import { load, projectById, tasksFor, useStore, workingOrder } from '../lib/store'

const DEFAULT_NORM = 15

/** Average planned load over the last two weeks of real days. */
export function norm(data: Data, date: string): { value: number; days: number } {
  const past = Object.values(data.days)
    .filter((d) => d.date < date && !d.skipped && d.tasks.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 14)
  if (past.length < 3) return { value: DEFAULT_NORM, days: past.length }
  return { value: past.reduce((s, d) => s + load(d.tasks), 0) / past.length, days: past.length }
}

export function verdict(ratio: number): string {
  if (ratio < 0.7) return 'Light'
  if (ratio < 1.1) return 'Steady'
  if (ratio < 1.45) return 'Heavy'
  return 'Brutal'
}

export function daySlices(data: Data, day: Day): Slice[] {
  return workingOrder(day)
    .map((id) => {
      const p = projectById(data, id)!
      return { id, label: p.name, value: load(tasksFor(day, id)), color: slotColor(p.slot) }
    })
    .filter((s) => s.value > 0)
}

export function Brief({ date }: { date: string }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const slices = daySlices(data, day)
  const total = load(day.tasks)
  const n = norm(data, date)
  const ratio = total / n.value
  const avg = day.tasks.length ? total / day.tasks.length : 0
  const [active, setActive] = useState<string | null>(null)

  usePrism({ intensity: 0.75, x: 0.5, y: 0.08, spread: 0.85, angle: 0 })

  const begin = () => update((d) => void (d.days[date].phase = 'today'))
  useSubmitKey(begin, true)

  return (
    <Screen className="brief">
      <div className="brief-grid">
        <Rise i={0}>
          <Donut
            slices={slices}
            size={360}
            active={active}
            onActive={setActive}
            center={
              <>
                <div className="donut-num mono">
                  <Roll to={total} format={(v) => Math.round(v).toString()} duration={1.4} delay={0.3} />
                </div>
                <div className="label">points</div>
              </>
            }
          />
        </Rise>

        <div className="brief-side">
          <Rise i={1}>
            <Label>Today is</Label>
            <Display className="verdict">{verdict(ratio)}</Display>
          </Rise>
          <Rise i={2} className="stats">
            <div>
              <div className="stat mono">
                <Roll to={ratio} format={(v) => `${v.toFixed(2)}×`} delay={0.5} />
              </div>
              <div className="label">{n.days >= 3 ? `vs ${n.days}-day norm` : 'vs baseline'}</div>
            </div>
            <div>
              <div className="stat mono">{day.tasks.length}</div>
              <div className="label">tasks</div>
            </div>
            <div>
              <div className="stat mono">{avg.toFixed(1)}</div>
              <div className="label">avg difficulty</div>
            </div>
          </Rise>

          <Rise i={3}>
            <ul className="legend">
              {slices.map((s) => {
                const pd = day.projects[s.id]
                return (
                  <li
                    key={s.id}
                    className={active && active !== s.id ? 'dim' : ''}
                    onMouseEnter={() => setActive(s.id)}
                    onMouseLeave={() => setActive(null)}
                  >
                    <span className="swatch" style={{ background: s.color }} />
                    <span className="legend-name">{s.label}</span>
                    <span className="mono legend-meta">
                      U{pd.urgency} D{pd.difficulty}
                    </span>
                    <span className="mono legend-pct">{Math.round((s.value / (total || 1)) * 100)}%</span>
                  </li>
                )
              })}
            </ul>
          </Rise>

          <Rise i={4} className="row end">
            <Button onClick={begin} hint="⌘↵">
              Begin
            </Button>
          </Rise>
        </div>
      </div>
    </Screen>
  )
}
