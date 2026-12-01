import { motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { IndexPoint } from '../../../shared/score'
import { shortDate } from '../lib/date'
import { pct } from '../lib/text'
import { ease } from './ui'

// ───────────────────────── Donut ─────────────────────────

export interface Slice {
  id: string
  label: string
  value: number
  color: string
}

const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)]
  const [x0, y0] = p(a0)
  const [x1, y1] = p(a1)
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`
}

export function Donut({
  slices,
  size = 320,
  center,
  active,
  onActive
}: {
  slices: Slice[]
  size?: number
  center: React.ReactNode
  active: string | null
  onActive: (id: string | null) => void
}) {
  const total = slices.reduce((s, x) => s + x.value, 0) || 1
  const r = size / 2 - 18
  const stroke = 22
  // 2px surface gap between segments, expressed as angle at the ring radius
  const gap = slices.length > 1 ? (4 / r) : 0
  let acc = 0
  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Effort by project">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={stroke} />
        {slices.map((s, i) => {
          const a0 = (acc / total) * Math.PI * 2
          acc += s.value
          const a1 = (acc / total) * Math.PI * 2
          const span = Math.max(0.0001, a1 - a0 - gap)
          const dim = active && active !== s.id
          return (
            <g key={s.id}>
              <motion.path
                d={arc(size / 2, size / 2, r, a0 + gap / 2, a0 + gap / 2 + span)}
                fill="none"
                stroke={s.color}
                strokeWidth={active === s.id ? stroke + 6 : stroke}
                strokeLinecap="butt"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: dim ? 0.25 : 1 }}
                transition={{ pathLength: { duration: 1.1, delay: 0.25 + i * 0.12, ease }, opacity: { duration: 0.3 } }}
                style={{ filter: `drop-shadow(0 0 14px ${s.color}66)` }}
              />
              {/* fat invisible hit target */}
              <path
                d={arc(size / 2, size / 2, r, a0, a1 - 0.0001)}
                fill="none"
                stroke="transparent"
                strokeWidth={stroke + 26}
                onMouseEnter={() => onActive(s.id)}
                onMouseLeave={() => onActive(null)}
              />
            </g>
          )
        })}
      </svg>
      <div className="donut-center">{center}</div>
    </div>
  )
}

// ───────────────────────── Index line ─────────────────────────

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

export function IndexChart({ points, height = 260, delay = 0 }: { points: IndexPoint[]; height?: number; delay?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)

  const series = useMemo(() => [{ date: '', delta: 0, value: 1 }, ...points], [points])
  const pad = { l: 8, r: 64, t: 20, b: 28 }
  const W = Math.max(0, width - pad.l - pad.r)
  const H = height - pad.t - pad.b

  const vals = series.map((p) => p.value)
  let lo = Math.min(1, ...vals)
  let hi = Math.max(1, ...vals)
  const span = Math.max(hi - lo, 0.01)
  lo -= span * 0.15
  hi += span * 0.2

  const x = (i: number) => pad.l + (series.length === 1 ? W : (i / (series.length - 1)) * W)
  const y = (v: number) => pad.t + H - ((v - lo) / (hi - lo)) * H

  const line = series.map((p, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ')
  const area = `${line} L ${x(series.length - 1)} ${pad.t + H} L ${x(0)} ${pad.t + H} Z`
  const ticks = niceTicks(lo, hi, 4)
  const last = series.length - 1

  const onMove = (e: React.MouseEvent) => {
    const rect = (e.currentTarget as SVGElement).getBoundingClientRect()
    const px = e.clientX - rect.left - pad.l
    const i = Math.round((px / Math.max(W, 1)) * (series.length - 1))
    setHover(Math.max(1, Math.min(last, i)))
  }

  return (
    <div className="index-chart" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="Index over time">
          <defs>
            <linearGradient id="ix-area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0.14" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ix-line" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
              <stop offset="1" stopColor="#fff" stopOpacity="1" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={pad.l + W} y1={y(t)} y2={y(t)} className={t === 1 ? 'grid base' : 'grid'} />
              <text x={pad.l + W + 12} y={y(t) + 4} className="axis">
                {t.toFixed(3)}
              </text>
            </g>
          ))}
          <motion.path
            d={area}
            fill="url(#ix-area)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1.2, delay: delay + 1.2 }}
          />
          <motion.path
            d={line}
            fill="none"
            stroke="url(#ix-line)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.8, delay, ease: [0.65, 0, 0.35, 1] }}
          />
          <motion.g initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: delay + 1.7, duration: 0.6, ease }}>
            <circle cx={x(last)} cy={y(series[last].value)} r={14} fill="#fff" opacity={0.12} />
            <circle cx={x(last)} cy={y(series[last].value)} r={4.5} fill="#fff" stroke="#000" strokeWidth={2} />
          </motion.g>
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + H} className="crosshair" />
              <circle cx={x(hover)} cy={y(series[hover].value)} r={4.5} fill="#fff" stroke="#000" strokeWidth={2} />
            </g>
          )}
          {series.length > 2 && (
            <>
              <text x={pad.l} y={height - 6} className="axis">
                {shortDate(series[1].date)}
              </text>
              <text x={pad.l + W} y={height - 6} className="axis" textAnchor="end">
                {shortDate(series[last].date)}
              </text>
            </>
          )}
        </svg>
      )}
      {hover !== null && width > 0 && (
        <div
          className="tip"
          style={{ left: Math.min(x(hover) + 12, width - 150), top: Math.max(0, y(series[hover].value) - 64) }}
        >
          <div className="tip-date">{shortDate(series[hover].date)}</div>
          <div className="tip-row">
            <span className="mono">{series[hover].value.toFixed(4)}</span>
            <span className={`mono ${series[hover].delta >= 0 ? 'up' : 'down'}`}>{pct(series[hover].delta)}</span>
          </div>
        </div>
      )}
    </div>
  )
}

function niceTicks(lo: number, hi: number, n: number): number[] {
  const raw = (hi - lo) / n
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6)
  if (!out.some((t) => Math.abs(t - 1) < 1e-9) && lo <= 1 && hi >= 1) out.push(1)
  return out.sort((a, b) => a - b)
}
