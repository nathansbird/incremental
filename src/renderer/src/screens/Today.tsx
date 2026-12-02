import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState, type ReactNode } from 'react'
import type { Task } from '../../../shared/types'
import { useEnergy } from '../lib/scene'
import { CheckIcon, CircleIcon, CloseIcon, FocusIcon, PencilIcon, RestoreIcon, TrashIcon } from '../components/icons'
import { Button, Check, Label, Pips, Rise, Screen, TitleInput, ease } from '../components/ui'
import { longDate } from '../lib/date'
import { SPECTRUM } from '../lib/palette'
import { DEFAULT_DIFFICULTY, load, nextDifficulty, planned, projectById, tasksFor, useStore, workingOrder } from '../lib/store'
import { uid } from '../lib/text'

type View = 'open' | 'done' | 'skipped'

const viewOf = (t: Task): View => (t.skipped ? 'skipped' : t.done ? 'done' : 'open')

const VIEWS: { view: View; label: string; empty: string }[] = [
  { view: 'open', label: 'To do', empty: '' },
  { view: 'done', label: 'Completed', empty: 'Nothing finished yet.' },
  { view: 'skipped', label: 'Skipped', empty: 'Nothing skipped.' }
]

const count = (n: number) => `${n} ${n === 1 ? 'task' : 'tasks'}`

/** The day at a glance. Tasks are selected here, not ticked: the action bar acts on the selection, and the work itself happens in focus mode. */
export function Today({ date, onFocus }: { date: string; onFocus: (ids: string[]) => void }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const order = workingOrder(day)
  const plan = planned(day.tasks)
  const total = load(plan)
  const done = load(plan.filter((t) => t.done))
  const progress = total ? done / total : 0
  const counts: Record<View, number> = { open: 0, done: 0, skipped: 0 }
  for (const t of day.tasks) counts[viewOf(t)]++

  const [view, setView] = useState<View>('open')
  const [adding, setAdding] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)

  useEnergy(0.2 + progress * 0.35)

  const picked = day.tasks.filter((t) => selected.includes(t.id) && viewOf(t) === view).map((t) => t.id)

  const clear = () => {
    setSelected([])
    setConfirming(false)
  }

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.target instanceof HTMLInputElement) return
      if (confirming) setConfirming(false)
      else setSelected([])
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [confirming])

  const show = (v: View) => {
    setView(v)
    setEditing(null)
    clear()
  }

  const select = (tid: string) => {
    setSelected((s) => (s.includes(tid) ? s.filter((x) => x !== tid) : [...s, tid]))
    setConfirming(false)
  }

  const edit = (tid: string, fn: (t: Task) => void) =>
    update((d) => {
      const t = d.days[date].tasks.find((x) => x.id === tid)
      if (t) fn(t)
    })

  const apply = (fn: (t: Task) => void) => {
    update((d) => {
      for (const t of d.days[date].tasks) if (picked.includes(t.id)) fn(t)
    })
    clear()
  }

  const remove = () => {
    update((d) => void (d.days[date].tasks = d.days[date].tasks.filter((t) => !picked.includes(t.id))))
    clear()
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
    .map((c) => ({ ...c, plan: planned(c.all), shown: c.all.filter((t) => viewOf(t) === view) }))
    .filter((c) => view === 'open' || c.shown.length > 0)

  return (
    <>
      <Screen className="today" onClick={clear}>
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
            {VIEWS.filter((v) => v.view !== 'skipped' || counts.skipped > 0 || view === 'skipped').map((v) => (
              <button key={v.view} className={view === v.view ? 'on' : ''} onClick={() => show(v.view)}>
                {v.label} <span className="view-count">{counts[v.view]}</span>
              </button>
            ))}
          </Rise>

          <AnimatePresence mode="wait">
            <motion.div
              key={view}
              initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -10, filter: 'blur(6px)' }}
              transition={{ duration: 0.4, ease }}
            >
              {cards.length === 0 ? (
                <p className="muted">{VIEWS.find((v) => v.view === view)!.empty}</p>
              ) : (
                <div className="today-grid">
                  {cards.map(({ pid, plan, shown }, i) => (
                    <Rise key={pid} i={i} className="today-card">
                      <div className="today-card-head">
                        <span className="today-card-name">{projectById(data, pid)!.name}</span>
                        <span className="mono muted">
                          {load(plan.filter((t) => t.done))}/{load(plan)}
                        </span>
                      </div>
                      <ul className="checks">
                        <AnimatePresence initial={false}>
                          {shown.map((t) => (
                            <motion.li
                              key={t.id}
                              layout
                              className={[t.done && 'done', t.skipped && 'skipped', editing === t.id && 'editing', picked.includes(t.id) && 'selected']
                                .filter(Boolean)
                                .join(' ')}
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
                              transition={{ duration: 0.35, ease }}
                              onClick={(e) => {
                                e.stopPropagation()
                                if (editing !== t.id) select(t.id)
                              }}
                            >
                              <Check done={t.done} skipped={t.skipped} />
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
                                  <button
                                    className="pips-btn"
                                    title="Change difficulty"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => edit(t.id, (x) => (x.difficulty = nextDifficulty(x.difficulty)))}
                                  >
                                    <Pips n={t.difficulty} />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <span className="check-title">{t.title}</span>
                                  <Pips n={t.difficulty} />
                                </>
                              )}
                            </motion.li>
                          ))}
                        </AnimatePresence>
                      </ul>
                      {view === 'open' && plan.length > 0 && shown.length === 0 && <p className="muted small all-done">All done here.</p>}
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

      <div className="action-dock">
        <AnimatePresence>
          {picked.length > 0 && !editing && (
            <motion.div
              className="action-bar"
              role="toolbar"
              initial={{ opacity: 0, y: 18, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: 18, filter: 'blur(6px)' }}
              transition={{ duration: 0.35, ease }}
            >
              {confirming ? (
                <>
                  <span className="action-text">
                    {view === 'skipped' ? `Remove ${count(picked.length)} for good?` : `Move ${count(picked.length)} to Skipped?`}
                  </span>
                  <button className="action" onClick={() => setConfirming(false)}>
                    Cancel
                  </button>
                  <button className="action confirm" autoFocus onClick={view === 'skipped' ? remove : () => apply((t) => (t.skipped = true))}>
                    {view === 'skipped' ? 'Remove' : 'Delete'}
                  </button>
                </>
              ) : (
                <>
                  <span className="action-count mono">{picked.length} selected</span>
                  {view === 'open' && (
                    <>
                      <Action icon={<CheckIcon />} onClick={() => apply((t) => (t.done = true))}>
                        Mark complete
                      </Action>
                      <Action
                        icon={<FocusIcon />}
                        onClick={() => {
                          onFocus(picked)
                          clear()
                        }}
                      >
                        Focus mode
                      </Action>
                    </>
                  )}
                  {view === 'done' && (
                    <Action icon={<CircleIcon />} onClick={() => apply((t) => (t.done = false))}>
                      Mark incomplete
                    </Action>
                  )}
                  {view === 'skipped' && (
                    <Action icon={<RestoreIcon />} onClick={() => apply((t) => void delete t.skipped)}>
                      Restore
                    </Action>
                  )}
                  {view !== 'skipped' && picked.length === 1 && (
                    <Action icon={<PencilIcon />} onClick={() => setEditing(picked[0])}>
                      Edit
                    </Action>
                  )}
                  <Action icon={<TrashIcon />} onClick={() => setConfirming(true)}>
                    {view === 'skipped' ? 'Remove' : 'Delete'}
                  </Action>
                  <button className="action action-clear" title="Clear selection" aria-label="Clear selection" onClick={clear}>
                    <CloseIcon />
                  </button>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  )
}

function Action({ icon, onClick, children }: { icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <button className="action" onClick={onClick}>
      {icon}
      <span>{children}</span>
    </button>
  )
}
