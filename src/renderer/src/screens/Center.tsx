import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { MIN_MORNING_WORDS } from '../../../shared/types'
import { usePrism } from '../components/Prism'
import { Display } from '../looks'
import { Button, Journal, Label, Logo, Rise, Scale, Screen, Steps, ease, useSubmitKey } from '../components/ui'
import { relativeLabel } from '../lib/date'
import { slotColor } from '../lib/palette'
import { previousEntry, projectById, useStore } from '../lib/store'
import { wordCount } from '../lib/text'

type Stage = 'read' | 'decide' | 'write'

/** Morning: one project at a time. Read what you wrote last, decide, write. */
export function Center({ date }: { date: string }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const order = day.order.filter((id) => projectById(data, id))
  const cursor = Math.min(day.cursor, order.length - 1)
  const id = order[cursor]
  const project = projectById(data, id)!
  const pd = day.projects[id]
  const prev = previousEntry(data, date, id)
  const color = slotColor(project.slot)

  const decided = pd.working === false || (pd.working === true && pd.urgency !== null && pd.difficulty !== null)
  // resume where the day was left: a half-made decision goes back to deciding
  const initial: Stage = prev && !pd.readYesterday ? 'read' : decided ? 'write' : 'decide'
  const [stage, setStage] = useState<Stage>(initial)
  useEffect(() => setStage(initial), [id]) // eslint-disable-line react-hooks/exhaustive-deps

  usePrism({
    intensity: stage === 'write' ? 0.28 : 0.62,
    x: 0.5,
    y: 0.04,
    spread: 0.5 + (cursor % 3) * 0.06,
    angle: ((cursor % 3) - 1) * 0.07
  })

  const set = (fn: (p: typeof pd) => void) => update((d) => fn(d.days[date].projects[id]))

  const wrote = wordCount(pd.morning) >= MIN_MORNING_WORDS
  const last = cursor >= order.length - 1

  const advance = () => {
    if (stage === 'decide' && decided) return setStage('write')
    if (stage !== 'write' || !wrote) return
    update((d) => {
      const dd = d.days[date]
      if (!last) {
        dd.cursor = cursor + 1
        return
      }
      dd.cursor = 0
      const anyWorking = dd.order.some((pid) => dd.projects[pid]?.working)
      dd.phase = anyWorking ? 'plan' : 'today'
    })
  }

  useSubmitKey(advance, (stage === 'decide' && decided) || (stage === 'write' && wrote))

  return (
    <Screen className="center">
      <Steps total={order.length} index={cursor} colors={order.map((pid) => slotColor(projectById(data, pid)!.slot))} />

      <AnimatePresence mode="wait">
        <motion.div
          key={id}
          className="col"
          initial={{ opacity: 0, y: 30, filter: 'blur(12px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -30, filter: 'blur(12px)' }}
          transition={{ duration: 0.8, ease }}
        >
          <header className="hero">
            <Rise i={0}>
              <Logo project={project} size={88} />
            </Rise>
            <Rise i={1}>
              <Display>{project.name}</Display>
            </Rise>
            <Rise i={2}>
              <p className="thesis">{project.thesis}</p>
            </Rise>
          </header>

          <AnimatePresence mode="wait">
            <motion.section
              key={stage}
              className="stage"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.55, ease, delay: 0.15 }}
            >
              {stage === 'read' && prev && (
                <ReadGate
                  label={relativeLabel(prev.date, date)}
                  morning={prev.pd.morning}
                  night={prev.pd.night}
                  onDone={() => {
                    set((p) => (p.readYesterday = true))
                    setStage(decided ? 'write' : 'decide')
                  }}
                />
              )}

              {stage === 'decide' && (
                <div className="decide">
                  <div className="choice">
                    <button
                      className={`choice-opt ${pd.working === true ? 'on' : ''}`}
                      style={{ ['--c' as string]: color }}
                      onClick={() => set((p) => (p.working = true))}
                    >
                      Working on it
                    </button>
                    <button
                      className={`choice-opt ${pd.working === false ? 'on off' : ''}`}
                      onClick={() =>
                        set((p) => {
                          p.working = false
                          p.urgency = null
                          p.difficulty = null
                        })
                      }
                    >
                      Not today
                    </button>
                  </div>
                  <AnimatePresence>
                    {pd.working && (
                      <motion.div
                        className="scales"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.5, ease }}
                      >
                        <Scale label="Urgency" value={pd.urgency} onChange={(n) => set((p) => (p.urgency = n))} color={color} />
                        <Scale label="Difficulty" value={pd.difficulty} onChange={(n) => set((p) => (p.difficulty = n))} color={color} />
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <div className="row end">
                    <Button onClick={advance} disabled={!decided} hint="⌘↵">
                      Continue
                    </Button>
                  </div>
                </div>
              )}

              {stage === 'write' && (
                <div className="write">
                  <div className="row between">
                    <button className="crumb" onClick={() => setStage('decide')}>
                      <span className="dot" style={{ background: pd.working ? color : '#555' }} />
                      {pd.working ? `Working · U${pd.urgency} · D${pd.difficulty}` : 'Not today'}
                    </button>
                  </div>
                  <Journal
                    value={pd.morning}
                    onChange={(v) => set((p) => (p.morning = v))}
                    min={MIN_MORNING_WORDS}
                    autoFocus
                    placeholder="How it feels. What's broken. The idea from 3am."
                  />
                  <div className="row end">
                    <Button onClick={advance} disabled={!wrote} hint="⌘↵">
                      {last ? (order.some((pid) => day.projects[pid]?.working) ? 'Plan the day' : 'Finish') : 'Next'}
                    </Button>
                  </div>
                </div>
              )}
            </motion.section>
          </AnimatePresence>
        </motion.div>
      </AnimatePresence>
    </Screen>
  )
}

/** Yesterday's words, which must actually be read: dwell time scales with length, and the pane must be scrolled through. */
function ReadGate({ label, morning, night, onDone }: { label: string; morning: string; night: string; onDone: () => void }) {
  const words = wordCount(morning) + wordCount(night)
  const dwell = Math.min(90_000, Math.max(3_000, words * 200)) // ~300 wpm
  const [timeUp, setTimeUp] = useState(false)
  const [bottom, setBottom] = useState(false)
  const pane = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const t = window.setTimeout(() => setTimeUp(true), dwell)
    return () => window.clearTimeout(t)
  }, [dwell])

  useEffect(() => {
    const el = pane.current
    if (el && el.scrollHeight <= el.clientHeight + 4) setBottom(true)
  }, [])

  const ready = timeUp && bottom
  useSubmitKey(onDone, ready)

  return (
    <div className="read">
      <Label>{label}</Label>
      <div
        className="read-pane"
        ref={pane}
        onScroll={(e) => {
          const el = e.currentTarget
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setBottom(true)
        }}
      >
        {morning.trim() && (
          <div className="read-block">
            <span className="mono read-tag">AM</span>
            <p>{morning}</p>
          </div>
        )}
        {night.trim() && (
          <div className="read-block">
            <span className="mono read-tag">PM</span>
            <p>{night}</p>
          </div>
        )}
      </div>
      <div className="row between read-foot">
        <div className="dwell">
          <div className="dwell-fill" style={{ animationDuration: `${dwell}ms` }} />
        </div>
        <Button onClick={onDone} disabled={!ready} variant="ghost" hint="⌘↵">
          Read
        </Button>
      </div>
    </div>
  )
}
