import type { Bridge, Data, DbStatus, KeyStatus } from '../../../shared/types'
import { DEFAULT_PREFS } from '../../../shared/types'
import { localScore } from '../../../shared/score'

declare global {
  interface Window {
    incremental?: Bridge
  }
}

const KEY = 'incremental:data'
const browserDb: DbStatus = { configured: true, source: 'browser', host: 'localStorage (browser preview)' }

/** Browser fallback: localStorage + the local scorer. Used by `npm run web`. */
const web: Bridge = {
  kind: 'web',
  async load() {
    try {
      const raw = localStorage.getItem(KEY)
      return raw ? (JSON.parse(raw) as Data) : null
    } catch {
      return null
    }
  },
  async save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {
      /* storage unavailable — keep running in memory */
    }
  },
  async dbStatus() {
    return browserDb
  },
  async setDb() {
    return browserDb
  },
  async keyStatus(): Promise<KeyStatus> {
    return { hasKey: false, source: null }
  },
  async setKey(): Promise<KeyStatus> {
    return { hasKey: false, source: null }
  },
  async score(req) {
    await new Promise((r) => setTimeout(r, 1400))
    return localScore(req)
  },
  async prefs() {
    return DEFAULT_PREFS
  },
  async setPrefs() {
    return DEFAULT_PREFS
  },
  async menubar() {},
  onMenubar: () => () => {}
}

export const bridge: Bridge = window.incremental ?? web

/** Electron wraps errors thrown in main as "Error invoking remote method 'x': Error: …". */
export const errorText = (err: unknown): string =>
  (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')
