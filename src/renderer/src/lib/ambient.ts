/**
 * One clock for everything that drifts in the backdrop. Subscribers run inside the same
 * animation frame, so the window composites once per tick. A subscriber returns true while
 * it needs display rate, or a number for a capped frame rate; the fastest request wins.
 * With no requests the clock idles slowly, and stops while the window is unfocused.
 */
type Tick = (now: number) => boolean | number | void

const AMBIENT_MS = 100

const ticks = new Set<Tick>()
let raf = 0
let timer = 0
let liveUntil = 0
let cap = 0
let ran = 0
let focused = document.hasFocus()

function run(now: number) {
  raf = 0
  if (cap && now - ran < 1000 / cap - 2) {
    raf = requestAnimationFrame(run)
    return
  }
  ran = now
  let rate = now < liveUntil ? Infinity : 0
  for (const tick of ticks) {
    const want = tick(now)
    if (want === true) rate = Infinity
    else if (typeof want === 'number') rate = Math.max(rate, want)
  }
  if (!ticks.size) return
  cap = Number.isFinite(rate) ? rate : 0
  if (rate > 0) {
    raf = requestAnimationFrame(run)
    return
  }
  if (!focused) return
  timer = window.setTimeout(() => {
    timer = 0
    raf = requestAnimationFrame(run)
  }, AMBIENT_MS)
}

/** Run a tick on the next frame, and stay at display rate for `holdMs` after it. */
export function wake(holdMs = 0) {
  if (holdMs) liveUntil = Math.max(liveUntil, performance.now() + holdMs)
  window.clearTimeout(timer)
  timer = 0
  if (!raf && ticks.size) raf = requestAnimationFrame(run)
}

export const isFocused = (): boolean => focused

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

window.addEventListener('focus', () => {
  focused = true
  wake()
})
window.addEventListener('blur', () => {
  focused = false
  window.clearTimeout(timer)
  timer = 0
})
