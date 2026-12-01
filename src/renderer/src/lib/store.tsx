import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Data, Day, Project, ProjectDay, Task } from '../../../shared/types'
import { DEFAULT_MODEL } from '../../../shared/types'
import { bridge } from './bridge'

const empty = (): Data => ({
  version: 1,
  projects: [],
  days: {},
  backlog: [],
  settings: { model: DEFAULT_MODEL }
})

interface Store {
  data: Data
  /** Apply a mutation to a deep copy and persist. */
  update: (fn: (draft: Data) => void) => void
}

const Ctx = createContext<Store | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null)
  const pending = useRef<Data | null>(null)
  const timer = useRef<number>(0)

  useEffect(() => {
    bridge.load().then((d) => setData(d ?? empty()))
  }, [])

  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    if (pending.current) {
      bridge.save(pending.current)
      pending.current = null
    }
  }, [])

  useEffect(() => {
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [flush])

  const update = useCallback((fn: (draft: Data) => void) => {
    setData((prev) => {
      if (!prev) return prev
      const next = structuredClone(prev)
      fn(next)
      pending.current = next
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(flush, 250)
      return next
    })
  }, [flush])

  if (!data) return null
  return <Ctx.Provider value={{ data, update }}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside DataProvider')
  return s
}

// ───────────────────────── day logic ─────────────────────────

export const activeProjects = (data: Data): Project[] => data.projects.filter((p) => !p.archived)

export const projectById = (data: Data, id: string): Project | undefined => data.projects.find((p) => p.id === id)

export const blankProjectDay = (projectId: string): ProjectDay => ({
  projectId,
  working: null,
  urgency: null,
  difficulty: null,
  morning: '',
  night: '',
  ratings: { planning: null, alignment: null, satisfaction: null },
  readYesterday: false
})

export function newDay(data: Data, date: string): Day {
  const order = activeProjects(data).map((p) => p.id)
  return {
    date,
    phase: 'center',
    startedAt: new Date().toISOString(),
    order,
    projects: Object.fromEntries(order.map((id) => [id, blankProjectDay(id)])),
    tasks: [],
    cursor: 0
  }
}

/** Most recent day before `date` that has any writing for `projectId`. */
export function previousEntry(data: Data, date: string, projectId: string): { date: string; pd: ProjectDay } | null {
  const keys = Object.keys(data.days).filter((k) => k < date).sort().reverse()
  for (const k of keys) {
    const pd = data.days[k].projects[projectId]
    if (pd && (pd.morning.trim() || pd.night.trim())) return { date: k, pd }
  }
  return null
}

/** Working projects, hardest first, then most urgent. */
export function workingOrder(day: Day): string[] {
  return day.order
    .filter((id) => day.projects[id]?.working)
    .sort((a, b) => {
      const A = day.projects[a]
      const B = day.projects[b]
      return (B.difficulty ?? 0) - (A.difficulty ?? 0) || (B.urgency ?? 0) - (A.urgency ?? 0)
    })
}

export const tasksFor = (day: Day, projectId: string): Task[] => day.tasks.filter((t) => t.projectId === projectId)

/** The day the app should be dealing with that isn't today: planned but never closed. */
export function pendingDay(data: Data, today: string): Day | null {
  const open = Object.values(data.days)
    .filter((d) => d.date < today && d.phase !== 'closed')
    .sort((a, b) => b.date.localeCompare(a.date))
  return open.find((d) => d.phase === 'today' || d.phase === 'review' || d.phase === 'reveal') ?? null
}

/** Close anything stale that never made it past planning. */
export function sweepAbandoned(draft: Data, today: string) {
  for (const d of Object.values(draft.days)) {
    if (d.date < today && (d.phase === 'center' || d.phase === 'plan' || d.phase === 'brief')) {
      d.phase = 'closed'
      d.skipped = true
      d.closedAt = new Date().toISOString()
      for (const t of d.tasks) if (!t.done) moveToBacklog(draft, t)
    }
  }
}

export function moveToBacklog(draft: Data, t: Task) {
  if (draft.backlog.some((b) => b.id === t.id)) return
  draft.backlog.push({ ...t, done: false, fate: undefined })
}

/** Load in difficulty-points for a day. */
export const load = (tasks: Task[]): number => tasks.reduce((s, t) => s + t.difficulty, 0)
