import { useEffect, useRef } from 'react'
import { bridge } from './bridge'

/** A pause this long between wheel events starts a new gesture. */
const GAP_MS = 160
/** How far the fingers travel before the swipe snaps. */
export const SNAP_PX = 120
/** How long a pull survives without movement: briefly once the fingers may be off, longer while they are known to rest. */
const IDLE_MS = 180
const REST_MS = 1200

interface Swipe {
  enabled: boolean
  /** A direction without a handler is ignored. */
  onUp?: () => void
  onDown?: () => void
  /** The distance of a swipe that hasn't snapped yet, positive for fingers moving up. */
  onPull?: (px: number) => void
  /** The swipe ended short of the snap. */
  onRelease?: () => void
}

/** Whether a wheel event still has something to scroll under the pointer. */
function scrolls(target: EventTarget | null, dy: number): boolean {
  for (let el = target instanceof Element ? target : null; el; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1) continue
    const overflow = getComputedStyle(el).overflowY
    if (overflow !== 'auto' && overflow !== 'scroll') continue
    if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true
  }
  return false
}

/**
 * Two-finger trackpad swipes over content that has nothing left to scroll, measured in the direction the fingers move.
 * The swipe is reported as it grows, and snaps with a haptic tap once it passes SNAP_PX.
 * Until that gesture ends, [data-swiping] on the root lets the stylesheet stop its momentum from scrolling what just came in.
 */
export function useSwipe(opts: Swipe) {
  const o = useRef(opts)
  o.current = opts
  const { enabled } = opts

  useEffect(() => {
    if (!enabled) return
    const root = document.documentElement
    let last = -Infinity
    let sum = 0
    let live = true
    let fired = false
    let pulling = false
    let touching: boolean | null = null
    let natural = true
    let idle = 0
    let settle = 0

    const release = () => {
      window.clearTimeout(idle)
      sum = 0
      if (!pulling) return
      pulling = false
      o.current.onRelease?.()
    }

    const unlock = () => {
      window.clearTimeout(settle)
      delete root.dataset.swiping
    }

    const lock = () => {
      root.dataset.swiping = ''
      window.clearTimeout(settle)
      settle = window.setTimeout(unlock, GAP_MS)
    }

    const onWheel = (e: WheelEvent) => {
      if (e.timeStamp - last > GAP_MS) {
        release()
        live = true
        fired = false
      }
      last = e.timeStamp
      if (fired) return lock()
      if (!live || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      if (scrolls(e.target, e.deltaY)) {
        live = false
        return release()
      }
      sum += natural ? e.deltaY : -e.deltaY
      const snap = sum > 0 ? o.current.onUp : o.current.onDown
      if (!snap) return release()
      if (Math.abs(sum) >= SNAP_PX) {
        window.clearTimeout(idle)
        fired = true
        pulling = false
        lock()
        bridge.haptic()
        return snap()
      }
      pulling = true
      o.current.onPull?.(sum)
      window.clearTimeout(idle)
      idle = window.setTimeout(release, touching ? REST_MS : IDLE_MS)
    }

    const offTouch = bridge.onScrollTouch((t) => {
      touching = t.down
      natural = t.natural
      if (t.down) return
      live = false
      release()
    })

    window.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      window.removeEventListener('wheel', onWheel)
      offTouch()
      release()
      unlock()
    }
  }, [enabled])
}
