/**
 * One clock for everything that drifts in the backdrop. Subscribers run inside the same
 * animation frame, so the window composites once per tick. A subscriber returns true while
 * it is mid-transition; that keeps the clock at display rate. Otherwise it idles slowly.
 */
type Tick = (now: number) => boolean | void

const AMBIENT_MS = 100
const UNFOCUSED_MS = 250

const ticks = new Set<Tick>()
let raf = 0
let timer = 0
let liveUntil = 0

function run(now: number) {
  raf = 0
  let busy = now < liveUntil
  for (const tick of ticks) if (tick(now) === true) busy = true
  if (!ticks.size) return
  if (busy) {
    raf = requestAnimationFrame(run)
    return
  }
  timer = window.setTimeout(
    () => {
      timer = 0
      raf = requestAnimationFrame(run)
    },
    document.hasFocus() ? AMBIENT_MS : UNFOCUSED_MS
  )
}

/** Run a tick on the next frame, and stay at display rate for `holdMs` after it. */
export function wake(holdMs = 0) {
  if (holdMs) liveUntil = Math.max(liveUntil, performance.now() + holdMs)
  window.clearTimeout(timer)
  timer = 0
  if (!raf && ticks.size) raf = requestAnimationFrame(run)
}

export function onAmbient(tick: Tick): () => void {
  ticks.add(tick)
  wake()
  return () => {
    ticks.delete(tick)
    if (ticks.size) return
    cancelAnimationFrame(raf)
    window.clearTimeout(timer)
    raf = 0
    timer = 0
  }
}

window.addEventListener('focus', () => wake())
