import { BrowserWindow } from 'electron'
import type { Page } from '../shared/store'
import type { ConnectRequest, ServerInfo, SyncStatus } from '../shared/types'
import * as db from './db'
import { atomicWrite, file, readJson, readSecret, writeSecret } from './files'

interface Target {
  mode: SyncStatus['mode']
  url: string | null
  key: string | null
  source: SyncStatus['source']
}

const configFile = () => file('sync.json')
const keyFile = () => file('server.key')

const INTERVAL = 30_000
const AFTER_SAVE = 1500

let target: Target = { mode: 'none', url: null, key: null, source: null }
let status: SyncStatus = { mode: 'none', url: null, source: null, state: 'idle', pending: 0, lastSyncedAt: null, error: null }
let interval: NodeJS.Timeout | undefined
let soon: NodeJS.Timeout | undefined
let running: Promise<void> | null = null
let again = false

class Failure extends Error {
  constructor(
    readonly state: 'unreachable' | 'rejected' | 'error',
    message: string
  ) {
    super(message)
  }
}

/** Accepts "sync.example.com" as well as a full URL; plain http only for this machine and the local network. */
export function normalizeUrl(input: string): string {
  let raw = input.trim()
  if (!/^https?:\/\//i.test(raw)) raw = `${/^(localhost|127\.|10\.|192\.168\.|[\w-]+\.local)/.test(raw) ? 'http' : 'https'}://${raw}`
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    throw new Error('That doesn’t look like a web address.')
  }
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}`
}

async function call<T>(url: string, key: string, method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${url}${path}`, {
      method,
      headers: { authorization: `Bearer ${key}`, ...(body !== undefined && { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000)
    })
  } catch {
    throw new Failure('unreachable', `Couldn’t reach ${new URL(url).host}.`)
  }
  if (!res.ok) {
    const message = await res
      .json()
      .then((j: { error?: string }) => j.error)
      .catch(() => null)
    if (res.status === 401 || res.status === 403) throw new Failure('rejected', message ?? 'The server rejected the API key.')
    throw new Failure('error', message ?? `The server answered ${res.status} ${res.statusText}.`)
  }
  return (await res.json()) as T
}

const broadcast = (channel: string, payload?: unknown) => {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload)
}

function set(patch: Partial<SyncStatus>) {
  status = {
    ...status,
    ...patch,
    mode: target.mode,
    url: target.url,
    source: target.source,
    pending: target.mode === 'server' ? db.get().pending() : 0
  }
  broadcast('sync:status', status)
}

export const current = (): SyncStatus => status

async function once() {
  if (target.mode !== 'server' || !target.url || !target.key) return
  const { url, key } = target
  const store = db.get()
  set({ state: 'syncing' })
  try {
    const info = await call<ServerInfo>(url, key, 'GET', '/v1/status')
    if (store.meta('server') !== info.instance) {
      store.markAllDirty()
      store.setMeta('cursor', '0')
      store.setMeta('server', info.instance)
    }

    for (let i = 0; i < 100; i++) {
      const page = store.dirty(500)
      if (!page.rows.length) break
      await call(url, key, 'POST', '/v1/sync/push', { rows: page.rows })
      store.clean(page.rows, page.cursor)
      if (!page.more) break
    }

    let cursor = Number(store.meta('cursor') ?? 0)
    let visible = false
    for (let i = 0; i < 1000; i++) {
      const page = await call<Page>(url, key, 'GET', `/v1/sync/pull?since=${cursor}&limit=1000`)
      visible = store.apply(page.rows).visible || visible
      cursor = page.cursor
      store.setMeta('cursor', String(cursor))
      if (!page.more) break
    }

    const at = new Date().toISOString()
    store.setMeta('synced_at', at)
    set({ state: 'idle', error: null, lastSyncedAt: at })
    if (visible) broadcast('data:remote')
  } catch (err) {
    const f = err instanceof Failure ? err : new Failure('error', err instanceof Error ? err.message : String(err))
    set({ state: f.state, error: f.message })
  }
}

/** Runs a sync, or joins the one in flight and makes sure it goes round once more. */
export function sync(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      await once()
    } while (again)
  })().finally(() => {
    running = null
  })
  return running
}

export function afterSave() {
  if (target.mode !== 'server') return
  set({})
  clearTimeout(soon)
  soon = setTimeout(() => void sync(), AFTER_SAVE)
}

/** A nudge from waking up or focusing a window, ignored if a sync happened moments ago. */
export function nudge() {
  if (target.mode !== 'server' || running) return
  const last = status.lastSyncedAt ? Date.parse(status.lastSyncedAt) : 0
  if (Date.now() - last > 10_000) void sync()
}

function schedule() {
  clearInterval(interval)
  clearTimeout(soon)
  if (target.mode === 'server') interval = setInterval(() => void sync(), INTERVAL)
}

export async function init() {
  const store = db.get()
  const envUrl = process.env.INCREMENTAL_SERVER_URL
  const envKey = process.env.INCREMENTAL_API_KEY
  if (envUrl && envKey) {
    target = { mode: 'server', url: normalizeUrl(envUrl), key: envKey, source: 'env' }
  } else {
    const cfg = await readJson<{ mode: 'offline' | 'server'; url?: string }>(configFile())
    const key = cfg?.mode === 'server' ? await readSecret(keyFile()) : null
    if (cfg?.mode === 'server' && cfg.url && key) target = { mode: 'server', url: cfg.url, key, source: 'stored' }
    else if (cfg?.mode === 'offline') target = { mode: 'offline', url: null, key: null, source: 'stored' }
  }
  set({ lastSyncedAt: store.meta('synced_at') })
  schedule()
  if (target.mode === 'server') void sync()
}

export async function connect(req: ConnectRequest): Promise<SyncStatus> {
  if (target.source === 'env') throw new Error('The server is set by INCREMENTAL_SERVER_URL and INCREMENTAL_API_KEY.')
  if (running) await running
  if (req.mode === 'offline') {
    await atomicWrite(configFile(), JSON.stringify({ mode: 'offline' }))
    await writeSecret(keyFile(), null)
    target = { mode: 'offline', url: null, key: null, source: 'stored' }
    schedule()
    set({ state: 'idle', error: null })
    return status
  }

  const url = normalizeUrl(req.url)
  const key = req.key.trim()
  if (!key) throw new Error('Enter the API key.')
  try {
    await call<ServerInfo>(url, key, 'GET', '/v1/status')
  } catch (err) {
    if (err instanceof Failure && err.state === 'error') throw new Error(`${err.message} Is this an Incremental server?`)
    throw err
  }
  await writeSecret(keyFile(), key)
  await atomicWrite(configFile(), JSON.stringify({ mode: 'server', url }))
  target = { mode: 'server', url, key, source: 'stored' }
  schedule()
  await sync()
  return status
}

/** One last push before quitting, if there's anything to push. */
export async function flush() {
  clearInterval(interval)
  clearTimeout(soon)
  if (target.mode === 'server' && db.get().pending() > 0) await sync()
  else if (running) await running
}
