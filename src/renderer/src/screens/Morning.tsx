import { useState } from 'react'
import { BriefBody } from '../components/briefBody'
import { ChevronLeftIcon, ChevronRightIcon } from '../components/icons'
import { Button, Display, Label, Rise, SUBMIT_KEYS, Screen, useSubmitKey } from '../components/ui'
import { ordinalDate } from '../lib/date'
import { useEnergy } from '../lib/scene'
import { useStore } from '../lib/store'

/** The morning brief an agent posted for today, read once before centering. */
export function Morning({ date }: { date: string }) {
  const { data, update } = useStore()
  const body = data.briefs[date]?.body ?? ''

  useEnergy(0.62)

  const done = () => update((d) => void (d.days[date].briefRead = true))
  useSubmitKey(done, true)

  return (
    <Screen className="morning-brief">
      <div className="col">
        <header className="hero">
          <Rise i={0}>
            <Label>{ordinalDate(date)}</Label>
          </Rise>
          <Rise i={1}>
            <Display>Morning Brief</Display>
          </Rise>
        </header>
        <Rise i={2}>
          <BriefBody date={date} body={body} />
        </Rise>
        <Rise i={3} className="row end">
          <Button onClick={done} hint={SUBMIT_KEYS}>
            Continue
          </Button>
        </Rise>
      </div>
    </Screen>
  )
}

/** Today's brief at any hour, and the ones before it. */
export function Briefs({ today, onDone }: { today: string; onDone: () => void }) {
  const { data } = useStore()
  const dates = Object.keys(data.briefs)
    .filter((d) => d <= today)
    .sort()
  const [date, setDate] = useState(data.briefs[today] ? today : (dates.at(-1) ?? today))
  const at = dates.indexOf(date)
  const brief = data.briefs[date]

  useEnergy(0.6)

  return (
    <Screen className="morning-brief briefs">
      <div className="col">
        <header className="hero">
          <Rise i={0} className="row between">
            <Label>{ordinalDate(date)}</Label>
            <div className="briefs-nav">
              <button className="icon-btn" disabled={at <= 0} onClick={() => setDate(dates[at - 1])} title="Earlier brief">
                <ChevronLeftIcon />
              </button>
              <button className="icon-btn" disabled={at < 0 || at >= dates.length - 1} onClick={() => setDate(dates[at + 1])} title="Later brief">
                <ChevronRightIcon />
              </button>
              <Button variant="ghost" onClick={onDone}>
                Done
              </Button>
            </div>
          </Rise>
          <Rise i={1}>
            <Display>Morning Brief</Display>
          </Rise>
        </header>
        <Rise i={2} key={date}>
          {brief ? <BriefBody date={date} body={brief.body} /> : <p className="muted">No brief was posted for today.</p>}
        </Rise>
      </div>
    </Screen>
  )
}
