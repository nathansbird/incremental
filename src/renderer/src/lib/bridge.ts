import type { Bridge, Data, KeyStatus, SyncStatus } from '../../../shared/types'
import { DEFAULT_MODEL, DEFAULT_PREFS } from '../../../shared/types'
import { localScore } from '../../../shared/score'

declare global {
  interface Window {
    incremental?: Bridge
  }
}

const KEY = 'incremental:data'
const browser: SyncStatus = { mode: 'offline', url: null, source: 'browser', state: 'idle', pending: 0, lastSyncedAt: null, error: null }
const blank: Data = { version: 1, projects: [], days: {}, backlog: [], notes: [], briefs: {}, settings: { model: DEFAULT_MODEL } }

/** Browser fallback: localStorage + the local scorer. Used by `npm run web`. */
const web: Bridge = {
  kind: 'web',
  async load() {
    try {
      const raw = localStorage.getItem(KEY)
      return { data: raw ? { ...blank, ...(JSON.parse(raw) as Data) } : blank, rev: 0 }
    } catch {
      return { data: blank, rev: 0 }
    }
  },
  async save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {
      /* storage unavailable — keep running in memory */
    }
  },
  async syncStatus() {
    return browser
  },
  async connect() {
    return browser
  },
  async syncNow() {
    return browser
  },
  onSyncStatus: () => () => {},
  onRemoteChange: () => () => {},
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
  onMenubar: () => () => {},
  async dictate() {},
  haptic() {},
  onScrollTouch: () => () => {}
}

export const bridge: Bridge = window.incremental ?? web

/** Electron wraps errors thrown in main as "Error invoking remote method 'x': Error: …". */
export const errorText = (err: unknown): string =>
  (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')
