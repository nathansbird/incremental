import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Data, Day, Project, ProjectDay, SyncStatus, Task } from '../../../shared/types'
import { DIFFICULTY_STEPS } from '../../../shared/types'
import { Connect } from '../screens/Connect'
import { bridge, errorText } from './bridge'

interface Store {
  data: Data
  /** Apply a mutation to a deep copy and persist. */
  update: (fn: (draft: Data) => void) => void
  /** Last save failure, cleared once a save lands. Unsaved edits are retried. */
  saveError: string | null
  sync: SyncStatus
  /** Save what's pending and show the connect screen, to go offline or pick another server. */
  reconnect: () => Promise<void>
}

const Ctx = createContext<Store | null>(null)

type Conn = { state: 'loading' } | { state: 'connect'; cancelable: boolean } | { state: 'ready' }

export function DataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null)
  const [conn, setConn] = useState<Conn>({ state: 'loading' })
  const [sync, setSync] = useState<SyncStatus | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const pending = useRef<Data | null>(null)
  const timer = useRef<number>(0)
  const sent = useRef(0)
  const rev = useRef(0)
  const edits = useRef(0)

  const open = useCallback(async () => {
    setConn({ state: 'loading' })
    const status = await bridge.syncStatus()
    setSync(status)
    if (status.mode === 'none') return setConn({ state: 'connect', cancelable: false })
    const loaded = await bridge.load()
    rev.current = loaded.rev
    setData(loaded.data)
    setConn({ state: 'ready' })
  }, [])

  useEffect(() => {
    open()
    return bridge.onSyncStatus(setSync)
  }, [open])

  const flush = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current)
    const next = pending.current
    if (!next) return
    pending.current = null
    const id = ++sent.current
    try {
      await bridge.save(next, rev.current)
      if (id === sent.current) setSaveError(null)
    } catch (err) {
      if (id !== sent.current) return
      pending.current ??= next
      setSaveError(errorText(err))
      timer.current = window.setTimeout(() => void flush().catch(() => {}), 5000)
      throw err
    }
  }, [])

  /** Adopts what another device wrote. An edit made while loading wins the race, and the refresh tries again. */
  const refresh = useCallback(async (): Promise<void> => {
    await flush().catch(() => {})
    const mark = edits.current
    const loaded = await bridge.load()
    if (edits.current !== mark) {
      window.setTimeout(() => void refresh(), 1000)
      return
    }
    rev.current = loaded.rev
    setData(loaded.data)
  }, [flush])

  useEffect(() => bridge.onRemoteChange(() => void refresh()), [refresh])

  useEffect(() => {
    const onUnload = () => void flush().catch(() => {})
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [flush])

  const update = useCallback(
    (fn: (draft: Data) => void) => {
      edits.current++
      setData((prev) => {
        if (!prev) return prev
        const next = structuredClone(prev)
        fn(next)
        pending.current = next
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => void flush().catch(() => {}), 250)
        return next
      })
    },
    [flush]
  )

  const reconnect = useCallback(async () => {
    await flush()
    setConn({ state: 'connect', cancelable: true })
  }, [flush])

  if (conn.state === 'loading' || !sync) return null
  if (conn.state === 'connect')
    return (
      <Connect
        status={sync}
        onConnect={async (req) => {
          setSync(await bridge.connect(req))
          await open()
        }}
        onCancel={conn.cancelable ? () => setConn({ state: 'ready' }) : undefined}
      />
    )
  if (!data) return null
  return <Ctx.Provider value={{ data, update, saveError, sync, reconnect }}>{children}</Ctx.Provider>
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

/** A brief for this morning that hasn't been read, and centering hasn't started, so it won't cut in mid-flow. */
export function briefDue(data: Data, day: Day): boolean {
  if (day.phase !== 'center' || day.briefRead || !data.briefs[day.date]) return false
  const begun = day.cursor > 0 || Object.values(day.projects).some((pd) => pd.working !== null || pd.readYesterday || pd.morning.trim())
  return !begun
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
