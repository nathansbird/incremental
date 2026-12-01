import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import type { Task } from '../../../shared/types'
import { usePrism } from '../components/Prism'
import { Button, Label, Logo, Pips, Rise, Scale, Screen, Steps, ease, useSubmitKey } from '../components/ui'
import { daysBetween } from '../lib/date'
import { slotColor } from '../lib/palette'
import { load, projectById, tasksFor, useStore, workingOrder } from '../lib/store'
import { uid } from '../lib/text'

/** For each working project, hardest first: what specifically gets done today. */
export function Plan({ date }: { date: string }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const order = workingOrder(day)
  const cursor = Math.min(day.cursor, order.length - 1)
  const id = order[cursor]
  const project = projectById(data, id)!
  const pd = day.projects[id]
  const color = slotColor(project.slot)
  const tasks = tasksFor(day, id)
  const pool = data.backlog.filter((t) => t.projectId === id)
  const last = cursor >= order.length - 1

  const [title, setTitle] = useState('')
  const [diff, setDiff] = useState(3)
  const [showNote, setShowNote] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    setTitle('')
    setShowNote(false)
    input.current?.focus()
  }, [id])

  usePrism({ intensity: 0.34, x: 0.5, y: 0.02, spread: 0.42, angle: 0 })

  const add = () => {
    const t = title.trim()
    if (!t) return
    update((d) => {
      d.days[date].tasks.push({ id: uid(), projectId: id, title: t, difficulty: diff, done: false, createdOn: date })
    })
    setTitle('')
  }

  const pull = (t: Task) =>
    update((d) => {
      d.backlog = d.backlog.filter((b) => b.id !== t.id)
      d.days[date].tasks.push({ ...t, done: false, fate: undefined })
    })

  const dismiss = (t: Task) => update((d) => void (d.backlog = d.backlog.filter((b) => b.id !== t.id)))
  const remove = (t: Task) => update((d) => void (d.days[date].tasks = d.days[date].tasks.filter((x) => x.id !== t.id)))
  const cycle = (t: Task) =>
    update((d) => {
      const x = d.days[date].tasks.find((y) => y.id === t.id)
      if (x) x.difficulty = (x.difficulty % 5) + 1
    })

  const go = (dir: 1 | -1) =>
    update((d) => {
      const dd = d.days[date]
      if (dir === 1 && last) {
        dd.phase = 'brief'
        dd.cursor = 0
      } else if (dir === -1 && cursor === 0) {
        dd.phase = 'center'
        dd.cursor = dd.order.length - 1
      } else dd.cursor = cursor + dir
    })

  const ready = tasks.length > 0
  useSubmitKey(() => go(1), ready)

  return (
    <Screen className="plan">
      <Steps total={order.length} index={cursor} colors={order.map((pid) => slotColor(projectById(data, pid)!.slot))} />
      <AnimatePresence mode="wait">
        <motion.div
          key={id}
          className="col"
          initial={{ opacity: 0, x: 40, filter: 'blur(10px)' }}
          animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, x: -40, filter: 'blur(10px)' }}
          transition={{ duration: 0.7, ease }}
        >
          <header className="plan-head">
            <Logo project={project} size={56} />
            <div>
              <h2 className="title">{project.name}</h2>
              <div className="meta mono">
                <span>urgency {pd.urgency}</span>
                <span>difficulty {pd.difficulty}</span>
                <button className="link" onClick={() => setShowNote((v) => !v)}>
                  {showNote ? 'hide note' : 'note'}
                </button>
              </div>
            </div>
            <div className="plan-load mono">
              <span className="big">{load(tasks)}</span>
              <span>pts</span>
            </div>
          </header>

          <AnimatePresence>
            {showNote && (
              <motion.p
                className="note"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
              >
                {pd.morning}
              </motion.p>
            )}
          </AnimatePresence>

          <Rise i={1} className="composer">
            <input
              ref={input}
              value={title}
              placeholder="What gets done"
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
                  e.preventDefault()
                  add()
                }
                if (e.altKey && /^Digit[1-5]$/.test(e.code)) {
                  e.preventDefault()
                  setDiff(Number(e.code.slice(5)))
                }
              }}
            />
            <Scale label="Difficulty" value={diff} onChange={setDiff} color={color} size="sm" />
          </Rise>

          <ul className="tasks">
            <AnimatePresence initial={false}>
              {tasks.map((t) => (
                <motion.li
                  key={t.id}
                  layout
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 30 }}
                  transition={{ duration: 0.4, ease }}
                  className="task"
                >
                  <span className="task-bar" style={{ background: color }} />
                  <span className="task-title">{t.title}</span>
                  <span className="mono age">{t.createdOn < date ? `${daysBetween(t.createdOn, date)}d` : ''}</span>
                  <button className="pips-btn" onClick={() => cycle(t)} title="Change difficulty">
                    <Pips n={t.difficulty} color={color} />
                  </button>
                  <button className="icon-btn" onClick={() => remove(t)} title="Remove">
                    ×
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>

          {pool.length > 0 && (
            <div className="pool">
              <Label>Carried over</Label>
              <div className="pool-items">
                {pool.map((t) => (
                  <div key={t.id} className="pool-item">
                    <button onClick={() => pull(t)} className="pool-pull">
                      <span>+</span> {t.title}
                      <Pips n={t.difficulty} color={color} />
                      <span className="mono age">{daysBetween(t.createdOn, date)}d</span>
                    </button>
                    <button className="icon-btn" onClick={() => dismiss(t)} title="Let it go">
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="row between foot">
            <Button variant="quiet" onClick={() => go(-1)}>
              Back
            </Button>
            <Button onClick={() => go(1)} disabled={!ready} hint="⌘↵">
              {last ? 'See the day' : 'Next'}
            </Button>
          </div>
        </motion.div>
      </AnimatePresence>
    </Screen>
  )
}
