import { useEffect, useState } from 'react'
import { indexSeries } from '../../../shared/score'
import type { DbStatus, KeyStatus } from '../../../shared/types'
import { DEFAULT_MODEL } from '../../../shared/types'
import { IndexChart } from '../components/charts'
import { useEnergy } from '../lib/scene'
import { Button, Display, Label, Rise, Screen } from '../components/ui'
import { bridge, errorText } from '../lib/bridge'
import { longDate, relativeLabel, shortDate, weekday } from '../lib/date'
import { setPrefs, usePrefs } from '../lib/prefs'
import { moveToBacklog, useStore } from '../lib/store'
import { pct } from '../lib/text'
import { projection } from './Reveal'

/** After the reveal: the day is done. */
export function Closed({ date }: { date: string }) {
  const { data } = useStore()
  const day = data.days[date]
  const series = indexSeries(data.days)
  const value = series.length ? series[series.length - 1].value : 1
  useEnergy(0.42)
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  return (
    <Screen className="closed">
      <div className="col wide">
        <Rise i={0}>
          <Label>{longDate(date)}</Label>
          <Display>Closed.</Display>
        </Rise>
        <Rise i={1} className="index-line">
          <span className="label">Index</span>
          <span className="mono index-val">{value.toFixed(4)}</span>
          {day.score && <span className={`mono ${day.score.delta >= 0 ? 'up' : 'down'}`}>{pct(day.score.delta)} today</span>}
        </Rise>
        {series.length > 0 && (
          <Rise i={2}>
            <IndexChart points={series} height={260} delay={0.3} />
          </Rise>
        )}
        <Rise i={3}>
          <p className="muted">See you {weekday(tomorrow.toLocaleDateString('en-CA'))}.</p>
        </Rise>
      </div>
    </Screen>
  )
}

/** A previous day was planned but never reviewed. */
export function Gate({ date, today }: { date: string; today: string }) {
  const { update } = useStore()
  useEnergy(0.4)
  return (
    <Screen className="gate">
      <div className="col narrow center-text">
        <Rise i={0}>
          <Label>{shortDate(date)}</Label>
          <Display>{`${relativeLabel(date, today)} is still open.`}</Display>
        </Rise>
        <Rise i={1} className="row center gap">
          <Button onClick={() => update((d) => void ((d.days[date].phase = 'review'), (d.days[date].cursor = 0)))}>Review it</Button>
          <Button
            variant="quiet"
            onClick={() =>
              update((d) => {
                const dd = d.days[date]
                for (const t of dd.tasks) if (!t.done) moveToBacklog(d, t)
                dd.phase = 'closed'
                dd.skipped = true
                dd.closedAt = new Date().toISOString()
              })
            }
          >
            Let it go
          </Button>
        </Rise>
      </div>
    </Screen>
  )
}

export function History({ onDone }: { onDone: () => void }) {
  const { data } = useStore()
  const series = indexSeries(data.days)
  const value = series.length ? series[series.length - 1].value : 1
  const proj = projection(series)
  const perfect = series.filter((p) => p.delta >= 0.95).length
  useEnergy(0.6)
  return (
    <Screen className="history">
      <div className="col wide">
        <Rise i={0} className="row between">
          <div>
            <Label>Index</Label>
            <div className="display mono">{value.toFixed(4)}</div>
          </div>
          <Button variant="ghost" onClick={onDone}>
            Done
          </Button>
        </Rise>
        <Rise i={1} className="stats">
          <div>
            <div className="stat mono">{series.length}</div>
            <div className="label">scored days</div>
          </div>
          <div>
            <div className="stat mono">{perfect}</div>
            <div className="label">perfect</div>
          </div>
          <div>
            <div className="stat mono">{proj ? `${proj.toFixed(2)}×` : '—'}</div>
            <div className="label">a year at this pace</div>
          </div>
        </Rise>
        <Rise i={2}>
          {series.length ? <IndexChart points={series} height={320} /> : <p className="muted">Close a day to start the line.</p>}
        </Rise>
        <Rise i={3}>
          <ul className="history-list">
            {[...series].reverse().slice(0, 30).map((p) => (
              <li key={p.date}>
                <span className="mono muted">{shortDate(p.date)}</span>
                <span className="history-headline">{data.days[p.date].score?.headline}</span>
                <span className={`mono ${p.delta >= 0 ? 'up' : 'down'}`}>{pct(p.delta)}</span>
              </li>
            ))}
          </ul>
        </Rise>
      </div>
    </Screen>
  )
}

export function Settings({ onDone }: { onDone: () => void }) {
  const { data, update, disconnect } = useStore()
  const [status, setStatus] = useState<KeyStatus | null>(null)
  const [key, setKey] = useState('')
  const [db, setDb] = useState<DbStatus | null>(null)
  const [dropError, setDropError] = useState<string | null>(null)
  const { menubarFocus } = usePrefs()
  useEnergy(0.3)

  useEffect(() => {
    bridge.keyStatus().then(setStatus)
    bridge.dbStatus().then(setDb)
  }, [])

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `incremental-${new Date().toLocaleDateString('en-CA')}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <Screen className="settings">
      <div className="col narrow">
        <Rise i={0} className="row between">
          <Display>Settings</Display>
          <Button variant="ghost" onClick={onDone}>
            Done
          </Button>
        </Rise>

        <Rise i={1} className="setting">
          <Label>Scoring</Label>
          <p className="muted small">
            {bridge.kind === 'web'
              ? 'Browser preview scores locally. Run the desktop app to score with Claude.'
              : status?.hasKey
                ? status.source === 'env'
                  ? 'Claude scores your days, using ANTHROPIC_API_KEY.'
                  : 'Claude scores your days. Key encrypted via Keychain.'
                : 'No key. Days are scored locally from completion and ratings.'}
          </p>
          {bridge.kind === 'electron' && status?.source !== 'env' && (
            <div className="row gap">
              <input
                className="field mono"
                type="password"
                placeholder={status?.hasKey ? '••••••••••••' : 'sk-ant-…'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <Button
                variant="ghost"
                disabled={!key.trim()}
                onClick={async () => {
                  setStatus(await bridge.setKey(key.trim()))
                  setKey('')
                }}
              >
                Save
              </Button>
              {status?.hasKey && (
                <Button variant="quiet" onClick={async () => setStatus(await bridge.setKey(null))}>
                  Remove
                </Button>
              )}
            </div>
          )}
          <div className="row gap">
            <input
              className="field mono"
              value={data.settings.model}
              onChange={(e) => update((d) => void (d.settings.model = e.target.value))}
              onBlur={(e) => !e.target.value.trim() && update((d) => void (d.settings.model = DEFAULT_MODEL))}
            />
            <span className="label">model</span>
          </div>
        </Rise>

        {bridge.kind === 'electron' && (
          <Rise i={2} className="setting">
            <Label>Focus mode</Label>
            <p className="muted small">
              {menubarFocus
                ? 'Focus mode closes this window and puts the chosen tasks in the menubar. Suited to a single screen.'
                : 'Focus mode shows the chosen tasks in this window.'}{' '}
              Saved on this Mac only.
            </p>
            <div className="view-toggle mono">
              <button className={menubarFocus ? '' : 'on'} onClick={() => void setPrefs({ menubarFocus: false })}>
                Window
              </button>
              <button className={menubarFocus ? 'on' : ''} onClick={() => void setPrefs({ menubarFocus: true })}>
                Menubar
              </button>
            </div>
          </Rise>
        )}

        <Rise i={3} className="setting">
          <Label>Database</Label>
          <p className="muted small mono">
            {db?.host}
            {db?.source === 'env' && ' (INCREMENTAL_DATABASE_URL)'}
          </p>
          {dropError && <p className="small down">{dropError}</p>}
          <div className="row gap">
            <Button variant="ghost" onClick={exportJson}>
              Export
            </Button>
            {db?.source === 'stored' && (
              <Button
                variant="quiet"
                onClick={() => disconnect().catch((err) => setDropError(`Couldn't save before disconnecting: ${errorText(err)}`))}
              >
                Disconnect
              </Button>
            )}
          </div>
        </Rise>
      </div>
    </Screen>
  )
}
