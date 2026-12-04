import { useEffect, useMemo, useState } from 'react'
import type { Note } from '../../../shared/types'
import { NoteEditor, NoteGroups } from '../components/notes'
import { Button, Screen } from '../components/ui'
import { GENERAL, blankNote, groupNotes, matcher, newestFirst, taskIndex } from '../lib/notes'
import { useEnergy } from '../lib/scene'
import { activeProjects, planned, useStore } from '../lib/store'

/** Every note, general ones first and then by project, with the open one beside the list. */
export function Notes({ today, onDone }: { today: string; onDone: () => void }) {
  const { data } = useStore()
  const [open, setOpen] = useState<{ note: Note; fresh: boolean } | null>(() => {
    const newest = newestFirst(data.notes)[0]
    return newest ? { note: newest, fresh: false } : null
  })
  const [query, setQuery] = useState('')
  useEnergy(0.3)

  const index = useMemo(() => taskIndex(data), [data])
  const filtering = query.trim().length > 0
  const groups = useMemo(() => {
    const shown = data.notes.filter(matcher(data, index, query))
    return groupNotes(data, shown, [], filtering ? [] : [GENERAL, ...activeProjects(data).map((p) => p.id)])
  }, [data, index, query, filtering])

  const day = data.days[today]
  const tasks = useMemo(() => (day ? [{ label: 'Today', tasks: planned(day.tasks) }] : []), [day])

  const create = (projectId?: string) => setOpen({ note: blankNote(projectId || undefined), fresh: true })

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'n' || !(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      create()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  return (
    <Screen className="notes">
      <div className="notes-wrap">
        <div className="notes-head">
          <h2 className="title">Notes</h2>
          <div className="row gap">
            <Button onClick={() => create()} hint={['⌘', 'N']}>
              New note
            </Button>
            <Button variant="ghost" onClick={onDone}>
              Done
            </Button>
          </div>
        </div>
        <div className="notes-frame">
          <aside className="nt-card notes-side">
            <input className="nt-filter" placeholder="Filter" value={query} onChange={(e) => setQuery(e.target.value)} />
            <div className="nt-scroll">
              <NoteGroups
                groups={groups}
                index={index}
                today={today}
                openId={open?.note.id}
                onOpen={(note) => setOpen({ note, fresh: false })}
                onAdd={filtering ? undefined : create}
              />
              {filtering && groups.length === 0 && <p className="nt-none">Nothing matches.</p>}
            </div>
          </aside>
          <section className="nt-card notes-pane">
            {open ? (
              <NoteEditor key={open.note.id} note={open.note} tasks={tasks} index={index} autoFocus={open.fresh} onGone={() => setOpen(null)} />
            ) : (
              <p className="nt-empty muted">Pick a note, or start a new one.</p>
            )}
          </section>
        </div>
      </div>
    </Screen>
  )
}
