import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Data, Day, DbStatus, Project, ProjectDay, Task } from '../../../shared/types'
import { DEFAULT_MODEL, DIFFICULTY_STEPS } from '../../../shared/types'
import { Connect } from '../screens/Connect'
import { bridge, errorText } from './bridge'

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
  /** Last save failure, cleared once a save lands. Unsaved edits are retried. */
  saveError: string | null
  /** Save what's pending, forget the stored database, and return to the connect screen. */
  disconnect: () => Promise<void>
}

const Ctx = createContext<Store | null>(null)

type Conn = { state: 'loading' } | { state: 'connect'; status: DbStatus; error?: string } | { state: 'ready' }

export function DataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null)
  const [conn, setConn] = useState<Conn>({ state: 'loading' })
  const [saveError, setSaveError] = useState<string | null>(null)
  const pending = useRef<Data | null>(null)
  const timer = useRef<number>(0)
  const sent = useRef(0)

  const open = useCallback(async () => {
    setConn({ state: 'loading' })
    const status = await bridge.dbStatus()
    if (!status.configured) return setConn({ state: 'connect', status })
    try {
      setData((await bridge.load()) ?? empty())
      setConn({ state: 'ready' })
    } catch (err) {
      setConn({ state: 'connect', status, error: errorText(err) })
    }
  }, [])

  useEffect(() => {
    open()
  }, [open])

  const flush = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current)
    const next = pending.current
    if (!next) return
    pending.current = null
    const id = ++sent.current
    try {
      await bridge.save(next)
      if (id === sent.current) setSaveError(null)
    } catch (err) {
      if (id !== sent.current) return
      pending.current ??= next
      setSaveError(errorText(err))
      timer.current = window.setTimeout(() => void flush().catch(() => {}), 5000)
      throw err
    }
  }, [])

  useEffect(() => {
    const onUnload = () => void flush().catch(() => {})
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [flush])

  const update = useCallback((fn: (draft: Data) => void) => {
    setData((prev) => {
      if (!prev) return prev
      const next = structuredClone(prev)
      fn(next)
      pending.current = next
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void flush().catch(() => {}), 250)
      return next
    })
  }, [flush])

  const disconnect = useCallback(async () => {
    await flush()
    await bridge.setDb(null)
    setData(null)
    await open()
  }, [flush, open])

  if (conn.state === 'loading') return null
  if (conn.state === 'connect')
    return (
      <Connect
        status={conn.status}
        error={conn.error}
        onRetry={open}
        onConnect={async (url) => {
          await bridge.setDb(url)
          await open()
        }}
      />
    )
  if (!data) return null
  return <Ctx.Provider value={{ data, update, saveError, disconnect }}>{children}</Ctx.Provider>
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

/** Hardest first, as a suggestion for what to do first. Ties keep the order they were written in. */
export const byDifficulty = (tasks: Task[]): Task[] => [...tasks].sort((a, b) => b.difficulty - a.difficulty)

export const tasksFor = (day: Day, projectId: string): Task[] => byDifficulty(day.tasks.filter((t) => t.projectId === projectId))

/** The next step up the difficulty scale, wrapping to the easiest. */
export const nextDifficulty = (n: number): number => DIFFICULTY_STEPS[(DIFFICULTY_STEPS.indexOf(n) + 1) % DIFFICULTY_STEPS.length]

export const DEFAULT_DIFFICULTY = 2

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

/** Skipped tasks were let go on purpose, so they never carry over. */
export function moveToBacklog(draft: Data, t: Task) {
  if (t.skipped || draft.backlog.some((b) => b.id === t.id)) return
  draft.backlog.push({ ...t, done: false, fate: undefined })
}

/** What's still part of the day's plan: everything that wasn't skipped. */
export const planned = (tasks: Task[]): Task[] => tasks.filter((t) => !t.skipped)

/** Load in difficulty-points for a day. */
export const load = (tasks: Task[]): number => tasks.reduce((s, t) => s + t.difficulty, 0)
