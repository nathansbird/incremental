import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { usePrism } from '../components/Prism'
import { Button, Label, Logo, Pips, Rise, Screen, ease } from '../components/ui'
import { longDate } from '../lib/date'
import { SPECTRUM, slotColor } from '../lib/palette'
import { load, projectById, tasksFor, useStore, workingOrder } from '../lib/store'
import { uid } from '../lib/text'

/** The working day. Quiet. Check things off; close when done. */
export function Today({ date }: { date: string }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const order = workingOrder(day)
  const resting = day.order.filter((id) => day.projects[id]?.working === false && projectById(data, id))
  const total = load(day.tasks)
  const done = load(day.tasks.filter((t) => t.done))
  const progress = total ? done / total : 0
  const [adding, setAdding] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  usePrism({ intensity: 0.2 + progress * 0.35, x: 0.5, y: 0.0, spread: 0.3 + progress * 0.5, angle: 0 })

  const toggle = (tid: string) =>
    update((d) => {
      const t = d.days[date].tasks.find((x) => x.id === tid)
      if (t) t.done = !t.done
    })

  const add = (pid: string) => {
    const title = draft.trim()
    if (title)
      update((d) => void d.days[date].tasks.push({ id: uid(), projectId: pid, title, difficulty: 3, done: false, createdOn: date }))
    setDraft('')
    setAdding(null)
  }

  return (
    <Screen className="today">
      <div className="col wide">
        <Rise i={0} className="today-head">
          <div>
            <Label>{longDate(date)}</Label>
            <div className="today-progress mono">
              <span className="big">{done}</span>
              <span className="of">/ {total}</span>
            </div>
          </div>
          <Button variant="ghost" onClick={() => update((d) => void ((d.days[date].phase = 'review'), (d.days[date].cursor = 0)))}>
            Close the day
          </Button>
        </Rise>
        <Rise i={1}>
          <div className="bar">
            <motion.div className="bar-fill" style={{ background: SPECTRUM }} animate={{ width: `${progress * 100}%` }} transition={{ duration: 0.9, ease }} />
          </div>
        </Rise>

        <div className="today-grid">
          {order.map((pid, i) => {
            const p = projectById(data, pid)!
            const c = slotColor(p.slot)
            const tasks = tasksFor(day, pid)
            return (
              <Rise key={pid} i={i + 2} className="today-card">
                <div className="today-card-head">
                  <Logo project={p} size={32} />
                  <span className="today-card-name">{p.name}</span>
                  <span className="mono muted">
                    {load(tasks.filter((t) => t.done))}/{load(tasks)}
                  </span>
                </div>
                <ul className="checks">
                  <AnimatePresence initial={false}>
                    {tasks.map((t) => (
                      <motion.li key={t.id} layout className={t.done ? 'done' : ''} onClick={() => toggle(t.id)}>
                        <span className="check" style={{ ['--c' as string]: c }}>
                          <motion.svg viewBox="0 0 16 16" initial={false} animate={{ opacity: t.done ? 1 : 0, scale: t.done ? 1 : 0.5 }}>
                            <motion.path
                              d="M3.5 8.5l3 3 6-7"
                              fill="none"
                              stroke="#000"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              initial={false}
                              animate={{ pathLength: t.done ? 1 : 0 }}
                              transition={{ duration: 0.35, ease }}
                            />
                          </motion.svg>
                        </span>
                        <span className="check-title">{t.title}</span>
                        <Pips n={t.difficulty} color={c} />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
                {adding === pid ? (
                  <input
                    className="inline-add"
                    autoFocus
                    value={draft}
                    placeholder="Add"
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => add(pid)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') add(pid)
                      if (e.key === 'Escape') {
                        setDraft('')
                        setAdding(null)
                      }
                    }}
                  />
                ) : (
                  <button className="add-link" onClick={() => setAdding(pid)}>
                    +
                  </button>
                )}
              </Rise>
            )
          })}
        </div>

        {resting.length > 0 && (
          <Rise i={order.length + 3} className="resting">
            <Label>Resting</Label>
            <div className="row gap">
              {resting.map((id) => (
                <div key={id} className="resting-item" title={projectById(data, id)!.name}>
                  <Logo project={projectById(data, id)!} size={28} />
                </div>
              ))}
            </div>
          </Rise>
        )}
      </div>
    </Screen>
  )
}
