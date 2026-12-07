import { AnimatePresence } from 'framer-motion'
import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { indexSeries } from '../../shared/score'
import type { SyncStatus } from '../../shared/types'
import { dateKey } from './lib/date'
import { usePrefs } from './lib/prefs'
import { setScene, type Scene } from './lib/scene'
import { DataProvider, activeProjects, briefDue, load, newDay, pendingDay, planned, sweepAbandoned, useStore } from './lib/store'
import Backdrop from './daylight/Backdrop'
import { Brief } from './screens/Brief'
import { Center } from './screens/Center'
import { Focus, MenubarFocus } from './screens/Focus'
import { Closed, Gate, History, Settings } from './screens/Misc'
import { Briefs, Morning } from './screens/Morning'
import { Notes } from './screens/Notes'
import { Plan } from './screens/Plan'
import { Projects } from './screens/Projects'
import { Reveal } from './screens/Reveal'
import { Review } from './screens/Review'
import { Today } from './screens/Today'

type Overlay = null | 'brief' | 'projects' | 'notes' | 'history' | 'settings'

/** The calendar day, re-checked on focus so an overnight window rolls over. */
function useToday(): string {
  const [today, setToday] = useState(dateKey())
  useEffect(() => {
    const tick = () => setToday(dateKey())
    const i = window.setInterval(tick, 30_000)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(i)
      window.removeEventListener('focus', tick)
    }
  }, [])
  return today
}

function Router() {
  const { data, update, sync, saveError } = useStore()
  const today = useToday()
  const [overlay, setOverlay] = useState<Overlay>(null)
  const noProjects = activeProjects(data).length === 0
  const [setup, setSetup] = useState(noProjects)
  const pending = pendingDay(data, today)
  const day = data.days[today]
  const [focus, setFocus] = useState<string[] | null>(null)
  const canFocus = !setup && !pending && day?.phase === 'today'
  const focusing = !!focus && canFocus && !overlay
  // In the menubar, the hidden window stays on the overview so that's what comes back.
  const inMenubar = usePrefs().menubarFocus && focusing
  const exitFocus = useCallback(() => setFocus(null), [])

  useEffect(() => {
    if (!canFocus) setFocus(null)
  }, [canFocus])

  useEffect(() => {
    if (noProjects) setSetup(true)
  }, [noProjects])

  // First open of the day: start centering.
  useEffect(() => {
    if (setup || noProjects || pending || day) return
    update((d) => {
      sweepAbandoned(d, today)
      if (!d.days[today]) d.days[today] = newDay(d, today)
    })
  }, [setup, noProjects, pending, day, today, update])

  let key: string
  let screen: ReactElement | null = null
  if (setup) {
    key = 'setup'
    screen = <Projects setup onDone={() => setSetup(false)} />
  } else if (overlay === 'brief') {
    key = 'brief'
    screen = <Briefs today={today} onDone={() => setOverlay(null)} />
  } else if (overlay === 'projects') {
    key = 'projects'
    screen = <Projects onDone={() => setOverlay(null)} />
  } else if (overlay === 'notes') {
    key = 'notes'
    screen = <Notes today={today} onDone={() => setOverlay(null)} />
  } else if (overlay === 'history') {
    key = 'history'
    screen = <History onDone={() => setOverlay(null)} />
  } else if (overlay === 'settings') {
    key = 'settings'
    screen = <Settings onDone={() => setOverlay(null)} />
  } else if (pending) {
    key = `${pending.date}:${pending.phase}`
    if (pending.phase === 'today') screen = <Gate date={pending.date} today={today} />
    else if (pending.phase === 'review') screen = <Review date={pending.date} />
    else screen = <Reveal date={pending.date} />
  } else if (focusing && !inMenubar) {
    key = `${today}:focus`
    screen = <Focus date={today} ids={focus} onExit={exitFocus} />
  } else if (day?.phase === 'today') {
    key = `${today}:today`
    screen = <Today date={today} onFocus={setFocus} />
  } else if (day && briefDue(data, day)) {
    key = `${today}:morning`
    screen = <Morning date={today} />
  } else if (day) {
    key = `${today}:${day.phase}`
    const P = { center: Center, plan: Plan, brief: Brief, review: Review, reveal: Reveal, closed: Closed }[day.phase]
    screen = <P date={today} />
  } else key = 'blank'

  // Tell the backdrop where we are. `shown` is the day on screen (a pending one wins).
  const shown = pending ?? day
  const phase = (setup ? 'setup' : overlay === 'brief' ? 'morning' : overlay ?? (pending?.phase === 'today' ? 'gate' : shown?.phase) ?? 'blank') as Scene['phase']
  const plan = shown ? planned(shown.tasks) : []
  const total = load(plan)
  const sceneKey = JSON.stringify({
    phase,
    progress: total ? load(plan.filter((t) => t.done)) / total : 0,
    delta: shown?.score?.delta ?? null
  })
  useEffect(() => setScene(JSON.parse(sceneKey)), [sceneKey])

  const series = indexSeries(data.days)
  const index = series.length ? series[series.length - 1].value : 1
  const hasBriefs = Object.keys(data.briefs).some((d) => d <= today)
  const flowing = day && ['center', 'plan', 'review', 'reveal'].includes(day.phase) && !overlay

  return (
    <>
      <nav className={`chrome ${flowing || (focusing && !inMenubar) ? 'hushed' : ''}`}>
        <div className="wordmark mono">incremental</div>
        {!setup && (
          <div className="chrome-links mono">
            <button onClick={() => setOverlay(overlay === 'history' ? null : 'history')} className={overlay === 'history' ? 'on' : ''}>
              {index.toFixed(4)}
            </button>
            {hasBriefs && (
              <button onClick={() => setOverlay(overlay === 'brief' ? null : 'brief')} className={overlay === 'brief' ? 'on' : ''}>
                brief
              </button>
            )}
            <button onClick={() => setOverlay(overlay === 'notes' ? null : 'notes')} className={overlay === 'notes' ? 'on' : ''}>
              notes
            </button>
            <button onClick={() => setOverlay(overlay === 'projects' ? null : 'projects')} className={overlay === 'projects' ? 'on' : ''}>
              projects
            </button>
            {trouble(sync, saveError) && (
              <button onClick={() => setOverlay('settings')} className="trouble">
                {trouble(sync, saveError)}
              </button>
            )}
            <button onClick={() => setOverlay(overlay === 'settings' ? null : 'settings')} className={overlay === 'settings' ? 'on' : ''}>
              settings
            </button>
          </div>
        )}
      </nav>
      <AnimatePresence mode="wait">{screen && <Keyed key={key}>{screen}</Keyed>}</AnimatePresence>
      {inMenubar && <MenubarFocus date={today} ids={focus} onExit={exitFocus} />}
    </>
  )
}

/** Shown in the top bar only when something needs attention. */
function trouble(sync: SyncStatus, saveError: string | null): string | null {
  if (saveError) return 'unsaved'
  if (sync.mode !== 'server') return null
  if (sync.state === 'unreachable') return 'offline'
  if (sync.state === 'rejected' || sync.state === 'error') return 'sync failed'
  return null
}

const Keyed = ({ children }: { children: ReactElement }) => children

export function App() {
  return (
    <DataProvider>
      <div className="backdrop" aria-hidden>
        <Backdrop />
      </div>
      <Router />
    </DataProvider>
  )
}
