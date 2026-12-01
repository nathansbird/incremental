// Applies db/migrations/*.sql in filename order, each in its own transaction.
//   npm run migrate              apply pending migrations
//   npm run migrate status       list applied and pending
//   npm run migrate new <name>   create the next numbered file
// Reads INCREMENTAL_DATABASE_URL from the environment or .env.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../db/migrations')
const [command = 'up', ...rest] = process.argv.slice(2)

const files = () =>
  readdirSync(dir)
    .filter((f) => /^\d{4}_[\w-]+\.sql$/.test(f))
    .sort()
    .map((name) => {
      const sql = readFileSync(join(dir, name), 'utf8')
      return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') }
    })

if (command === 'new') {
  const slug = rest.join('_').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
  if (!slug) fail('Usage: npm run migrate new <name>')
  const last = files().at(-1)?.name.slice(0, 4) ?? '0000'
  const name = `${String(Number(last) + 1).padStart(4, '0')}_${slug}.sql`
  writeFileSync(join(dir, name), '')
  console.log(`created db/migrations/${name}`)
  process.exit(0)
}

if (command !== 'up' && command !== 'status') fail(`Unknown command "${command}". Use up, status or new.`)

const url = process.env.INCREMENTAL_DATABASE_URL
if (!url) fail('Set INCREMENTAL_DATABASE_URL in the environment or in .env.')

const { hostname } = new URL(url)
const local = hostname === 'localhost' || hostname === '127.0.0.1'
// Railway serves TLS with a self-signed certificate.
const client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } })

try {
  await client.connect()
  await client.query(`create table if not exists schema_migrations (
    name text primary key,
    checksum text not null,
    applied_at timestamptz not null default now()
  )`)
  // Two runs at once would race on the same files.
  await client.query("select pg_advisory_lock(hashtext('incremental:migrate'))")

  const applied = new Map((await client.query('select name, checksum from schema_migrations')).rows.map((r) => [r.name, r.checksum]))
  const all = files()

  for (const f of all) {
    const was = applied.get(f.name)
    if (was && was !== f.checksum) fail(`${f.name} changed after it was applied. Add a new migration instead.`)
  }
  const known = new Set(all.map((f) => f.name))
  const orphans = [...applied.keys()].filter((n) => !known.has(n))
  if (orphans.length) console.warn(`applied but missing locally: ${orphans.join(', ')}`)

  const pending = all.filter((f) => !applied.has(f.name))

  if (command === 'status') {
    for (const f of all) console.log(`${applied.has(f.name) ? 'applied' : 'pending'}  ${f.name}`)
  } else if (!pending.length) {
    console.log('up to date')
  } else {
    for (const f of pending) {
      try {
        await client.query('begin')
        await client.query(f.sql)
        await client.query('insert into schema_migrations (name, checksum) values ($1, $2)', [f.name, f.checksum])
        await client.query('commit')
        console.log(`applied  ${f.name}`)
      } catch (err) {
        await client.query('rollback').catch(() => {})
        fail(`${f.name} failed and was rolled back: ${err.message}`)
      }
    }
  }
} catch (err) {
  fail(err.message)
} finally {
  await client.end().catch(() => {})
}

function fail(message) {
  console.error(message)
  process.exit(1)
}
