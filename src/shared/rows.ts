import type { Data, Day, Task } from './types'
import { DEFAULT_MODEL } from './types'

/** One flattened record, as stored and synced. Field names match the old Postgres columns. */
export type Row = Record<string, unknown>

export interface Table {
  name: string
  key: string[]
  rows: (d: Data) => Row[]
}

export const TABLES: Table[] = [
  { name: 'settings', key: ['id'], rows: (d) => [{ id: 1, model: d.settings.model }] },
  {
    name: 'projects',
    key: ['id'],
    rows: (d) =>
      d.projects.map((p, i) => ({
        id: p.id,
        name: p.name,
        description: p.description ?? '',
        thesis: p.thesis,
        slot: p.slot,
        sort_order: i,
        created_at: p.createdAt,
        archived: !!p.archived
      }))
  },
  {
    name: 'days',
    key: ['date'],
    rows: (d) =>
      Object.values(d.days).map((x) => ({
        date: x.date,
        phase: x.phase,
        started_at: x.startedAt,
        closed_at: x.closedAt ?? null,
        project_order: x.order,
        cursor_pos: x.cursor,
        skipped: !!x.skipped,
        brief_read: !!x.briefRead,
        score_delta: x.score?.delta ?? null,
        score_headline: x.score?.headline ?? null,
        score_rationale: x.score?.rationale ?? null,
        score_source: x.score?.source ?? null,
        score_model: x.score?.model ?? null,
        score_at: x.score?.at ?? null
      }))
  },
  {
    name: 'project_days',
    key: ['date', 'project_id'],
    rows: (d) =>
      Object.values(d.days).flatMap((x) =>
        Object.values(x.projects).map((pd) => ({
          date: x.date,
          project_id: pd.projectId,
          working: pd.working,
          urgency: pd.urgency,
          difficulty: pd.difficulty,
          morning: pd.morning,
          night: pd.night,
          planning: pd.ratings.planning,
          alignment: pd.ratings.alignment,
          satisfaction: pd.ratings.satisfaction,
          read_yesterday: pd.readYesterday
        }))
      )
  },
  {
    name: 'tasks',
    key: ['date', 'id'],
    rows: (d) =>
      Object.values(d.days).flatMap((x) =>
        x.tasks.map((t, i) => ({
          date: x.date,
          id: t.id,
          sort_order: i,
          project_id: t.projectId,
          title: t.title,
          difficulty: t.difficulty,
          done: t.done,
          created_on: t.createdOn,
          fate: t.fate ?? null,
          skipped: !!t.skipped
        }))
      )
  },
  {
    name: 'backlog',
    key: ['id'],
    rows: (d) =>
      d.backlog.map((t, i) => ({
        id: t.id,
        sort_order: i,
        project_id: t.projectId,
        title: t.title,
        difficulty: t.difficulty,
        created_on: t.createdOn
      }))
  },
  {
    name: 'notes',
    key: ['id'],
    rows: (d) =>
      d.notes.map((n) => ({
        id: n.id,
        project_id: n.projectId ?? null,
        task_id: n.taskId ?? null,
        title: n.title,
        body: n.body,
        created_at: n.createdAt,
        updated_at: n.updatedAt
      }))
  },
  {
    name: 'briefs',
    key: ['date'],
    rows: (d) => Object.values(d.briefs).map((b) => ({ date: b.date, body: b.body, created_at: b.createdAt, updated_at: b.updatedAt }))
  }
]

export const TABLE_NAMES = new Set(TABLES.map((t) => t.name))

export const rowKey = (t: Table, row: Row): string => t.key.map((k) => String(row[k])).join('|')

/** Every row of a document, by table, then by key. */
export type Snapshot = Map<string, Map<string, Row>>

export function snapshot(data: Data): Snapshot {
  return new Map(TABLES.map((t) => [t.name, new Map(t.rows(data).map((row) => [rowKey(t, row), row]))]))
}

/** A row that was written: the fields that changed, or `deleted` for a removal. */
export interface Change {
  table: string
  key: string
  fields: Row
  deleted?: boolean
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** The field-level edits that turn `prev` into `next`. New rows carry every field. */
export function diff(prev: Snapshot, next: Snapshot): Change[] {
  const out: Change[] = []
  for (const t of TABLES) {
    const was = prev.get(t.name) ?? new Map<string, Row>()
    const now = next.get(t.name) ?? new Map<string, Row>()
    for (const [key, row] of now) {
      const old = was.get(key)
      if (!old) {
        out.push({ table: t.name, key, fields: row })
        continue
      }
      const fields: Row = {}
      for (const f of Object.keys(row)) if (!same(row[f], old[f])) fields[f] = row[f]
      if (Object.keys(fields).length) out.push({ table: t.name, key, fields })
    }
    for (const key of was.keys()) if (!now.has(key)) out.push({ table: t.name, key, fields: {}, deleted: true })
  }
  return out
}

const str = (v: unknown): string => String(v)
const num = (v: unknown): number => Number(v)
const cmp = (a: unknown, b: unknown): number => (a === b ? 0 : String(a ?? '') < String(b ?? '') ? -1 : 1)

/** Rebuilds the document from live rows. Rows that point at a missing day are left out. */
export function fromRows(tables: Map<string, Row[]>): Data {
  const get = (name: string) => tables.get(name) ?? []
  const settings = get('settings')[0]
  const projects = [...get('projects')].sort((a, b) => num(a.sort_order) - num(b.sort_order) || cmp(a.created_at, b.created_at))
  const backlog = [...get('backlog')].sort((a, b) => num(a.sort_order) - num(b.sort_order) || cmp(a.id, b.id))
  const notes = [...get('notes')].sort((a, b) => cmp(a.created_at, b.created_at))

  const data: Data = {
    version: 1,
    settings: { model: (settings?.model as string) || DEFAULT_MODEL },
    projects: projects.map((r) => ({
      id: str(r.id),
      name: str(r.name),
      ...(r.description ? { description: str(r.description) } : {}),
      thesis: str(r.thesis ?? ''),
      slot: num(r.slot),
      createdAt: str(r.created_at),
      ...(r.archived ? { archived: true } : {})
    })),
    days: {},
    backlog: backlog.map(
      (r): Task => ({ id: str(r.id), projectId: str(r.project_id), title: str(r.title), difficulty: num(r.difficulty), done: false, createdOn: str(r.created_on) })
    ),
    notes: notes.map((r) => ({
      id: str(r.id),
      title: str(r.title ?? ''),
      body: str(r.body ?? ''),
      ...(r.project_id ? { projectId: str(r.project_id) } : {}),
      ...(r.task_id ? { taskId: str(r.task_id) } : {}),
      createdAt: str(r.created_at),
      updatedAt: str(r.updated_at)
    })),
    briefs: Object.fromEntries(
      get('briefs').map((r) => [str(r.date), { date: str(r.date), body: str(r.body ?? ''), createdAt: str(r.created_at), updatedAt: str(r.updated_at) }])
    )
  }

  for (const r of [...get('days')].sort((a, b) => cmp(a.date, b.date))) {
    const day: Day = {
      date: str(r.date),
      phase: r.phase as Day['phase'],
      startedAt: str(r.started_at),
      order: Array.isArray(r.project_order) ? (r.project_order as string[]) : [],
      projects: {},
      tasks: [],
      cursor: num(r.cursor_pos ?? 0)
    }
    if (r.closed_at) day.closedAt = str(r.closed_at)
    if (r.skipped) day.skipped = true
    if (r.brief_read) day.briefRead = true
    if (r.score_delta !== null && r.score_delta !== undefined) {
      day.score = {
        delta: num(r.score_delta),
        headline: str(r.score_headline ?? ''),
        rationale: str(r.score_rationale ?? ''),
        source: r.score_source as 'claude' | 'local',
        ...(r.score_model ? { model: str(r.score_model) } : {}),
        at: str(r.score_at)
      }
    }
    data.days[day.date] = day
  }

  for (const r of get('project_days')) {
    const day = data.days[str(r.date)]
    if (!day) continue
    day.projects[str(r.project_id)] = {
      projectId: str(r.project_id),
      working: (r.working as boolean | null) ?? null,
      urgency: (r.urgency as number | null) ?? null,
      difficulty: (r.difficulty as number | null) ?? null,
      morning: str(r.morning ?? ''),
      night: str(r.night ?? ''),
      ratings: {
        planning: (r.planning as number | null) ?? null,
        alignment: (r.alignment as number | null) ?? null,
        satisfaction: (r.satisfaction as number | null) ?? null
      },
      readYesterday: !!r.read_yesterday
    }
  }

  for (const r of [...get('tasks')].sort((a, b) => cmp(a.date, b.date) || num(a.sort_order) - num(b.sort_order))) {
    data.days[str(r.date)]?.tasks.push({
      id: str(r.id),
      projectId: str(r.project_id),
      title: str(r.title),
      difficulty: num(r.difficulty),
      done: !!r.done,
      createdOn: str(r.created_on),
      ...(r.fate ? { fate: r.fate as 'carry' | 'drop' } : {}),
      ...(r.skipped ? { skipped: true } : {})
    })
  }

  return data
}
