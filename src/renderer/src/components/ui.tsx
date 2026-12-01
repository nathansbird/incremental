import { animate, motion, useMotionValue, useTransform } from 'framer-motion'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Project } from '../../../shared/types'
import { Headline } from '../daylight/Backdrop'
import { slotColor } from '../lib/palette'
import { wordCount } from '../lib/text'

export const ease = [0.22, 1, 0.36, 1] as const

/** ⌘↵ (or Ctrl↵) anywhere triggers `fn` when enabled. */
export function useSubmitKey(fn: () => void, enabled: boolean) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (enabled && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        ref.current()
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [enabled])
}

export function Button({
  children,
  onClick,
  disabled,
  variant = 'primary',
  hint,
  className = ''
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  variant?: 'primary' | 'ghost' | 'quiet'
  hint?: string
  className?: string
}) {
  return (
    <button className={`btn btn-${variant} ${className}`} onClick={onClick} disabled={disabled}>
      <span>{children}</span>
      {hint && <kbd>{hint}</kbd>}
    </button>
  )
}

export function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`label ${className}`}>{children}</div>
}

/** 1–5 selector. Lit segments build left to right. Number keys work while focused. */
export function Scale({
  label,
  value,
  onChange,
  low,
  high,
  color = '#fff',
  size = 'md'
}: {
  label: string
  value: number | null
  onChange: (n: number) => void
  low?: string
  high?: string
  color?: string
  size?: 'sm' | 'md'
}) {
  const [hover, setHover] = useState<number | null>(null)
  const shown = hover ?? value ?? 0
  return (
    <div
      className={`scale scale-${size}`}
      tabIndex={0}
      onKeyDown={(e) => {
        const n = Number(e.key)
        if (n >= 1 && n <= 5) onChange(n)
        if (e.key === 'ArrowRight') onChange(Math.min(5, (value ?? 0) + 1))
        if (e.key === 'ArrowLeft') onChange(Math.max(1, (value ?? 2) - 1))
      }}
      role="radiogroup"
      aria-label={label}
    >
      <div className="scale-head">
        <span className="label">{label}</span>
        <span className="scale-val mono">{value ?? '–'}</span>
      </div>
      <div className="scale-track" onMouseLeave={() => setHover(null)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={value === n}
            aria-label={`${label} ${n}`}
            className={`seg ${n <= shown ? 'on' : ''}`}
            style={{ ['--c' as string]: color, ['--i' as string]: n }}
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(n)}
          />
        ))}
      </div>
      {(low || high) && (
        <div className="scale-ends">
          <span>{low}</span>
          <span>{high}</span>
        </div>
      )}
    </div>
  )
}

/** Five small pips — read-only difficulty glyph. */
export function Pips({ n, color = '#fff' }: { n: number; color?: string }) {
  return (
    <span className="pips" aria-label={`difficulty ${n}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= n ? 'on' : ''} style={{ ['--c' as string]: color }} />
      ))}
    </span>
  )
}

/** Auto-growing textarea with a word threshold drawn as a filling hairline. */
export function Journal({
  value,
  onChange,
  min,
  placeholder,
  autoFocus
}: {
  value: string
  onChange: (s: string) => void
  min: number
  placeholder?: string
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const words = wordCount(value)
  const done = words >= min
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.max(140, el.scrollHeight)}px`
  }, [value])
  return (
    <div className={`journal ${done ? 'done' : ''}`}>
      <textarea
        ref={ref}
        value={value}
        autoFocus={autoFocus}
        spellCheck
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="journal-foot">
        <div className="journal-line">
          <motion.div
            className="journal-fill"
            animate={{ width: `${Math.min(100, (words / min) * 100)}%` }}
            transition={{ duration: 0.5, ease }}
          />
        </div>
        <span className="mono journal-count">
          {done ? words : `${words} / ${min}`}
        </span>
      </div>
    </div>
  )
}

export function Logo({ project, size = 72 }: { project: Project; size?: number }) {
  const c = slotColor(project.slot)
  const initials = project.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  return (
    <div className="logo" style={{ width: size, height: size, ['--c' as string]: c, borderRadius: size * 0.26 }}>
      {project.logo ? <img src={project.logo} alt="" /> : <span style={{ fontSize: size * 0.36 }}>{initials}</span>}
    </div>
  )
}

/** Segmented progress for multi-step flows. */
export function Steps({ total, index, colors }: { total: number; index: number; colors?: string[] }) {
  return (
    <div className="steps">
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} className={`step ${i < index ? 'past' : i === index ? 'now' : ''}`}>
          <motion.div
            className="step-fill"
            style={{ background: colors?.[i] ?? '#fff' }}
            initial={false}
            animate={{ scaleX: i < index ? 1 : i === index ? 0.35 : 0 }}
            transition={{ duration: 0.8, ease }}
          />
        </div>
      ))}
      <span className="mono steps-count">
        {String(Math.min(index + 1, total)).padStart(2, '0')} / {String(total).padStart(2, '0')}
      </span>
    </div>
  )
}

/** Number that rolls from `from` to `to`. */
export function Roll({
  from = 0,
  to,
  format,
  duration = 1.6,
  delay = 0
}: {
  from?: number
  to: number
  format: (n: number) => string
  duration?: number
  delay?: number
}) {
  const mv = useMotionValue(from)
  const text = useTransform(mv, format)
  useEffect(() => {
    const c = animate(mv, to, { duration, delay, ease: [0.16, 1, 0.3, 1] })
    return () => c.stop()
  }, [mv, to, duration, delay])
  return <motion.span>{text}</motion.span>
}

/** Fades and lifts its children in, staggered by `i`. */
export function Rise({ children, i = 0, className = '' }: { children: ReactNode; i?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.9, delay: 0.08 * i, ease }}
    >
      {children}
    </motion.div>
  )
}

export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <motion.main
      className={`screen ${className}`}
      initial={{ opacity: 0, filter: 'blur(10px)' }}
      animate={{ opacity: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, filter: 'blur(10px)' }}
      transition={{ duration: 0.7, ease }}
    >
      {children}
    </motion.main>
  )
}

/** Screen headline: words sharpen into focus one at a time. */
export function Display({ children, className = '' }: { children: string; className?: string }) {
  return <Headline text={children} className={`display ${className}`.trim()} />
}
