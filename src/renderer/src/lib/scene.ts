import { useEffect, useSyncExternalStore } from 'react'

/**
 * What the room should feel like right now. The router publishes where the
 * day is; screens publish `energy`. Backdrops read it and never touch app data.
 */
export interface Scene {
  /** day phase, or the overlay/setup screen on top of it */
  phase: 'setup' | 'center' | 'plan' | 'brief' | 'today' | 'gate' | 'review' | 'reveal' | 'closed' | 'projects' | 'history' | 'settings' | 'blank'
  /** color of the project currently in focus (center / plan / review), else null */
  color: string | null
  /** colors of the projects being worked on today, hardest first */
  colors: string[]
  /** share of today's difficulty points done, 0–1 */
  progress: number
  /** today's score once revealed, percent in [-0.5, 1] */
  delta: number | null
  /** 0–2 hint from the screen: ~0.3 while writing, ~0.6 idle, >1 for a burst */
  energy: number
}

let scene: Scene = { phase: 'blank', color: null, colors: [], progress: 0, delta: null, energy: 0.5 }
const subs = new Set<() => void>()

export function setScene(patch: Partial<Scene>) {
  const next = { ...scene, ...patch }
  if (JSON.stringify(next) === JSON.stringify(scene)) return
  scene = next
  const root = document.documentElement
  root.dataset.phase = scene.phase
  root.style.setProperty('--project', scene.color ?? '#ffffff')
  root.style.setProperty('--progress', String(scene.progress))
  subs.forEach((f) => f())
}

export const getScene = (): Scene => scene

const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f))

export const useScene = (): Scene => useSyncExternalStore(subscribe, getScene)

/** A screen's say in how bright the sky is: ~0.3 while writing, ~0.6 at rest, above 1 for a burst. */
export function useEnergy(energy: number) {
  useEffect(() => setScene({ energy }), [energy])
}
