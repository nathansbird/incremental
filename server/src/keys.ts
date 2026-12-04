import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export interface KeyInfo {
  id: string
  name: string
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

const hash = (key: string) => createHash('sha256').update(key).digest('hex')

interface KeyRow {
  id: string
  name: string
  created_at: string
  last_used_at: string | null
  revoked_at: string | null
}

const info = (r: KeyRow): KeyInfo => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsedAt: r.last_used_at, revokedAt: r.revoked_at })

export class KeyStore {
  private db: DatabaseSync
  private root: Buffer | null
  private touched = new Map<string, number>()

  constructor(path: string, rootKey: string | undefined) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      pragma journal_mode = wal;
      pragma busy_timeout = 5000;
      create table if not exists api_keys (
        id text primary key,
        name text not null,
        hash text not null unique,
        created_at text not null,
        last_used_at text,
        revoked_at text
      );
    `)
    this.root = rootKey ? Buffer.from(hash(rootKey), 'hex') : null
  }

  close() {
    this.db.close()
  }

  get hasRoot(): boolean {
    return !!this.root
  }

  count(): number {
    return (this.db.prepare('select count(*) as n from api_keys where revoked_at is null').get() as { n: number }).n
  }

  create(name: string): { key: string; info: KeyInfo } {
    const key = `inc_${randomBytes(24).toString('base64url')}`
    const id = randomBytes(4).toString('hex')
    const now = new Date().toISOString()
    this.db.prepare('insert into api_keys (id, name, hash, created_at) values (?, ?, ?, ?)').run(id, name, hash(key), now)
    return { key, info: { id, name, createdAt: now, lastUsedAt: null, revokedAt: null } }
  }

  list(): KeyInfo[] {
    return (this.db.prepare('select id, name, created_at, last_used_at, revoked_at from api_keys order by created_at').all() as unknown as KeyRow[]).map(info)
  }

  revoke(id: string): boolean {
    const r = this.db.prepare('update api_keys set revoked_at = ? where id = ? and revoked_at is null').run(new Date().toISOString(), id)
    return Number(r.changes) > 0
  }

  /** The key's id, `root` for API_KEY, or null when the key is unknown or revoked. */
  check(key: string): string | null {
    const h = hash(key)
    if (this.root && timingSafeEqual(this.root, Buffer.from(h, 'hex'))) return 'root'
    const row = this.db.prepare('select id from api_keys where hash = ? and revoked_at is null').get(h) as { id: string } | undefined
    if (!row) return null
    const now = Date.now()
    if (now - (this.touched.get(row.id) ?? 0) > 60_000) {
      this.touched.set(row.id, now)
      this.db.prepare('update api_keys set last_used_at = ? where id = ?').run(new Date(now).toISOString(), row.id)
    }
    return row.id
  }
}
