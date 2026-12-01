import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { MIN_MORNING_WORDS } from '../../../shared/types'
import { useEnergy } from '../lib/scene'
import { Button, SUBMIT_KEYS, Display, Journal, Label, Rise, Scale, Screen, Steps, ease, useSubmitKey } from '../components/ui'
import { relativeLabel } from '../lib/date'
import { previousEntry, projectById, useStore } from '../lib/store'
import { wordCount } from '../lib/text'

type Stage = 'read' | 'decide'

const STEPS = [1, 3, 5, 10]

/** Morning: one project at a time. Read what you wrote last, then decide and write in one card. */
export function Center({ date }: { date: string }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const order = day.order.filter((id) => projectById(data, id))
  const cursor = Math.min(day.cursor, order.length - 1)
  const id = order[cursor]
  const project = projectById(data, id)!
  const pd = day.projects[id]
  const prev = previousEntry(data, date, id)

  const initial: Stage = prev && !pd.readYesterday ? 'read' : 'decide'
  const [stage, setStage] = useState<Stage>(initial)
  useEffect(() => setStage(initial), [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = pd.working !== null
  useEnergy(chosen ? 0.28 : 0.62)

  const set = (fn: (p: typeof pd) => void) => update((d) => fn(d.days[date].projects[id]))

  const decided = pd.working === false || (pd.working === true && pd.urgency !== null && pd.difficulty !== null)
  const wrote = wordCount(pd.morning) >= MIN_MORNING_WORDS
  const ready = stage === 'decide' && decided && (pd.working === false || wrote)
  const last = cursor >= order.length - 1

  const advance = () => {
    if (!ready) return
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

  useSubmitKey(advance, ready)

  return (
    <Screen className={`center ${stage === 'decide' && chosen ? 'compact' : ''}`}>
      <Steps total={order.length} index={cursor} count={false} />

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
              <Display>{project.name}</Display>
            </Rise>
            {project.description && (
              <Rise i={1}>
                <p className="description">{project.description}</p>
              </Rise>
            )}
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
                    setStage('decide')
                  }}
                />
              )}

              {stage === 'decide' && (
                <div className="decide">
                  <div className="choice">
                    <button className={`choice-opt ${pd.working === true ? 'on' : ''}`} onClick={() => set((p) => (p.working = true))}>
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
                    {chosen && (
                      <motion.div
                        className="morning-card-wrap"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.5, ease }}
                      >
                        <div className="project-form morning-card">
                          <AnimatePresence initial={false}>
                            {pd.working && (
                              <motion.div
                                className="scales"
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.45, ease }}
                              >
                                <Scale label="Urgency" value={pd.urgency} onChange={(n) => set((p) => (p.urgency = n))} steps={STEPS} />
                                <Scale label="Difficulty" value={pd.difficulty} onChange={(n) => set((p) => (p.difficulty = n))} steps={STEPS} />
                              </motion.div>
                            )}
                          </AnimatePresence>
                          <Journal
                            value={pd.morning}
                            onChange={(v) => set((p) => (p.morning = v))}
                            min={pd.working ? MIN_MORNING_WORDS : undefined}
                            autoFocus={pd.working === false}
                            placeholder={pd.working ? "What are your thoughts on today's work?" : 'Optional thoughts to add'}
                          />
                          <div className="row end">
                            <Button onClick={advance} disabled={!ready} hint={SUBMIT_KEYS}>
                              {last ? (order.some((pid) => day.projects[pid]?.working) ? 'Plan the day' : 'Finish') : 'Next'}
                            </Button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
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
        <Button onClick={onDone} disabled={!ready} variant="ghost" hint={SUBMIT_KEYS}>
          Read
        </Button>
      </div>
    </div>
  )
}
