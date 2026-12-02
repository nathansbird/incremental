import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'framer-motion'
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { DIFFICULTY_STEPS, WORDS } from '../../../shared/types'
import { Headline } from '../daylight/Backdrop'
import { wordCount } from '../lib/text'

export const ease = [0.22, 1, 0.36, 1] as const

/** Animate into focus, then drop the filter: a leftover blur(0px) keeps the element on its own surface. */
export const sharp = { filter: 'blur(0px)', transitionEnd: { filter: 'none' } }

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

/** One pip per difficulty step, lit up to `n`. Read-only glyph. */
export function Pips({ n }: { n: number }) {
  return (
    <span className="pips" aria-label={`difficulty ${n}`}>
      {DIFFICULTY_STEPS.map((step) => (
        <i key={step} className={step <= n ? 'on' : ''} />
      ))}
    </span>
  )
}

/** A task's state glyph: empty while open, ticked when done, a dash when skipped. Read-only. */
export function Check({ done, skipped }: { done: boolean; skipped?: boolean }) {
  return (
    <span className="check">
      {skipped ? (
        <svg viewBox="0 0 16 16">
          <line x1="5" y1="8" x2="11" y2="8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      ) : (
        <motion.svg viewBox="0 0 16 16" initial={false} animate={{ opacity: done ? 1 : 0, scale: done ? 1 : 0.5 }}>
          <motion.path
            d="M3.5 8.5l3 3 6-7"
            fill="none"
            stroke="#000"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: done ? 1 : 0 }}
            transition={{ duration: 0.35, ease }}
          />
        </motion.svg>
      )}
    </span>
  )
}

/** Single-line editor for a title. Enter or blur commits, Escape cancels; an empty title is never committed. */
export function TitleInput({
  value,
  onCommit,
  onCancel,
  className = ''
}: {
  value: string
  onCommit: (s: string) => void
  onCancel: () => void
  className?: string
}) {
  const [draft, setDraft] = useState(value)
  const settled = useRef(false)
  const settle = (fn: () => void) => {
    if (settled.current) return
    settled.current = true
    fn()
  }
  const commit = () => {
    const t = draft.trim()
    settle(() => (t && t !== value ? onCommit(t) : onCancel()))
  }
  return (
    <input
      className={`title-input ${className}`.trim()}
      autoFocus
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
          e.preventDefault()
          e.currentTarget.blur()
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          settle(onCancel)
        }
      }}
    />
  )
}

type Goals = typeof WORDS

/** 0 below the requirement, 1 once met, 2 at the encouraged count, 3 at the celebrated one. */
const tierOf = (words: number, g: Goals): number =>
  words >= g.celebrated ? 3 : words >= g.encouraged ? 2 : words >= g.required ? 1 : 0

/** Auto-growing textarea. The hairline fills toward the next word target and celebrates the last one. */
export function Journal({
  value,
  onChange,
  goals,
  placeholder,
  autoFocus
}: {
  value: string
  onChange: (s: string) => void
  goals?: Goals
  placeholder?: string
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const words = wordCount(value)
  const tier = goals ? tierOf(words, goals) : 0
  const target = goals ? [goals.required, goals.encouraged, goals.celebrated, goals.celebrated][tier] : 0
  const prevTier = useRef(tier)
  const [bursts, setBursts] = useState(0)
  useEffect(() => {
    if (tier === 3 && prevTier.current < 3) setBursts((b) => b + 1)
    prevTier.current = tier
  }, [tier])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.max(140, el.scrollHeight)}px`
  }, [value])
  return (
    <div className={`journal tier-${tier}`}>
      <textarea
        ref={ref}
        value={value}
        autoFocus={autoFocus}
        spellCheck
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {goals && (
        <div className="journal-foot">
          <div className="journal-line">
            <motion.div
              className="journal-fill"
              animate={{ width: `${Math.min(100, (words / target) * 100)}%` }}
              transition={{ duration: 0.5, ease }}
            />
            {bursts > 0 && (
              <motion.div
                key={bursts}
                className="journal-burst"
                initial={{ opacity: 1, scaleX: 0.2 }}
                animate={{ opacity: 0, scaleX: 1.15 }}
                transition={{ duration: 1.4, ease }}
              />
            )}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={tier}
              className="mono journal-count"
              initial={tier === 3 ? { opacity: 0, scale: 1.6 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={tier === 3 ? { type: 'spring', stiffness: 380, damping: 14 } : { duration: 0.25, ease }}
            >
              {tier === 3 ? `${words} words` : tier === 1 ? `${words} / ${target}, keep going` : `${words} / ${target}`}
            </motion.span>
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}

/** Segmented progress for multi-step flows. */
export function Steps({ total, index }: { total: number; index: number }) {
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
      animate={{ opacity: 1, y: 0, ...sharp }}
      transition={{ duration: 0.9, delay: 0.08 * i, ease }}
    >
      {children}
    </motion.div>
  )
}

export function Screen({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <motion.main
      className={`screen ${className}`}
      onClick={onClick}
      initial={{ opacity: 0, filter: 'blur(10px)' }}
      animate={{ opacity: 1, ...sharp }}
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
