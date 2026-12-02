import pg from 'pg'
import type { Data, Day, Task } from '../shared/types'
import { DEFAULT_MODEL } from '../shared/types'

pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v)

type Row = Record<string, unknown>

interface Table {
  name: string
  key: string[]
  rows: (d: Data) => Row[]
}

const TABLES: Table[] = [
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
  }
]

type Snapshot = Map<string, Map<string, { row: Row; json: string }>>

function snapshot(data: Data): Snapshot {
  return new Map(
    TABLES.map((t) => [
      t.name,
      new Map(t.rows(data).map((row) => [t.key.map((k) => String(row[k])).join('|'), { row, json: JSON.stringify(row) }]))
    ])
  )
}

function upsert(t: Table, rows: Row[]): pg.QueryConfig {
  const cols = Object.keys(rows[0])
  const values: unknown[] = []
  const tuples = rows.map((r) => `(${cols.map((c) => `$${values.push(r[c])}`).join(', ')})`)
  const updates = cols.filter((c) => !t.key.includes(c)).map((c) => `${c} = excluded.${c}`)
  return {
    text: `insert into ${t.name} (${cols.join(', ')}) values ${tuples.join(', ')} on conflict (${t.key.join(', ')}) do update set ${updates.join(', ')}`,
    values
  }
}

const remove = (t: Table, row: Row): pg.QueryConfig => ({
  text: `delete from ${t.name} where ${t.key.map((k, i) => `${k} = $${i + 1}`).join(' and ')}`,
  values: t.key.map((k) => row[k])
})

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v))

function poolFor(url: string): pg.Pool {
  const { hostname } = new URL(url)
  const local = hostname === 'localhost' || hostname === '127.0.0.1'
  // Railway serves TLS with a self-signed certificate.
  const p = new pg.Pool({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false }, max: 3, connectionTimeoutMillis: 8000 })
  p.on('error', () => {})
  return p
}

let pool: pg.Pool | null = null
let saved: Snapshot | null = null
let chain: Promise<void> = Promise.resolve()
let queued: Data | null = null

export function describe(url: string): string {
  const u = new URL(url)
  return `${u.host}${u.pathname}`
}

/** Throws a readable error unless the URL reaches a database with the schema applied. */
export async function verify(url: string): Promise<void> {
  const p = poolFor(url)
  try {
    await p.query('select 1 from projects limit 1')
  } catch (err) {
    if ((err as { code?: string }).code === '42P01') throw new Error('Connected, but the tables are missing. Run npm run migrate first.')
    throw err
  } finally {
    await p.end().catch(() => {})
  }
}

export async function connect(url: string | null): Promise<void> {
  await settle()
  queued = null
  saved = null
  const old = pool
  pool = url ? poolFor(url) : null
  await old?.end().catch(() => {})
}

export async function load(): Promise<Data> {
  if (!pool) throw new Error('No database.')
  const q = (sql: string) => pool!.query(sql).then((r) => r.rows)
  const [settings, projects, days, projectDays, tasks, backlog] = await Promise.all([
    q('select model from settings where id = 1'),
    q('select * from projects order by sort_order, created_at'),
    q('select * from days order by date'),
    q('select * from project_days'),
    q('select * from tasks order by date, sort_order'),
    q('select * from backlog order by sort_order')
  ])

  const data: Data = {
    version: 1,
    settings: { model: settings[0]?.model ?? DEFAULT_MODEL },
    projects: projects.map((r) => ({
      id: r.id,
      name: r.name,
      ...(r.description && { description: r.description }),
      thesis: r.thesis,
      slot: r.slot,
      createdAt: iso(r.created_at),
      ...(r.archived && { archived: true })
    })),
    days: {},
    backlog: backlog.map(
      (r): Task => ({ id: r.id, projectId: r.project_id, title: r.title, difficulty: r.difficulty, done: false, createdOn: r.created_on })
    )
  }

  for (const r of days) {
    const day: Day = {
      date: r.date,
      phase: r.phase,
      startedAt: iso(r.started_at),
      order: r.project_order,
      projects: {},
      tasks: [],
      cursor: r.cursor_pos
    }
    if (r.closed_at) day.closedAt = iso(r.closed_at)
    if (r.skipped) day.skipped = true
    if (r.score_delta !== null) {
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
      morning: r.morning,
      night: r.night,
      ratings: { planning: r.planning, alignment: r.alignment, satisfaction: r.satisfaction },
      readYesterday: r.read_yesterday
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

  saved = snapshot(data)
  return data
}

/** Writes only the rows that changed since the last load or save, in one transaction. */
async function persist(data: Data): Promise<void> {
  if (!pool) throw new Error('No database.')
  const next = snapshot(data)
  const prev: Snapshot = saved ?? new Map()
  const ops: pg.QueryConfig[] = []

  for (const t of [...TABLES].reverse()) {
    const now = next.get(t.name)!
    for (const [k, { row }] of prev.get(t.name) ?? []) if (!now.has(k)) ops.push(remove(t, row))
  }
  for (const t of TABLES) {
    const was = prev.get(t.name)
    const changed = [...next.get(t.name)!].filter(([k, r]) => was?.get(k)?.json !== r.json).map(([, r]) => r.row)
    if (changed.length) ops.push(upsert(t, changed))
  }
  if (!ops.length) return

  const client = await pool.connect()
  try {
    await client.query('begin')
    for (const op of ops) await client.query(op)
    await client.query('commit')
    saved = next
  } catch (err) {
    await client.query('rollback').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

/** Saves run one at a time; a burst collapses into one write of the newest data. */
export function save(data: Data): Promise<void> {
  queued = data
  const run = chain.then(async () => {
    const d = queued
    queued = null
    if (!d) return
    try {
      await persist(d)
    } catch (err) {
      queued ??= d
      throw err
    }
  })
  chain = run.catch(() => {})
  return run
}

export const settle = (): Promise<void> => chain
