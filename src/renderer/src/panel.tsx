import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import './panel.css'
import { DIFFICULTY_STEPS, type FocusItem, type PanelBridge } from '../../shared/types'

declare global {
  interface Window {
    incrementalPanel: PanelBridge
  }
}

const host = window.incrementalPanel

/** Focus mode under the menubar item. It only mirrors the hidden main window, which still owns the data. */
function Panel() {
  const [items, setItems] = useState<FocusItem[]>([])
  const el = useRef<HTMLDivElement>(null)
  const left = items.filter((t) => !t.done).length

  useEffect(() => {
    const off = host.onItems(setItems)
    void host.items().then(setItems)
    return off
  }, [])

  // The window is as tall as the list. Measured on every change too, since a hidden window may not observe.
  useLayoutEffect(() => {
    if (el.current) host.resize(el.current.offsetHeight)
  }, [items])

  useLayoutEffect(() => {
    const node = el.current
    if (!node) return
    const ro = new ResizeObserver(() => host.resize(node.offsetHeight))
    ro.observe(node)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') host.close()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  return (
    <div className="panel" ref={el}>
      <header>
        <span className="label">Focus</span>
        <span className="label count">{left ? `${left} left` : 'Done'}</span>
      </header>
      <ul>
        {items.map((t) => (
          <li key={t.id}>
            <button className={t.done ? 'task done' : 'task'} aria-pressed={t.done} onClick={() => host.toggle(t.id)}>
              <span className="check">
                <svg viewBox="0 0 16 16">
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
              </span>
              <span>
                <span className="title">{t.title}</span>
                <span className="project">{t.project}</span>
              </span>
              <span className="pips" aria-label={`difficulty ${t.difficulty}`}>
                {DIFFICULTY_STEPS.map((step) => (
                  <i key={step} className={step <= t.difficulty ? 'on' : ''} />
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button className={left ? 'back' : 'back solid'} onClick={() => host.exit()}>
        Back to overview
      </button>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Panel />)
