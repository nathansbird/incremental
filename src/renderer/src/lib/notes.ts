import type { Data, Note, Task } from '../../../shared/types'
import { dateKey, relativeLabel } from './date'
import { uid } from './text'

export interface NoteGroup {
  /** project id, or '' for general notes */
  key: string
  name: string
  notes: Note[]
}

export interface TaskGroup {
  label: string
  tasks: Task[]
}

export const GENERAL = ''

export function blankNote(projectId?: string, taskId?: string): Note {
  const now = new Date().toISOString()
  return { id: uid(), title: '', body: '', ...(projectId && { projectId }), ...(taskId && { taskId }), createdAt: now, updatedAt: now }
}

export const isBlank = (n: Note): boolean => !n.title.trim() && !n.body.trim()

const firstLine = (s: string): string => s.trim().split('\n', 1)[0]

export const noteTitle = (n: Note): string => n.title.trim() || firstLine(n.body).slice(0, 80) || 'Untitled'

/** The body without the line already standing in as the title. */
export function noteBody(n: Note): string {
  const body = n.body.trim()
  return n.title.trim() ? body : body.slice(firstLine(body).length).trim()
}

export const notePreview = (n: Note): string => noteBody(n).slice(0, 220).replace(/\s+/g, ' ')

export const newestFirst = (notes: Note[]): Note[] => [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

/** Inserts or replaces. A note that was never given any words is not stored. */
export function saveNote(draft: Data, note: Note) {
  const i = draft.notes.findIndex((n) => n.id === note.id)
  if (i >= 0) draft.notes[i] = note
  else if (!isBlank(note)) draft.notes.push(note)
}

/** Every task still on record, by id. Ids survive carry-over, so the latest copy wins. */
export function taskIndex(data: Data): Map<string, Task> {
  const m = new Map<string, Task>()
  for (const k of Object.keys(data.days).sort()) for (const t of data.days[k].tasks) m.set(t.id, t)
  for (const t of data.backlog) m.set(t.id, t)
  return m
}

/** Notes by project, newest first within each. `lead` projects come first and always appear; general follows, then the rest. */
export function groupNotes(data: Data, notes: Note[], lead: string[], always: string[] = []): NoteGroup[] {
  const by = new Map<string, Note[]>()
  for (const n of newestFirst(notes)) {
    const k = n.projectId ?? GENERAL
    by.set(k, [...(by.get(k) ?? []), n])
  }
  const name = (id: string) => data.projects.find((p) => p.id === id)?.name ?? 'Removed project'
  const group = (key: string): NoteGroup => ({ key, name: key ? name(key) : 'General', notes: by.get(key) ?? [] })
  const rest = data.projects.map((p) => p.id).filter((id) => !lead.includes(id) && (by.has(id) || always.includes(id)))
  const orphans = [...by.keys()].filter((k) => k && !data.projects.some((p) => p.id === k))
  return [...lead.map(group), ...(by.has(GENERAL) || always.includes(GENERAL) ? [group(GENERAL)] : []), ...[...rest, ...orphans].map(group)]
}

/** Case-insensitive match on the title, body, project and task. */
export function matcher(data: Data, tasks: Map<string, Task>, query: string): (n: Note) => boolean {
  const q = query.trim().toLowerCase()
  if (!q) return () => true
  const names = new Map(data.projects.map((p) => [p.id, p.name]))
  return (n) =>
    [n.title, n.body, n.projectId ? names.get(n.projectId) : 'General', n.taskId ? tasks.get(n.taskId)?.title : '']
      .join('\n')
      .toLowerCase()
      .includes(q)
}

/** "3:42 PM" today, then "Yesterday", "Friday", "Mar 3". */
export function noteWhen(iso: string, today: string): string {
  const d = new Date(iso)
  const k = dateKey(d)
  return k === today ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : relativeLabel(k, today)
}
