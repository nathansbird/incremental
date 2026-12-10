import { useEffect, useState } from 'react'
import { indexSeries } from '../../../shared/score'
import type { KeyStatus, SyncStatus } from '../../../shared/types'
import { DEFAULT_MODEL } from '../../../shared/types'
import { IndexChart } from '../components/charts'
import { useEnergy } from '../lib/scene'
import { Button, Display, Label, Rise, Screen } from '../components/ui'
import { bridge, errorText } from '../lib/bridge'
import { longDate, relativeLabel, shortDate, weekday } from '../lib/date'
import { setPrefs, usePrefs } from '../lib/prefs'
import { moveToBacklog, useStore } from '../lib/store'
import { pct } from '../lib/text'
import { buildRequest, projection } from './Reveal'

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
  const { data, update, sync, reconnect } = useStore()
  const [status, setStatus] = useState<KeyStatus | null>(null)
  const [key, setKey] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [leaveError, setLeaveError] = useState<string | null>(null)
  const [rescore, setRescore] = useState<{ done: number; total: number; error?: string } | null>(null)
  const { menubarFocus } = usePrefs()
  useEnergy(0.3)

  useEffect(() => {
    bridge.keyStatus().then(setStatus)
  }, [])

  const rescoreAll = async () => {
    const dates = indexSeries(data.days).map((p) => p.date)
    if (!dates.length || !window.confirm(`Rescore all ${dates.length} closed days with the current scorer? This replaces their scores.`)) return
    setRescore({ done: 0, total: dates.length })
    for (const [i, date] of dates.entries()) {
      try {
        const s = await bridge.score(buildRequest(data, date))
        update((d) => void (d.days[date].score = s))
        setRescore({ done: i + 1, total: dates.length })
      } catch (e) {
        setRescore({ done: i, total: dates.length, error: `Stopped at ${shortDate(date)}: ${errorText(e)}` })
        return
      }
    }
  }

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
                : 'No key. Days are scored locally from how much of the plan got done.'}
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
          <div className="row gap">
            <Button variant="ghost" disabled={!!rescore && !rescore.error && rescore.done < rescore.total} onClick={rescoreAll}>
              {rescore && !rescore.error && rescore.done < rescore.total ? `Rescoring ${rescore.done + 1} of ${rescore.total}` : 'Rescore past days'}
            </Button>
            {rescore && !rescore.error && rescore.done === rescore.total && <span className="muted small">Rescored {rescore.total} days.</span>}
          </div>
          {rescore?.error && <p className="small down">{rescore.error}</p>}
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
          <Label>Sync</Label>
          <p className="muted small">{syncLine(sync)}</p>
          {sync.error && sync.state !== 'unreachable' && <p className="small down">{sync.error}</p>}
          {leaveError && <p className="small down">{leaveError}</p>}
          <div className="row gap">
            {sync.mode === 'server' && (
              <Button
                variant="ghost"
                disabled={syncing}
                onClick={async () => {
                  setSyncing(true)
                  await bridge.syncNow().finally(() => setSyncing(false))
                }}
              >
                {syncing ? 'Syncing' : 'Sync now'}
              </Button>
            )}
            <Button variant="ghost" onClick={exportJson}>
              Export
            </Button>
            {bridge.kind === 'electron' && sync.source !== 'env' && (
              <Button variant="quiet" onClick={() => reconnect().catch((err) => setLeaveError(`Couldn't save first: ${errorText(err)}`))}>
                {sync.mode === 'server' ? 'Change' : 'Connect a server'}
              </Button>
            )}
          </div>
        </Rise>
      </div>
    </Screen>
  )
}

const ago = (iso: string): string => {
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function syncLine(s: SyncStatus): string {
  if (s.source === 'browser') return 'Browser preview. Saved in this browser only.'
  if (s.mode !== 'server') return 'Everything is on this Mac only. Connect your own server to sync between Macs and let other tools in.'
  const host = s.url ? new URL(s.url).host : 'the server'
  const waiting = s.pending ? ` ${s.pending} ${s.pending === 1 ? 'change' : 'changes'} waiting.` : ''
  const env = s.source === 'env' ? ' (INCREMENTAL_SERVER_URL)' : ''
  if (s.state === 'syncing') return `Syncing with ${host}${env}.`
  if (s.state === 'unreachable') return `Can't reach ${host}${env}. Working offline.${waiting}`
  if (s.state === 'rejected') return `${host}${env} rejected the API key.${waiting}`
  if (s.state === 'error') return `Sync with ${host}${env} failed.${waiting}`
  return `Synced with ${host}${env} ${s.lastSyncedAt ? ago(s.lastSyncedAt) : ''}.${waiting}`.replace(' .', '.')
}
