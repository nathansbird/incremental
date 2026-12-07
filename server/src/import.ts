import pg from 'pg'
import type { RowStore } from '../../src/shared/store'
import type { Data, Day, Task } from '../../src/shared/types'
import { DEFAULT_MODEL } from '../../src/shared/types'

pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v)

type R = Record<string, any>

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v))

/** Reads a database made by the old Postgres-backed app, whichever of its migrations were applied. */
async function read(url: string): Promise<Data> {
  const { hostname } = new URL(url)
  const local = hostname === 'localhost' || hostname === '127.0.0.1'
  const client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false }, connectionTimeoutMillis: 10000 })
  await client.connect()
  try {
    const tables = new Set(
      (await client.query("select table_name from information_schema.tables where table_schema = current_schema()")).rows.map((r) => r.table_name as string)
    )
    const q = async (table: string, order: string): Promise<R[]> => (tables.has(table) ? (await client.query(`select * from ${table} order by ${order}`)).rows : [])

    const settings = await q('settings', 'id')
    const projects = await q('projects', 'sort_order, created_at')
    const days = await q('days', 'date')
    const projectDays = await q('project_days', 'date, project_id')
    const tasks = await q('tasks', 'date, sort_order')
    const backlog = await q('backlog', 'sort_order')
    const notes = await q('notes', 'created_at')
    if (!tables.has('projects')) throw new Error('No projects table here. Is this an Incremental database?')

    const data: Data = {
      version: 1,
      settings: { model: settings[0]?.model ?? DEFAULT_MODEL },
      projects: projects.map((r) => ({
        id: r.id,
        name: r.name,
        ...(r.description && { description: r.description }),
        thesis: r.thesis ?? '',
        slot: r.slot,
        createdAt: iso(r.created_at),
        ...(r.archived && { archived: true })
      })),
      days: {},
      backlog: backlog.map((r): Task => ({ id: r.id, projectId: r.project_id, title: r.title, difficulty: r.difficulty, done: false, createdOn: r.created_on })),
      notes: notes.map((r) => ({
        id: r.id,
        title: r.title ?? '',
        body: r.body ?? '',
        ...(r.project_id && { projectId: r.project_id }),
        ...(r.task_id && { taskId: r.task_id }),
        createdAt: iso(r.created_at),
        updatedAt: iso(r.updated_at)
      })),
      briefs: {}
    }

    for (const r of days) {
      const day: Day = { date: r.date, phase: r.phase, startedAt: iso(r.started_at), order: r.project_order ?? [], projects: {}, tasks: [], cursor: r.cursor_pos ?? 0 }
      if (r.closed_at) day.closedAt = iso(r.closed_at)
      if (r.skipped) day.skipped = true
      if (r.score_delta !== null && r.score_delta !== undefined) {
        day.score = {
          delta: r.score_delta,
          headline: r.score_headline ?? '',
          rationale: r.score_rationale ?? '',
          source: r.score_source,
          ...(r.score_model && { model: r.score_model }),
          at: iso(r.score_at)
        }
      }
      data.days[r.date] = day
    }

    for (const r of projectDays) {
      const day = data.days[r.date]
      if (!day) continue
      day.projects[r.project_id] = {
        projectId: r.project_id,
        working: r.working,
        urgency: r.urgency,
        difficulty: r.difficulty,
        morning: r.morning ?? '',
        night: r.night ?? '',
        ratings: { planning: r.planning, alignment: r.alignment, satisfaction: r.satisfaction },
        readYesterday: !!r.read_yesterday
      }
    }

    for (const r of tasks) {
      data.days[r.date]?.tasks.push({
        id: r.id,
        projectId: r.project_id,
        title: r.title,
        difficulty: r.difficulty,
        done: r.done,
        createdOn: r.created_on,
        ...(r.fate && { fate: r.fate }),
        ...(r.skipped && { skipped: true })
      })
    }
    return data
  } finally {
    await client.end().catch(() => {})
  }
}

export async function importPostgres(store: RowStore, url: string, force: boolean) {
  if (store.live().size && !force) throw new Error('This server already has data. Pass --force to replace it with the Postgres data.')
  const data = await read(url)
  store.edit((draft) => {
    Object.assign(draft, data)
  })
  const days = Object.values(data.days)
  console.log(
    [
      `imported ${data.projects.length} projects`,
      `${days.length} days`,
      `${days.reduce((n, d) => n + Object.keys(d.projects).length, 0)} journal entries`,
      `${days.reduce((n, d) => n + d.tasks.length, 0)} tasks`,
      `${data.backlog.length} backlog tasks`,
      `${data.notes.length} notes`
    ].join(', ')
  )
}
