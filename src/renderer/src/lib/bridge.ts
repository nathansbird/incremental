import type { Bridge, Data, KeyStatus } from '../../../shared/types'
import { localScore } from '../../../shared/score'

declare global {
  interface Window {
    collide?: Bridge
  }
}

const KEY = 'collide-os:data'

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
  async dataLocation() {
    return 'localStorage (browser preview)'
  },
  async revealData() {}
}

export const bridge: Bridge = window.collide ?? web
