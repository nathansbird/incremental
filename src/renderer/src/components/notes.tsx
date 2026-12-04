import { useCallback, useEffect, useRef, useState } from 'react'
import type { Note, Task } from '../../../shared/types'
import { bridge } from '../lib/bridge'
import { isBlank, notePreview, noteTitle, noteWhen, saveNote, type NoteGroup, type TaskGroup } from '../lib/notes'
import { activeProjects, useStore } from '../lib/store'
import { CloseIcon, MicIcon, PlusIcon, TrashIcon } from './icons'
import { Picker, type PickGroup } from './picker'

const SAVE_MS = 400

const signature = (n: Note): string => JSON.stringify([n.title, n.body, n.projectId ?? null, n.taskId ?? null])

/**
 * One note. The text fields are uncontrolled and written to the store once typing pauses, so a keystroke costs no render.
 * Mount it with the note's id as its key.
 */
export function NoteEditor({
  note,
  tasks,
  index,
  autoFocus = false,
  live = true,
  onClose,
  onGone
}: {
  note: Note
  tasks: TaskGroup[]
  index: Map<string, Task>
  autoFocus?: boolean
  /** false while the editor is kept mounted out of sight; the caret returns when it comes back */
  live?: boolean
  onClose?: () => void
  onGone: () => void
}) {
  const { data, update } = useStore()
  const latest = useRef(note)
  const committed = useRef(signature(note))
  const gone = useRef(false)
  const timer = useRef(0)
  const title = useRef<HTMLInputElement>(null)
  const body = useRef<HTMLTextAreaElement>(null)
  const field = useRef<HTMLElement | null>(null)
  const wasLive = useRef(live)
  const [meta, setMeta] = useState({ projectId: note.projectId, taskId: note.taskId })
  const [confirming, setConfirming] = useState(false)

  const commit = useCallback(() => {
    window.clearTimeout(timer.current)
    const sig = signature(latest.current)
    if (gone.current || sig === committed.current) return
    committed.current = sig
    const next = { ...latest.current, updatedAt: new Date().toISOString() }
    latest.current = next
    update((d) => saveNote(d, next))
  }, [update])

  const edit = (patch: Partial<Note>) => {
    latest.current = { ...latest.current, ...patch }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(commit, SAVE_MS)
  }

  useEffect(() => {
    window.addEventListener('blur', commit)
    // Capture, so the words reach the store before its own unload handler flushes it.
    window.addEventListener('beforeunload', commit, true)
    return () => {
      window.removeEventListener('blur', commit)
      window.removeEventListener('beforeunload', commit, true)
      commit()
    }
  }, [commit])

  useEffect(() => {
    if (autoFocus) title.current?.focus()
  }, [autoFocus])

  useEffect(() => {
    if (live && !wasLive.current) field.current?.focus({ preventScroll: true })
    wasLive.current = live
  }, [live])

  const setTask = (id: string) => {
    const next = { taskId: id || undefined, projectId: index.get(id)?.projectId ?? meta.projectId }
    setMeta(next)
    edit(next)
  }

  const setProject = (id: string) => {
    const attached = meta.taskId ? index.get(meta.taskId) : undefined
    const next = { projectId: id || undefined, taskId: attached?.projectId === id ? meta.taskId : undefined }
    setMeta(next)
    edit(next)
  }

  const toBody = () => {
    const el = body.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }

  const dictate = () => {
    const at = document.activeElement
    if (at !== title.current && at !== body.current) toBody()
    void bridge.dictate()
  }

  const remove = () => {
    gone.current = true
    window.clearTimeout(timer.current)
    update((d) => void (d.notes = d.notes.filter((n) => n.id !== note.id)))
    onGone()
  }

  const stored = data.notes.some((n) => n.id === note.id)
  const projects = activeProjects(data)
  const projectName = (id: string) => data.projects.find((p) => p.id === id)?.name
  const pinned = (id: string | undefined, listed: boolean, title: string) => (id && !listed ? [{ id, title }] : [])

  const taskChoices: PickGroup[] = [
    {
      options: [
        { id: '', title: 'None' },
        ...pinned(meta.taskId, tasks.some((g) => g.tasks.some((t) => t.id === meta.taskId)), index.get(meta.taskId ?? '')?.title ?? 'Removed task')
      ]
    },
    ...tasks.map((g) => ({ label: g.label, options: g.tasks.map((t) => ({ id: t.id, title: t.title, hint: projectName(t.projectId) })) }))
  ]
  const projectChoices: PickGroup[] = [
    {
      options: [
        { id: '', title: 'General' },
        ...pinned(meta.projectId, projects.some((p) => p.id === meta.projectId), projectName(meta.projectId ?? '') ?? 'Removed project'),
        ...projects.map((p) => ({ id: p.id, title: p.name }))
      ]
    }
  ]

  return (
    <div className="nt-editor">
      <div className="nt-meta">
        <Picker label="Task" value={meta.taskId ?? ''} groups={taskChoices} onPick={setTask} />
        <Picker label="Project" value={meta.projectId ?? ''} groups={projectChoices} onPick={setProject} />
        <div className="nt-meta-end">
          {confirming ? (
            <>
              <button className="nt-text-btn" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button className="nt-text-btn danger" autoFocus onClick={remove}>
                Delete note
              </button>
            </>
          ) : (
            <>
              {bridge.kind === 'electron' && (
                <button className="icon-btn nt-icon" title="Dictate" aria-label="Dictate" onMouseDown={(e) => e.preventDefault()} onClick={dictate}>
                  <MicIcon />
                </button>
              )}
              <button className="icon-btn nt-icon" title="Delete note" aria-label="Delete note" onClick={() => (stored || !isBlank(latest.current) ? setConfirming(true) : remove())}>
                <TrashIcon />
              </button>
              {onClose && (
                <button className="nt-text-btn nt-close" onClick={onClose}>
                  <CloseIcon />
                  <span>Close</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <input
        ref={title}
        className="nt-title"
        placeholder="Title"
        defaultValue={note.title}
        onFocus={(e) => (field.current = e.currentTarget)}
        onInput={(e) => edit({ title: e.currentTarget.value })}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' && !e.nativeEvent.isComposing) || e.key === 'ArrowDown') {
            e.preventDefault()
            toBody()
          }
        }}
      />
      <textarea
        ref={body}
        className="nt-body"
        placeholder="Write, or dictate."
        spellCheck
        defaultValue={note.body}
        onFocus={(e) => (field.current = e.currentTarget)}
        onInput={(e) => edit({ body: e.currentTarget.value })}
      />
    </div>
  )
}

/** Notes under their project headings. */
export function NoteGroups({
  groups,
  index,
  today,
  openId,
  onOpen,
  onAdd
}: {
  groups: NoteGroup[]
  index: Map<string, Task>
  today: string
  openId?: string
  onOpen: (n: Note) => void
  onAdd?: (projectId: string) => void
}) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.key || 'general'} className="nt-group">
          <header className="nt-group-head">
            <span className="nt-group-name">{g.name}</span>
            {g.notes.length > 0 && <span className="nt-group-count mono">{g.notes.length}</span>}
            {onAdd && (
              <button className="icon-btn nt-icon" title={`New note in ${g.name}`} aria-label={`New note in ${g.name}`} onClick={() => onAdd(g.key)}>
                <PlusIcon />
              </button>
            )}
          </header>
          {g.notes.length === 0 && <p className="nt-none">No notes yet.</p>}
          {g.notes.map((n) => {
            const task = n.taskId ? index.get(n.taskId)?.title : undefined
            const preview = notePreview(n)
            return (
              <button key={n.id} className={`nt-row ${n.id === openId ? 'on' : ''}`} onClick={() => onOpen(n)}>
                <span className="nt-row-title">{noteTitle(n)}</span>
                <span className="nt-row-when mono">{noteWhen(n.updatedAt, today)}</span>
                {(task || preview) && (
                  <span className="nt-row-preview">
                    {task && <span className="nt-row-task">{task}</span>}
                    {preview}
                  </span>
                )}
              </button>
            )
          })}
        </section>
      ))}
    </>
  )
}
