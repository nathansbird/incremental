import { useState } from 'react'
import type { ConnectRequest, SyncStatus } from '../../../shared/types'
import { Button, Display, Label, Rise, Screen, useSubmitKey } from '../components/ui'
import { errorText } from '../lib/bridge'
import { useEnergy } from '../lib/scene'

/** 32 random bytes, URL-safe, so it can go into a host's variable field without quoting. */
const newKey = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return `inc_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
}

/** First launch, or a change of mind from Settings: keep everything on this Mac, or sync with a server. */
export function Connect({
  status,
  onConnect,
  onCancel
}: {
  status: SyncStatus
  onConnect: (req: ConnectRequest) => Promise<void>
  onCancel?: () => void
}) {
  const [mode, setMode] = useState<'offline' | 'server'>(status.mode === 'offline' ? 'offline' : 'server')
  const [url, setUrl] = useState(status.url ?? '')
  const [key, setKey] = useState('')
  const [generated, setGenerated] = useState(false)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  useEnergy(0.4)

  const ready = mode === 'offline' || (!!url.trim() && !!key.trim())
  const submit = async () => {
    if (!ready || busy) return
    setBusy(true)
    setFailed(null)
    try {
      await onConnect(mode === 'offline' ? { mode } : { mode, url: url.trim(), key: key.trim() })
    } catch (err) {
      setFailed(errorText(err))
      setBusy(false)
    }
  }
  useSubmitKey(submit, ready && !busy)

  return (
    <Screen className="connect">
      <div className="col narrow">
        <Rise i={0}>
          <Label>Where your days live</Label>
          <Display>{onCancel ? 'Change.' : 'Begin.'}</Display>
        </Rise>
        <Rise i={1} className="choice">
          <button className={`choice-opt ${mode === 'offline' ? 'on' : ''}`} onClick={() => setMode('offline')}>
            This Mac
          </button>
          <button className={`choice-opt ${mode === 'server' ? 'on' : ''}`} onClick={() => setMode('server')}>
            My server
          </button>
        </Rise>
        <Rise i={2} className="setting">
          {mode === 'offline' ? (
            <p className="muted small">
              Everything stays on this Mac and works without a connection. You can connect a server later in Settings, and what you've written
              goes with you.
            </p>
          ) : (
            <>
              <p className="muted small">
                Your own Incremental server keeps your Macs in sync and lets other tools read and add to your days. You keep working when it
                can't be reached, and catch up once it can.
              </p>
              <input
                className="field mono"
                autoFocus
                placeholder="https://incremental.example.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <div className="row gap">
                <input
                  className="field mono"
                  type={generated ? 'text' : 'password'}
                  placeholder="API key"
                  value={key}
                  onChange={(e) => {
                    setKey(e.target.value)
                    setGenerated(false)
                    setCopied(false)
                  }}
                />
                {generated ? (
                  <Button
                    variant="ghost"
                    onClick={async () => {
                      await navigator.clipboard.writeText(key)
                      setCopied(true)
                    }}
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setKey(newKey())
                      setGenerated(true)
                      setCopied(false)
                    }}
                  >
                    Generate
                  </Button>
                )}
              </div>
              <p className="muted small">
                {generated
                  ? 'Set this as the API_KEY variable on your server and restart it, then connect. Your other Macs use the same key.'
                  : 'Setting up a new server? Generate a key here and set it as the server’s API_KEY variable. Connecting another Mac? Paste the key you used before.'}
              </p>
            </>
          )}
          {failed && <p className="small down">{failed}</p>}
          <div className="row gap">
            <Button disabled={!ready || busy} onClick={submit}>
              {busy ? 'Connecting' : mode === 'offline' ? 'Continue' : 'Connect'}
            </Button>
            {onCancel && (
              <Button variant="ghost" onClick={onCancel}>
                Cancel
              </Button>
            )}
          </div>
        </Rise>
      </div>
    </Screen>
  )
}
