import { useCallback, useEffect } from 'react'
import type { FocusItem } from '../../../shared/types'
import { Button, Check, Label, Pips, Rise, Screen } from '../components/ui'
import { bridge } from '../lib/bridge'
import { useEnergy } from '../lib/scene'
import { byDifficulty, load, planned, projectById, useStore } from '../lib/store'

/** The chosen tasks and how to tick one. Leaves focus mode once none of them are left in the plan. */
function useFocus(date: string, ids: string[], onExit: () => void) {
  const { data, update } = useStore()
  const plan = planned(data.days[date].tasks)
  const tasks = byDifficulty(plan.filter((t) => ids.includes(t.id)))

  useEffect(() => {
    if (tasks.length === 0) onExit()
  }, [tasks.length, onExit])

  const toggle = useCallback(
    (tid: string) =>
      update((d) => {
        const t = d.days[date].tasks.find((x) => x.id === tid)
        if (t) t.done = !t.done
      }),
    [update, date]
  )

  return { data, plan, tasks, toggle }
}

/** Focus mode: the window shows only the chosen tasks. Here a click does tick. */
export function Focus({ date, ids, onExit }: { date: string; ids: string[]; onExit: () => void }) {
  const { data, plan, tasks, toggle } = useFocus(date, ids, onExit)
  const left = tasks.filter((t) => !t.done).length
  const total = load(plan)

  useEnergy(0.2 + (total ? load(plan.filter((t) => t.done)) / total : 0) * 0.35)

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExit()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [onExit])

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

/** Focus mode in the menubar: the window is hidden and main mirrors the chosen tasks under a menubar item. Renders nothing. */
export function MenubarFocus({ date, ids, onExit }: { date: string; ids: string[]; onExit: () => void }) {
  const { data, tasks, toggle } = useFocus(date, ids, onExit)
  const items = JSON.stringify(
    tasks.map(
      (t): FocusItem => ({ id: t.id, title: t.title, project: projectById(data, t.projectId)?.name ?? '', difficulty: t.difficulty, done: t.done })
    )
  )

  useEffect(() => {
    const list: FocusItem[] = JSON.parse(items)
    if (list.length) void bridge.menubar(list)
  }, [items])

  useEffect(() => () => void bridge.menubar(null), [])

  useEffect(() => bridge.onMenubar((e) => (e.type === 'exit' ? onExit() : toggle(e.id))), [onExit, toggle])

  return null
}
