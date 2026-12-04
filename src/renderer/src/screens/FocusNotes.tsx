import { AnimatePresence, motion, type MotionValue } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import type { Note, Task } from '../../../shared/types'
import { PlusIcon } from '../components/icons'
import { NoteEditor } from '../components/notes'
import { Button, Kbd, KbdGroup, ease, sharp } from '../components/ui'
import { blankNote, groupNotes, matcher, noteBody, noteTitle, noteWhen, taskIndex } from '../lib/notes'
import { planned, useStore } from '../lib/store'

const typing = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement

const swap = {
  initial: { opacity: 0, y: 14, filter: 'blur(6px)' },
  animate: { opacity: 1, y: 0, ...sharp, transition: { duration: 0.35, ease } },
  exit: { opacity: 0, y: -10, filter: 'blur(6px)', transition: { duration: 0.15, ease } }
}

/**
 * Notes without leaving focus mode: the focused tasks slide up and this takes their place.
 * It stays mounted while focus mode shows the tasks, so an open note keeps its text, caret and undo history.
 */
export function FocusNotes({
  date,
  tasks,
  shown,
  shift,
  onShow
}: {
  date: string
  tasks: Task[]
  shown: boolean
  /** how far a swipe in progress has dragged the screen */
  shift: MotionValue<string>
  onShow: (shown: boolean) => void
}) {
  const { data } = useStore()
  const [open, setOpen] = useState<{ note: Note; fresh: boolean } | null>(null)
  const [query, setQuery] = useState('')
  const [seen, setSeen] = useState(shown)

  useEffect(() => {
    if (shown) setSeen(true)
  }, [shown])

  const focusKey = [...new Set(tasks.map((t) => t.projectId))].join('|')
  const index = useMemo(() => taskIndex(data), [data])

  const groups = useMemo(() => {
    if (!seen) return []
    const lead = focusKey ? focusKey.split('|') : []
    const found = data.notes.filter(matcher(data, index, query))
    return groupNotes(data, found, query.trim() ? lead.filter((id) => found.some((n) => n.projectId === id)) : lead)
  }, [seen, data, index, focusKey, query])

  const taskGroups = [
    { label: 'In focus', tasks },
    { label: 'Today', tasks: planned(data.days[date].tasks).filter((t) => !tasks.some((f) => f.id === t.id)) }
  ]

  const create = (projectId?: string) => {
    const todo = tasks.filter((t) => !t.done)
    const only = projectId === undefined && todo.length === 1 ? todo[0] : undefined
    const projects = focusKey.split('|')
    setOpen({ note: blankNote(projectId ?? only?.projectId ?? (projects.length === 1 ? projects[0] : undefined), only?.id), fresh: true })
    onShow(true)
  }

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'n' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        create()
      } else if (e.key.toLowerCase() === 'n' && !e.altKey && !shown && !typing(e.target)) {
        e.preventDefault()
        onShow(true)
      } else if (e.key === 'Escape' && shown) onShow(false)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })

  return (
    <motion.main
      className="screen focus-notes"
      inert={!shown}
      initial={false}
      style={{ translate: shift }}
      animate={shown ? { opacity: 1, y: 0, ...sharp } : { opacity: 0, y: 64, filter: 'blur(10px)' }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.6, ease }}
    >
      {seen && (
        <div className={`col wide fn-col ${open ? 'editing' : ''}`}>
          <div className="notes-head">
            <h2 className="title">Notes</h2>
            <div className="row gap">
              {!open && <input className="nt-filter fn-filter" placeholder="Filter" value={query} onChange={(e) => setQuery(e.target.value)} />}
              <Button variant="ghost" onClick={() => onShow(false)} hint={['Esc']}>
                Back to focus
              </Button>
            </div>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            {open ? (
              <motion.div key="note" className="nt-card fn-note" {...swap}>
                <NoteEditor
                  key={open.note.id}
                  note={open.note}
                  tasks={taskGroups}
                  index={index}
                  autoFocus={open.fresh}
                  live={shown}
                  onClose={() => setOpen(null)}
                  onGone={() => setOpen(null)}
                />
              </motion.div>
            ) : (
              <motion.div key="list" className="fn-list" {...swap}>
                <button className="fn-new" onClick={() => create()}>
                  <PlusIcon />
                  <span>New note</span>
                  <KbdGroup>
                    <Kbd>⌘</Kbd>
                    <Kbd>N</Kbd>
                  </KbdGroup>
                </button>
                {groups.map((g) => (
                  <section key={g.key || 'general'} className="fn-group">
                    <header className="fn-group-head">
                      <span className="today-card-name">{g.name}</span>
                      {g.notes.length > 0 && <span className="mono muted small">{g.notes.length}</span>}
                      <button className="icon-btn nt-icon" title={`New note in ${g.name}`} aria-label={`New note in ${g.name}`} onClick={() => create(g.key)}>
                        <PlusIcon />
                      </button>
                    </header>
                    {g.notes.length === 0 ? (
                      <p className="fn-none">No notes yet.</p>
                    ) : (
                      <div className="fn-row">
                        {g.notes.map((n) => {
                          const task = n.taskId ? index.get(n.taskId)?.title : undefined
                          return (
                            <button key={n.id} className="fn-card" onClick={() => setOpen({ note: n, fresh: false })}>
                              <span className="fn-card-title">{noteTitle(n)}</span>
                              <span className="fn-card-body">{noteBody(n).slice(0, 420)}</span>
                              <span className="fn-card-foot mono">
                                <span>{noteWhen(n.updatedAt, date)}</span>
                                {task && <span className="fn-card-task">{task}</span>}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </section>
                ))}
                {query.trim() && groups.length === 0 && <p className="fn-none">Nothing matches.</p>}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </motion.main>
  )
}
