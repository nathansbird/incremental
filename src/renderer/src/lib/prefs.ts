import { useSyncExternalStore } from 'react'
import { DEFAULT_PREFS, type Prefs } from '../../../shared/types'
import { bridge } from './bridge'

let prefs: Prefs = DEFAULT_PREFS
const subs = new Set<() => void>()

const set = (next: Prefs) => {
  prefs = next
  subs.forEach((f) => f())
}

void bridge.prefs().then(set)

export const setPrefs = (patch: Partial<Prefs>) => bridge.setPrefs(patch).then(set)

const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f))

/** This Mac's preferences. Defaults until the first read lands. */
export const usePrefs = (): Prefs => useSyncExternalStore(subscribe, () => prefs)
