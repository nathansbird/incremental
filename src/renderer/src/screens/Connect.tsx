import { useState } from 'react'
import type { DbStatus } from '../../../shared/types'
import { Button, Display, Label, Rise, Screen, useSubmitKey } from '../components/ui'
import { errorText } from '../lib/bridge'
import { useEnergy } from '../lib/scene'

/** No database yet, or the one on file can't be reached. */
export function Connect({
  status,
  error,
  onConnect,
  onRetry
}: {
  status: DbStatus
  error?: string
  onConnect: (url: string) => Promise<void>
  onRetry: () => void
}) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  useEnergy(0.4)

  const submit = async () => {
    if (!url.trim() || busy) return
    setBusy(true)
    setFailed(null)
    try {
      await onConnect(url.trim())
    } catch (err) {
      setFailed(errorText(err))
      setBusy(false)
    }
  }
  useSubmitKey(submit, !!url.trim() && !busy)

  const message = failed ?? error
  const editable = status.source !== 'env'

  return (
    <Screen className="connect">
      <div className="col narrow">
        <Rise i={0}>
          <Label>{status.host ?? 'Postgres'}</Label>
          <Display>{status.configured ? 'Unreachable.' : 'Connect.'}</Display>
        </Rise>
        {message && (
          <Rise i={1}>
            <p className="small down">{message}</p>
          </Rise>
        )}
        <Rise i={2} className="row gap">
          {editable && (
            <input
              className="field mono"
              type="password"
              autoFocus
              placeholder="postgresql://…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          )}
          {editable && (
            <Button disabled={!url.trim() || busy} onClick={submit}>
              {busy ? 'Connecting' : 'Connect'}
            </Button>
          )}
          {status.configured && (
            <Button variant="ghost" onClick={onRetry}>
              Retry
            </Button>
          )}
        </Rise>
      </div>
    </Screen>
  )
}
