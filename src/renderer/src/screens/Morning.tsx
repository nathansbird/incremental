import { Markdown } from '../components/markdown'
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
          <Markdown className="morning-brief-body" text={body} />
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
