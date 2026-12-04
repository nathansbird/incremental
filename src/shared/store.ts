import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import type { Data } from './types'
import { diff, fromRows, snapshot, TABLE_NAMES, type Change, type Row } from './rows'

/** A whole row as it travels between devices: every field's value and the clock it was last written at. */
export interface SyncRow {
  table: string
  key: string
  data: Row
  clocks: Record<string, string>
}

export interface Page {
  rows: SyncRow[]
  cursor: number
  more: boolean
}

const DELETED = '_deleted'

/*
 * Hybrid logical clock, written as fixed-width base36 so that clocks compare as strings:
 * wall milliseconds, a counter for writes within the same millisecond, and the writing node.
 */
const pack = (wall: number, n: number, node: string) => `${wall.toString(36).padStart(9, '0')}-${n.toString(36).padStart(4, '0')}-${node}`
const unpack = (c: string): [number, number] => {
  const [w, n] = c.split('-')
  return [parseInt(w, 36) || 0, parseInt(n, 36) || 0]
}

interface Stored {
  data: Row
  clocks: Record<string, string>
  dirty: boolean
}

export interface Merged {
  /** rows whose clocks moved, which other devices need to hear about */
  changed: number
  /** a value the app can see changed */
  visible: boolean
}

/** Every row of the document in SQLite, merged field by field with last-writer-wins clocks. */
export class RowStore {
  readonly node: string
  private db: DatabaseSync
  private wall = 0
  private n = 0
  private seq: number

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      pragma journal_mode = wal;
      pragma synchronous = normal;
      pragma busy_timeout = 5000;
      create table if not exists rows (
        tbl text not null,
        key text not null,
        data text not null,
        clocks text not null,
        seq integer not null,
        dirty integer not null default 0,
        primary key (tbl, key)
      );
      create index if not exists rows_seq on rows (seq);
      create table if not exists meta (key text primary key, value text not null);
    `)
    this.node = this.meta('node') ?? this.setMeta('node', randomBytes(6).toString('hex'))
    ;[this.wall, this.n] = unpack(this.meta('clock') ?? '0-0')
    this.seq = Number(this.meta('seq') ?? 0)
  }

  close() {
    this.db.close()
  }

  meta(key: string): string | null {
    const row = this.db.prepare('select value from meta where key = ?').get(key) as { value: string } | undefined
    return row?.value ?? null
  }

  setMeta(key: string, value: string | null): string {
    if (value === null) this.db.prepare('delete from meta where key = ?').run(key)
    else this.db.prepare('insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value').run(key, value)
    return value ?? ''
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('begin')
    try {
      const out = fn()
      this.db.exec('commit')
      return out
    } catch (err) {
      this.db.exec('rollback')
      throw err
    }
  }

  private tick(): string {
    const now = Date.now()
    if (now > this.wall) [this.wall, this.n] = [now, 0]
    else this.n++
    this.setMeta('clock', pack(this.wall, this.n, ''))
    return pack(this.wall, this.n, this.node)
  }

  /** Keeps this node's clock ahead of any clock it has seen, whatever the wall clocks say. */
  private observe(clock: string) {
    const [w, n] = unpack(clock)
    if (w > this.wall || (w === this.wall && n > this.n)) [this.wall, this.n] = [w, n]
  }

  private read(table: string, key: string): Stored | null {
    const r = this.db.prepare('select data, clocks, dirty from rows where tbl = ? and key = ?').get(table, key) as
      | { data: string; clocks: string; dirty: number }
      | undefined
    return r ? { data: JSON.parse(r.data), clocks: JSON.parse(r.clocks), dirty: !!r.dirty } : null
  }

  private merge(table: string, key: string, data: Row, clocks: Record<string, string>, dirty: boolean): Merged {
    const cur = this.read(table, key)
    const next = { data: { ...cur?.data }, clocks: { ...cur?.clocks } }
    let changed = false
    let visible = false
    for (const [f, clock] of Object.entries(clocks)) {
      const was = cur?.clocks[f]
      if (was && was >= clock) continue
      changed = true
      const value = data[f] ?? null
      if (JSON.stringify(next.data[f] ?? null) !== JSON.stringify(value)) visible = true
      next.data[f] = value
      next.clocks[f] = clock
    }
    if (!changed) return { changed: 0, visible: false }
    this.db
      .prepare(
        `insert into rows (tbl, key, data, clocks, seq, dirty) values (?, ?, ?, ?, ?, ?)
         on conflict (tbl, key) do update set data = excluded.data, clocks = excluded.clocks, seq = excluded.seq, dirty = excluded.dirty`
      )
      .run(table, key, JSON.stringify(next.data), JSON.stringify(next.clocks), ++this.seq, cur?.dirty || dirty ? 1 : 0)
    return { changed: 1, visible }
  }

  private finish(results: Merged[]): Merged {
    this.setMeta('seq', String(this.seq))
    return { changed: results.reduce((n, r) => n + r.changed, 0), visible: results.some((r) => r.visible) }
  }

  /** Records edits made here, stamped with one fresh clock. */
  write(changes: Change[], dirty = true): Merged {
    if (!changes.length) return { changed: 0, visible: false }
    return this.transaction(() => {
      const clock = this.tick()
      return this.finish(
        changes.map((c) => {
          const cur = c.deleted ? null : this.read(c.table, c.key)
          const data: Row = c.deleted ? { [DELETED]: true } : { ...c.fields, ...(!cur || cur.data[DELETED] ? { [DELETED]: false } : {}) }
          return this.merge(c.table, c.key, data, Object.fromEntries(Object.keys(data).map((f) => [f, clock])), dirty)
        })
      )
    })
  }

  /** Folds in rows written elsewhere. Unknown tables are refused so a bad client can't fill the store. */
  apply(rows: SyncRow[], dirty = false): Merged {
    for (const r of rows) {
      if (!TABLE_NAMES.has(r.table) || typeof r.key !== 'string' || !r.data || !r.clocks) throw new Error(`Malformed row ${r.table}/${r.key}.`)
    }
    return this.transaction(() =>
      this.finish(
        rows.map((r) => {
          for (const c of Object.values(r.clocks)) this.observe(c)
          return this.merge(r.table, r.key, r.data, r.clocks, dirty)
        })
      )
    )
  }

  /** Live rows by table, tombstones left out. */
  live(): Map<string, Row[]> {
    const out = new Map<string, Row[]>()
    for (const r of this.db.prepare('select tbl, data from rows').all() as { tbl: string; data: string }[]) {
      const data = JSON.parse(r.data) as Row
      if (data[DELETED]) continue
      delete data[DELETED]
      if (!out.has(r.tbl)) out.set(r.tbl, [])
      out.get(r.tbl)!.push(data)
    }
    return out
  }

  load(): Data {
    return fromRows(this.live())
  }

  /** Applies a mutation to the stored document as one write. Used by the server's own API. */
  edit<T>(fn: (draft: Data) => T): T {
    const before = this.load()
    const draft = structuredClone(before)
    const out = fn(draft)
    this.write(diff(snapshot(before), snapshot(draft)), false)
    return out
  }

  private page(sql: string, args: (number | string)[], limit: number): Page {
    const raw = this.db.prepare(sql).all(...args, limit) as { tbl: string; key: string; data: string; clocks: string; seq: number }[]
    return {
      rows: raw.map((r) => ({ table: r.tbl, key: r.key, data: JSON.parse(r.data), clocks: JSON.parse(r.clocks) })),
      cursor: raw.at(-1)?.seq ?? 0,
      more: raw.length === limit
    }
  }

  /** Rows changed after `cursor`, oldest first. */
  since(cursor: number, limit = 500): Page {
    const page = this.page('select tbl, key, data, clocks, seq from rows where seq > ? order by seq limit ?', [cursor], limit)
    return { ...page, cursor: page.cursor || cursor }
  }

  /** Rows edited here that no server has acknowledged. `cursor` is the newest seq among them. */
  dirty(limit = 500): Page {
    return this.page('select tbl, key, data, clocks, seq from rows where dirty = 1 order by seq limit ?', [], limit)
  }

  /** Marks pushed rows clean, unless they were edited again while the push was in flight. */
  clean(rows: SyncRow[], upTo: number) {
    const stmt = this.db.prepare('update rows set dirty = 0 where tbl = ? and key = ? and seq <= ?')
    this.transaction(() => {
      for (const r of rows) stmt.run(r.table, r.key, upTo)
    })
  }

  pending(): number {
    return (this.db.prepare('select count(*) as n from rows where dirty = 1').get() as { n: number }).n
  }

  /** Everything here goes to the next server, as if it had never been pushed. */
  markAllDirty() {
    this.db.exec('update rows set dirty = 1')
  }
}
