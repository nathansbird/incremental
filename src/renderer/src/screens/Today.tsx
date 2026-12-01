import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import type { Task } from '../../../shared/types'
import { useEnergy } from '../lib/scene'
import { Button, Label, Pips, Rise, Screen, TitleInput, ease } from '../components/ui'
import { longDate } from '../lib/date'
import { SPECTRUM } from '../lib/palette'
import { DEFAULT_DIFFICULTY, load, nextDifficulty, projectById, tasksFor, useStore, workingOrder } from '../lib/store'
import { uid } from '../lib/text'

type View = 'open' | 'done'

/** The working day. Quiet. Open tasks, hardest first; finished ones step aside into the Completed view. */
export function Today({ date }: { date: string }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const order = workingOrder(day)
  const total = load(day.tasks)
  const done = load(day.tasks.filter((t) => t.done))
  const progress = total ? done / total : 0
  const openCount = day.tasks.filter((t) => !t.done).length
  const doneCount = day.tasks.length - openCount
  const [view, setView] = useState<View>('open')
  const [adding, setAdding] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)

  useEnergy(0.2 + progress * 0.35)

  const edit = (tid: string, fn: (t: Task) => void) =>
    update((d) => {
      const t = d.days[date].tasks.find((x) => x.id === tid)
      if (t) fn(t)
    })
  const toggle = (tid: string) => edit(tid, (t) => (t.done = !t.done))
  const remove = (tid: string) => {
    update((d) => void (d.days[date].tasks = d.days[date].tasks.filter((x) => x.id !== tid)))
    setEditing(null)
  }

  const add = (pid: string) => {
    const title = draft.trim()
    if (title)
      update(
        (d) =>
          void d.days[date].tasks.push({ id: uid(), projectId: pid, title, difficulty: DEFAULT_DIFFICULTY, done: false, createdOn: date })
      )
    setDraft('')
    setAdding(null)
  }

  const cards = order
    .map((pid) => ({ pid, all: tasksFor(day, pid) }))
    .map((c) => ({ ...c, shown: c.all.filter((t) => t.done === (view === 'done')) }))
    .filter((c) => view === 'open' || c.shown.length > 0)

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
        <Rise i={2} className="view-toggle mono">
          <button className={view === 'open' ? 'on' : ''} onClick={() => setView('open')}>
            To do <span className="view-count">{openCount}</span>
          </button>
          <button className={view === 'done' ? 'on' : ''} onClick={() => setView('done')}>
            Completed <span className="view-count">{doneCount}</span>
          </button>
        </Rise>

        <AnimatePresence mode="wait">
          <motion.div
            key={view}
            initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -10, filter: 'blur(6px)' }}
            transition={{ duration: 0.4, ease }}
          >
            {view === 'done' && cards.length === 0 ? (
              <p className="muted">Nothing finished yet.</p>
            ) : (
              <div className="today-grid">
                {cards.map(({ pid, all, shown }, i) => (
                  <Rise key={pid} i={i} className="today-card">
                    <div className="today-card-head">
                      <span className="today-card-name">{projectById(data, pid)!.name}</span>
                      <span className="mono muted">
                        {load(all.filter((t) => t.done))}/{load(all)}
                      </span>
                    </div>
                    <ul className="checks">
                      <AnimatePresence initial={false}>
                        {shown.map((t) => (
                          <motion.li
                            key={t.id}
                            layout
                            className={`${t.done ? 'done' : ''} ${editing === t.id ? 'editing' : ''}`}
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0, transition: { delay: 0.45, duration: 0.35, ease } }}
                            transition={{ duration: 0.35, ease }}
                            onClick={() => editing !== t.id && toggle(t.id)}
                          >
                            <Check done={t.done} />
                            {editing === t.id ? (
                              <>
                                <TitleInput
                                  className="check-title"
                                  value={t.title}
                                  onCommit={(title) => {
                                    edit(t.id, (x) => (x.title = title))
                                    setEditing(null)
                                  }}
                                  onCancel={() => setEditing(null)}
                                />
                                <span className="check-tools">
                                  <button
                                    className="pips-btn"
                                    title="Change difficulty"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => edit(t.id, (x) => (x.difficulty = nextDifficulty(x.difficulty)))}
                                  >
                                    <Pips n={t.difficulty} />
                                  </button>
                                  <button className="icon-btn" title="Remove" onMouseDown={(e) => e.preventDefault()} onClick={() => remove(t.id)}>
                                    ×
                                  </button>
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="check-title">{t.title}</span>
                                <span className="check-tools">
                                  <button
                                    className="edit-btn"
                                    title="Edit"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setEditing(t.id)
                                    }}
                                  >
                                    <PencilIcon />
                                  </button>
                                  <Pips n={t.difficulty} />
                                </span>
                              </>
                            )}
                          </motion.li>
                        ))}
                      </AnimatePresence>
                    </ul>
                    {view === 'open' && all.length > 0 && shown.length === 0 && <p className="muted small all-done">All done here.</p>}
                    {view === 'open' &&
                      (adding === pid ? (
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
                      ))}
                  </Rise>
                ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </Screen>
  )
}

function Check({ done }: { done: boolean }) {
  return (
    <span className="check">
      <motion.svg viewBox="0 0 16 16" initial={false} animate={{ opacity: done ? 1 : 0, scale: done ? 1 : 0.5 }}>
        <motion.path
          d="M3.5 8.5l3 3 6-7"
          fill="none"
          stroke="#000"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: done ? 1 : 0 }}
          transition={{ duration: 0.35, ease }}
        />
      </motion.svg>
    </span>
  )
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
      <path
        d="M10.5 2.5l3 3L6 13l-3.5.5L3 10z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
