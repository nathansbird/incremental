import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { serve } from '@hono/node-server'
import { RowStore } from '../../src/shared/store'
import { createApp } from './app'
import { importPostgres } from './import'
import { KeyStore } from './keys'
import { VERSION } from './version'

const dir = resolve(process.env.INCREMENTAL_DATA_DIR ?? './data')
mkdirSync(dir, { recursive: true })
const file = join(dir, 'incremental.db')

const [command = 'serve', ...args] = process.argv.slice(2)

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const usage = `Usage:
  main.mjs [serve]                   run the server
  main.mjs keys create <name>        mint an API key (printed once)
  main.mjs keys list
  main.mjs keys revoke <id>
  main.mjs import-postgres <url> [--force]`

async function run() {
  if (command === 'keys') {
    const keys = new KeyStore(file, undefined)
    const [sub, ...rest] = args
    if (sub === 'create') {
      const name = rest.join(' ').trim() || fail('Usage: keys create <name>')
      const { key, info } = keys.create(name)
      console.log(`${info.id}  ${info.name}\n${key}`)
    } else if (sub === 'list') {
      for (const k of keys.list()) console.log(`${k.id}  ${k.revokedAt ? 'revoked' : 'active '}  last used ${k.lastUsedAt ?? 'never'}  ${k.name}`)
    } else if (sub === 'revoke') {
      if (!keys.revoke(rest[0] ?? '')) fail('No active key with that id.')
      console.log('revoked')
    } else fail(usage)
    keys.close()
    return
  }

  if (command === 'import-postgres') {
    const url = args.find((a) => !a.startsWith('--')) ?? fail('Usage: import-postgres <postgres url> [--force]')
    const store = new RowStore(file)
    try {
      await importPostgres(store, url, args.includes('--force'))
    } catch (err) {
      const e = err as { message?: string; code?: string; errors?: { message?: string }[] }
      fail(`Import failed: ${e.message || e.errors?.[0]?.message || e.code || String(err)}`)
    } finally {
      store.close()
    }
    return
  }

  if (command !== 'serve') fail(usage)

  const store = new RowStore(file)
  const keys = new KeyStore(file, process.env.API_KEY?.trim() || undefined)
  if (!keys.hasRoot && keys.count() === 0)
    console.warn('No API key is set, so every request will be refused. Generate a key in the Incremental app, set it as the API_KEY variable, and restart.')

  const port = Number(process.env.PORT ?? 8787)
  const server = serve({ fetch: createApp(store, keys).fetch, port, hostname: '0.0.0.0' }, () =>
    console.log(`incremental server ${VERSION} listening on :${port}, data in ${dir}`)
  )

  const stop = () => {
    server.close(() => {
      store.close()
      keys.close()
      process.exit(0)
    })
    setTimeout(() => process.exit(0), 5000).unref()
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}

run()
