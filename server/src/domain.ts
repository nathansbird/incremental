import { randomUUID } from 'node:crypto'
import { briefErrors } from '../../src/shared/brief'
import type { Data, Day, MorningBrief, Note, Project, Task } from '../../src/shared/types'
import { DIFFICULTY_STEPS } from '../../src/shared/types'

export class HttpError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    message: string
  ) {
    super(message)
  }
}

const notFound = (what: string) => new HttpError(404, `${what} not found.`)

export const uid = (): string => randomUUID().slice(0, 12)

/** The server's calendar date, in its TZ. */
export const today = (): string => new Date().toLocaleDateString('en-CA')

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)

export function checkDifficulty(n: number): number {
  if (!DIFFICULTY_STEPS.includes(n)) throw new HttpError(400, `Difficulty must be one of ${DIFFICULTY_STEPS.join(', ')}.`)
  return n
}

/** A project by id, or by name ignoring case. */
export function findProject(data: Data, ref: string): Project {
  const p = data.projects.find((x) => x.id === ref) ?? data.projects.find((x) => x.name.toLowerCase() === ref.trim().toLowerCase())
  if (!p) throw notFound(`Project "${ref}"`)
  return p
}

export function getDay(data: Data, date: string): Day {
  const day = data.days[date]
  if (!day) throw notFound(`Day ${date}`)
  return day
}

export const latestDate = (data: Data): string | null => Object.keys(data.days).sort().at(-1) ?? null

const projectName = (data: Data, id: string) => data.projects.find((p) => p.id === id)?.name ?? null

const taskView = (data: Data, t: Task) => ({ ...t, project: projectName(data, t.projectId) })

export function daySummary(data: Data, day: Day) {
  const planned = day.tasks.filter((t) => !t.skipped)
  return {
    date: day.date,
    phase: day.phase,
    closed: day.phase === 'closed',
    skipped: !!day.skipped,
    working: Object.values(day.projects)
      .filter((pd) => pd.working)
      .map((pd) => projectName(data, pd.projectId)),
    progress: { planned: planned.length, done: planned.filter((t) => t.done).length },
    score: day.score ? { delta: day.score.delta, headline: day.score.headline } : null
  }
}

export function dayView(data: Data, date: string) {
  const day = getDay(data, date)
  return {
    ...daySummary(data, day),
    startedAt: day.startedAt,
    closedAt: day.closedAt ?? null,
    score: day.score ?? null,
    projects: day.order
      .map((id) => day.projects[id])
      .filter(Boolean)
      .map((pd) => ({ ...pd, project: projectName(data, pd.projectId) })),
    tasks: day.tasks.map((t) => taskView(data, t))
  }
}

export function listDays(data: Data, from?: string, to?: string) {
  return Object.values(data.days)
    .filter((d) => (!from || d.date >= from) && (!to || d.date <= to))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => daySummary(data, d))
}

export interface NewTask {
  project: string
  title: string
  difficulty: number
}

function makeTask(data: Data, input: NewTask, createdOn: string): Task {
  const title = input.title.trim()
  if (!title) throw new HttpError(400, 'Title is required.')
  return { id: uid(), projectId: findProject(data, input.project).id, title, difficulty: checkDifficulty(input.difficulty), done: false, createdOn }
}

export function addDayTask(draft: Data, date: string, input: NewTask): Task {
  const day = draft.days[date]
  if (!day || day.phase === 'closed')
    throw new HttpError(409, `${day ? 'Day ' + date + ' is closed' : 'There is no day ' + date}. Add the task to the backlog instead (POST /v1/backlog).`)
  const task = makeTask(draft, input, date)
  day.tasks.push(task)
  return task
}

export function addBacklog(draft: Data, input: NewTask): Task {
  const task = makeTask(draft, input, today())
  draft.backlog.push(task)
  return task
}

/** Onto the given day, or the most recent day if it's still open, or else the backlog. */
export function addTaskAnywhere(draft: Data, input: NewTask & { date?: string }): { task: Task; placed: 'day' | 'backlog'; date: string | null } {
  if (input.date) return { task: addDayTask(draft, input.date, input), placed: 'day', date: input.date }
  const latest = latestDate(draft)
  if (latest && draft.days[latest].phase !== 'closed') return { task: addDayTask(draft, latest, input), placed: 'day', date: latest }
  return { task: addBacklog(draft, input), placed: 'backlog', date: null }
}

export interface TaskPatch {
  title?: string
  difficulty?: number
  done?: boolean
  skipped?: boolean
}

export function updateTask(draft: Data, date: string, id: string, patch: TaskPatch): Task {
  const task = getDay(draft, date).tasks.find((t) => t.id === id)
  if (!task) throw notFound(`Task ${id} on ${date}`)
  if (patch.title !== undefined) {
    if (!patch.title.trim()) throw new HttpError(400, 'Title cannot be empty.')
    task.title = patch.title.trim()
  }
  if (patch.difficulty !== undefined) task.difficulty = checkDifficulty(patch.difficulty)
  if (patch.done !== undefined) task.done = patch.done
  if (patch.skipped !== undefined) {
    if (patch.skipped) task.skipped = true
    else delete task.skipped
  }
  return task
}

export function deleteTask(draft: Data, date: string, id: string) {
  const day = getDay(draft, date)
  const i = day.tasks.findIndex((t) => t.id === id)
  if (i < 0) throw notFound(`Task ${id} on ${date}`)
  day.tasks.splice(i, 1)
}

export function deleteBacklog(draft: Data, id: string) {
  const i = draft.backlog.findIndex((t) => t.id === id)
  if (i < 0) throw notFound(`Backlog task ${id}`)
  draft.backlog.splice(i, 1)
}

export const backlogView = (data: Data) => data.backlog.map((t) => taskView(data, t))

export function listNotes(data: Data, opts: { project?: string; q?: string }) {
  const projectId = opts.project ? findProject(data, opts.project).id : undefined
  const q = opts.q?.trim().toLowerCase()
  return data.notes
    .filter((n) => !projectId || n.projectId === projectId)
    .filter((n) => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((n) => ({ ...n, project: n.projectId ? projectName(data, n.projectId) : null }))
}

export function getNote(data: Data, id: string): Note {
  const n = data.notes.find((x) => x.id === id)
  if (!n) throw notFound(`Note ${id}`)
  return n
}

export interface NoteInput {
  title?: string
  body?: string
  project?: string | null
  taskId?: string | null
}

function attach(draft: Data, note: Note, input: NoteInput) {
  if (input.project === null) delete note.projectId
  else if (input.project !== undefined) note.projectId = findProject(draft, input.project).id
  if (input.taskId === null) delete note.taskId
  else if (input.taskId !== undefined) {
    const owner = [...Object.values(draft.days).flatMap((d) => d.tasks), ...draft.backlog].find((t) => t.id === input.taskId)
    if (!owner) throw notFound(`Task ${input.taskId}`)
    note.taskId = owner.id
    note.projectId ??= owner.projectId
  }
}

export function createNote(draft: Data, input: NoteInput): Note {
  const now = new Date().toISOString()
  const note: Note = { id: uid(), title: input.title ?? '', body: input.body ?? '', createdAt: now, updatedAt: now }
  attach(draft, note, input)
  draft.notes.push(note)
  return note
}

export function updateNote(draft: Data, id: string, input: NoteInput): Note {
  const note = getNote(draft, id)
  if (input.title !== undefined) note.title = input.title
  if (input.body !== undefined) note.body = input.body
  attach(draft, note, input)
  note.updatedAt = new Date().toISOString()
  return note
}

export function deleteNote(draft: Data, id: string) {
  const i = draft.notes.findIndex((n) => n.id === id)
  if (i < 0) throw notFound(`Note ${id}`)
  draft.notes.splice(i, 1)
}

/** Sets the brief for a morning, replacing one already posted for that date. */
export function postBrief(draft: Data, date: string, body: string): MorningBrief {
  if (!isDate(date)) throw new HttpError(400, 'Date must be YYYY-MM-DD.')
  if (!body.trim()) throw new HttpError(400, 'Body is required.')
  const known = (ref: string) => draft.projects.some((p) => p.id === ref || p.name.toLowerCase() === ref.trim().toLowerCase())
  const errors = briefErrors(body, known)
  if (errors.length) throw new HttpError(400, `The brief was not posted. Fix these blocks and post again:\n${errors.map((e) => `- ${e}`).join('\n')}`)
  const now = new Date().toISOString()
  const brief: MorningBrief = { date, body, createdAt: draft.briefs[date]?.createdAt ?? now, updatedAt: now }
  draft.briefs[date] = brief
  return brief
}

/** Morning and night entries for one project, oldest first. */
export function journal(data: Data, project: string, from?: string, to?: string) {
  const p = findProject(data, project)
  return Object.values(data.days)
    .filter((d) => (!from || d.date >= from) && (!to || d.date <= to))
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((d) => {
      const pd = d.projects[p.id]
      if (!pd || (!pd.morning.trim() && !pd.night.trim())) return []
      return [{ date: d.date, working: pd.working, urgency: pd.urgency, difficulty: pd.difficulty, morning: pd.morning, night: pd.night, ratings: pd.ratings }]
    })
}
