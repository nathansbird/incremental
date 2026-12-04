import { useEffect, useRef, useState } from 'react'
import { CheckIcon, ChevronDownIcon } from './icons'

export interface PickOption {
  id: string
  title: string
  hint?: string
}

export interface PickGroup {
  label?: string
  options: PickOption[]
}

const POP_WIDTH = 320

/** A labelled chip that opens a list to choose one option from. Type to narrow it, arrows and Enter to choose. */
export function Picker({ label, value, groups, onPick }: { label: string; value: string; groups: PickGroup[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const [flip, setFlip] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  const all = groups.flatMap((g) => g.options)
  const current = all.find((o) => o.id === value)
  const q = query.trim().toLowerCase()
  const shown = groups
    .map((g) => ({ ...g, options: g.options.filter((o) => !q || `${o.title}\n${o.hint ?? ''}`.toLowerCase().includes(q)) }))
    .filter((g) => g.options.length > 0)
  const flat = shown.flatMap((g) => g.options)

  const show = () => {
    const left = trigger.current?.getBoundingClientRect().left ?? 0
    setFlip(left + POP_WIDTH > window.innerWidth - 24)
    setQuery('')
    setAt(Math.max(0, all.findIndex((o) => o.id === value)))
    setOpen(true)
  }

  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }

  const pick = (id: string) => {
    onPick(id)
    close()
  }

  useEffect(() => {
    if (!open) return
    const on = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', on)
    return () => document.removeEventListener('pointerdown', on)
  }, [open])

  useEffect(() => {
    if (open) root.current?.querySelector('.nt-opt.at')?.scrollIntoView({ block: 'nearest' })
  }, [open, at])

  return (
    <div className="nt-picker" ref={root}>
      <button
        ref={trigger}
        className={`nt-pick ${value ? '' : 'unset'}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close() : show())}
      >
        <span className="nt-pick-label">{label}</span>
        <span className="nt-pick-text">{current?.title}</span>
        <ChevronDownIcon />
      </button>
      {open && (
        <div
          className={`nt-pop ${flip ? 'flip' : ''}`}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setAt((i) => Math.min(flat.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1))))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              if (flat[at]) pick(flat[at].id)
            } else if (e.key === 'Escape') {
              e.stopPropagation()
              close()
            } else if (e.key === 'Tab') setOpen(false)
          }}
        >
          <input
            className="nt-pop-find"
            autoFocus
            placeholder={`Find a ${label.toLowerCase()}`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setAt(0)
            }}
          />
          <div className="nt-pop-list" role="listbox" aria-label={label}>
            {shown.map((g) => (
              <div key={g.label ?? ''} role="group" aria-label={g.label}>
                {g.label && <div className="nt-pop-label">{g.label}</div>}
                {g.options.map((o) => {
                  const i = flat.indexOf(o)
                  return (
                    <button
                      key={o.id}
                      role="option"
                      aria-selected={o.id === value}
                      tabIndex={-1}
                      className={`nt-opt ${i === at ? 'at' : ''}`}
                      onMouseMove={() => i !== at && setAt(i)}
                      onClick={() => pick(o.id)}
                    >
                      <span className="nt-opt-check">{o.id === value && <CheckIcon />}</span>
                      <span className="nt-opt-title">{o.title}</span>
                      {o.hint && <span className="nt-opt-hint">{o.hint}</span>}
                    </button>
                  )
                })}
              </div>
            ))}
            {flat.length === 0 && <p className="nt-none">Nothing matches.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
