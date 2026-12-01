import { animate, motion, useMotionValue, useTransform } from 'framer-motion'
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Headline } from '../daylight/Backdrop'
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
  hint?: string[]
  className?: string
}) {
  return (
    <button className={`btn btn-${variant} ${className}`} onClick={onClick} disabled={disabled}>
      <span>{children}</span>
      {hint && (
        <KbdGroup>
          {hint.map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
        </KbdGroup>
      )}
    </button>
  )
}

export const SUBMIT_KEYS = ['⌘', 'Enter']

export function Kbd({ className = '', ...props }: ComponentProps<'kbd'>) {
  return <kbd data-slot="kbd" className={`kbd ${className}`.trim()} {...props} />
}

export function KbdGroup({ className = '', ...props }: ComponentProps<'kbd'>) {
  return <kbd data-slot="kbd-group" className={`kbd-group ${className}`.trim()} {...props} />
}

export function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`label ${className}`}>{children}</div>
}

const ONE_TO_FIVE = [1, 2, 3, 4, 5]

/** Stepped selector (1–5 by default). Lit segments build left to right. Number keys work while focused; 0 picks 10. */
export function Scale({
  label,
  value,
  onChange,
  low,
  high,
  size = 'md',
  steps = ONE_TO_FIVE
}: {
  label: string
  value: number | null
  onChange: (n: number) => void
  low?: string
  high?: string
  size?: 'sm' | 'md'
  steps?: number[]
}) {
  const [hover, setHover] = useState<number | null>(null)
  const shown = hover ?? value ?? 0
  const at = value === null ? -1 : steps.indexOf(value)
  return (
    <div
      className={`scale scale-${size}`}
      tabIndex={0}
      onKeyDown={(e) => {
        const n = e.key === '0' ? 10 : Number(e.key)
        if (steps.includes(n)) onChange(n)
        if (e.key === 'ArrowRight') onChange(steps[Math.min(steps.length - 1, at + 1)])
        if (e.key === 'ArrowLeft') onChange(steps[Math.max(0, at === -1 ? 0 : at - 1)])
      }}
      role="radiogroup"
      aria-label={label}
    >
      <div className="scale-head">
        <span className="label">{label}</span>
        <span className="scale-val mono">{value ?? '–'}</span>
      </div>
      <div className="scale-track" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }} onMouseLeave={() => setHover(null)}>
        {steps.map((n, i) => (
          <button
            key={n}
            role="radio"
            aria-checked={value === n}
            aria-label={`${label} ${n}`}
            className={`seg ${n <= shown ? 'on' : ''}`}
            style={{ ['--i' as string]: i + 1 }}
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
export function Pips({ n }: { n: number }) {
  return (
    <span className="pips" aria-label={`difficulty ${n}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= n ? 'on' : ''} />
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
  min?: number
  placeholder?: string
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const words = wordCount(value)
  const done = min !== undefined && words >= min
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
      {min !== undefined && (
        <div className="journal-foot">
          <div className="journal-line">
            <motion.div
              className="journal-fill"
              animate={{ width: `${Math.min(100, (words / min) * 100)}%` }}
              transition={{ duration: 0.5, ease }}
            />
          </div>
          <span className="mono journal-count">{done ? words : `${words} / ${min}`}</span>
        </div>
      )}
    </div>
  )
}

/** Segmented progress for multi-step flows. */
export function Steps({ total, index, count = true }: { total: number; index: number; count?: boolean }) {
  return (
    <div className="steps">
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} className={`step ${i < index ? 'past' : i === index ? 'now' : ''}`}>
          <motion.div
            className="step-fill"
            initial={false}
            animate={{ scaleX: i < index ? 1 : i === index ? 0.35 : 0 }}
            transition={{ duration: 0.8, ease }}
          />
        </div>
      ))}
      {count && (
        <span className="mono steps-count">
          {String(Math.min(index + 1, total)).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </span>
      )}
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
