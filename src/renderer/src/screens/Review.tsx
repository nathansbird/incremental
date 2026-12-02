import { AnimatePresence, motion } from 'framer-motion'
import { WORDS, type Ratings } from '../../../shared/types'
import { useEnergy } from '../lib/scene'
import { Button, Check, SUBMIT_KEYS, Display, Journal, Label, Pips, Scale, Screen, Steps, ease, useSubmitKey } from '../components/ui'
import { moveToBacklog, planned, projectById, tasksFor, useStore, workingOrder } from '../lib/store'
import { wordCount } from '../lib/text'

const QUESTIONS: { key: keyof Ratings; label: string; low: string; high: string }[] = [
  { key: 'planning', label: 'Planning', low: 'missed what mattered', high: 'nailed it' },
  { key: 'alignment', label: 'Alignment', low: 'filled time', high: 'moved the needle' },
  { key: 'satisfaction', label: 'Satisfaction', low: 'not proud', high: 'proud' }
]

/** Evening: re-read the morning, write the night, settle the tasks, rate the work. */
export function Review({ date }: { date: string }) {
  const { data, update } = useStore()
  const day = data.days[date]
  const order = workingOrder(day)
  const cursor = Math.min(day.cursor, Math.max(0, order.length - 1))
  const id = order[cursor]

  useEnergy(0.3)

  const finish = () =>
    update((d) => {
      const dd = d.days[date]
      for (const t of dd.tasks) if (!t.done && t.fate !== 'drop') moveToBacklog(d, t)
      dd.phase = 'reveal'
      dd.cursor = 0
    })

  if (!id) {
    // nothing was worked on — straight to the score
    return (
      <Screen className="review">
        <div className="col narrow center-text">
          <Display>Rest day.</Display>
          <div className="row center">
            <Button onClick={finish}>Score it</Button>
          </div>
        </div>
      </Screen>
    )
  }

  const project = projectById(data, id)!
  const pd = day.projects[id]
  const all = tasksFor(day, id)
  const tasks = planned(all)
  const skipped = all.filter((t) => t.skipped)
  const last = cursor >= order.length - 1
  const ready = wordCount(pd.night) >= WORDS.required && QUESTIONS.every((q) => pd.ratings[q.key] !== null)

  const set = (fn: (p: typeof pd) => void) => update((d) => fn(d.days[date].projects[id]))
  const setTask = (tid: string, fn: (t: (typeof tasks)[number]) => void) =>
    update((d) => {
      const t = d.days[date].tasks.find((x) => x.id === tid)
      if (t) fn(t)
    })

  const next = () => (last ? finish() : update((d) => void (d.days[date].cursor = cursor + 1)))
  const back = () =>
    update((d) => {
      const dd = d.days[date]
      if (cursor === 0) dd.phase = 'today'
      else dd.cursor = cursor - 1
    })
  useSubmitKey(next, ready)

  return (
    <Screen className="review">
      <Steps total={order.length} index={cursor} />
      <AnimatePresence mode="wait">
        <motion.div
          key={id}
          className="col wide"
          initial={{ opacity: 0, y: 24, filter: 'blur(10px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -24, filter: 'blur(10px)' }}
          transition={{ duration: 0.7, ease }}
        >
          <header className="plan-head">
            <div>
              <h2 className="title">{project.name}</h2>
              <div className="meta mono">
                <span>urgency {pd.urgency}</span>
                <span>difficulty {pd.difficulty}</span>
              </div>
            </div>
          </header>

          <div className="review-grid">
            <div>
              <Label>This morning</Label>
              <p className="morning">{pd.morning}</p>

              <Label className="gap-top">Tasks</Label>
              <ul className="review-tasks">
                {tasks.map((t) => (
                  <li key={t.id} className={t.done ? 'done' : ''}>
                    <button className="check" onClick={() => setTask(t.id, (x) => (x.done = !x.done))}>
                      {t.done && (
                        <svg viewBox="0 0 16 16">
                          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="#000" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                    <span className="check-title">{t.title}</span>
                    <Pips n={t.difficulty} />
                    {!t.done && (
                      <div className="fate">
                        <button className={t.fate !== 'drop' ? 'on' : ''} onClick={() => setTask(t.id, (x) => (x.fate = 'carry'))}>
                          carry
                        </button>
                        <button className={t.fate === 'drop' ? 'on' : ''} onClick={() => setTask(t.id, (x) => (x.fate = 'drop'))}>
                          drop
                        </button>
                      </div>
                    )}
                  </li>
                ))}
                {skipped.map((t) => (
                  <li key={t.id} className="skipped">
                    <Check done={false} skipped />
                    <span className="check-title">{t.title}</span>
                    <Pips n={t.difficulty} />
                    <span className="mono skipped-tag">skipped</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <Label>Tonight</Label>
              <Journal value={pd.night} onChange={(v) => set((p) => (p.night = v))} goals={WORDS} placeholder="What actually happened." />
              <div className="ratings">
                {QUESTIONS.map((q) => (
                  <Scale
                    key={q.key}
                    label={q.label}
                    value={pd.ratings[q.key]}
                    onChange={(n) => set((p) => (p.ratings[q.key] = n))}
                    low={q.low}
                    high={q.high}
                   
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="row between foot">
            <Button variant="quiet" onClick={back}>
              Back
            </Button>
            <Button onClick={next} disabled={!ready} hint={SUBMIT_KEYS}>
              {last ? 'Score the day' : 'Next'}
            </Button>
          </div>
        </motion.div>
      </AnimatePresence>
    </Screen>
  )
}
