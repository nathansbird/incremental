import { useEffect } from 'react'
import { Button, Check, Label, Pips, Rise, Screen } from '../components/ui'
import { useEnergy } from '../lib/scene'
import { byDifficulty, load, planned, projectById, useStore } from '../lib/store'

/** Focus mode: the window shows only the chosen tasks. Here a click does tick. */
export function Focus({ date, ids, onExit }: { date: string; ids: string[]; onExit: () => void }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const tasks = byDifficulty(planned(day.tasks).filter((t) => ids.includes(t.id)))
  const left = tasks.filter((t) => !t.done).length
  const plan = planned(day.tasks)
  const total = load(plan)

  useEnergy(0.2 + (total ? load(plan.filter((t) => t.done)) / total : 0) * 0.35)

  useEffect(() => {
    if (tasks.length === 0) onExit()
  }, [tasks.length, onExit])

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExit()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [onExit])

  const toggle = (tid: string) =>
    update((d) => {
      const t = d.days[date].tasks.find((x) => x.id === tid)
      if (t) t.done = !t.done
    })

  return (
    <Screen className="focus">
      <div className="col narrow">
        <Rise i={0} className="today-head">
          <div>
            <Label>Focus</Label>
            <div className="today-progress mono">
              <span className="big">{left || 'Done'}</span>
              {left > 0 && <span className="of">left</span>}
            </div>
          </div>
          <Button variant={left ? 'ghost' : 'primary'} onClick={onExit}>
            Back to overview
          </Button>
        </Rise>
        <Rise i={1} className="today-card focus-card">
          <ul className="focus-list">
            {tasks.map((t) => (
              <li key={t.id} className={t.done ? 'done' : ''} onClick={() => toggle(t.id)}>
                <Check done={t.done} />
                <span>
                  <span className="check-title">{t.title}</span>
                  <span className="focus-project">{projectById(data, t.projectId)?.name}</span>
                </span>
                <Pips n={t.difficulty} />
              </li>
            ))}
          </ul>
        </Rise>
      </div>
    </Screen>
  )
}
