import { motion, useIsPresent } from 'framer-motion'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { ExpandIcon } from '../components/icons'
import { Check, Pips, ease } from '../components/ui'
import { bridge } from '../lib/bridge'
import { useEnergy } from '../lib/scene'
import { byDifficulty, load, planned, projectById, useStore } from '../lib/store'

/** Focus mode: the window shrinks to a floating widget holding only the chosen tasks. Here a click does tick. */
export function Focus({ date, ids, onExit }: { date: string; ids: string[]; onExit: () => void }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const tasks = byDifficulty(planned(day.tasks).filter((t) => ids.includes(t.id)))
  const left = tasks.filter((t) => !t.done).length
  const plan = planned(day.tasks)
  const total = load(plan)
  const inner = useRef<HTMLDivElement>(null)
  const present = useRef(true)
  present.current = useIsPresent()

  useEnergy(0.2 + (total ? load(plan.filter((t) => t.done)) / total : 0) * 0.35)

  useEffect(() => {
    if (tasks.length === 0) onExit()
  }, [tasks.length, onExit])

  // The window is as tall as the list, and follows it as titles wrap or the footer appears.
  useLayoutEffect(() => {
    const el = inner.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      if (present.current) void bridge.float(Math.ceil(el.getBoundingClientRect().height))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const toggle = (tid: string) =>
    update((d) => {
      const t = d.days[date].tasks.find((x) => x.id === tid)
      if (t) t.done = !t.done
    })

  return (
    <motion.main
      className="focus"
      initial={{ opacity: 0, filter: 'blur(10px)' }}
      animate={{ opacity: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, filter: 'blur(10px)' }}
      transition={{ duration: 0.5, ease }}
    >
      <div className="focus-panel">
        <div className="focus-inner" ref={inner}>
          <header className="focus-head">
            <span className="label">Focus</span>
            <span className="focus-tools">
              <span className="mono focus-left">{left ? `${left} left` : 'done'}</span>
              <button className="icon-btn" title="Back to the overview" aria-label="Back to the overview" onClick={onExit}>
                <ExpandIcon />
              </button>
            </span>
          </header>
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
          {left === 0 && tasks.length > 0 && (
            <button className="focus-finish" onClick={onExit}>
              All done. Back to the overview
            </button>
          )}
        </div>
      </div>
    </motion.main>
  )
}
