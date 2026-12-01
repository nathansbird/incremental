import { Suspense, createContext, lazy, useContext, useEffect, useState, type ComponentType, type ReactNode } from 'react'

/**
 * Design exploration harness. A "look" is a full art direction for the same
 * app: a backdrop, a stylesheet scoped to :root[data-look='<id>'], and an
 * optional headline treatment. Switch with ⌥1–⌥4, the pill bottom-left, or
 * ?look=<id>. Nothing here touches data or flow.
 */
export interface HeadlineProps {
  text: string
  className?: string
}

interface LookModule {
  default: ComponentType
  Headline?: ComponentType<HeadlineProps>
}

const load = {
  prism: () => import('./prism/Backdrop'),
  daylight: () => import('./daylight/Backdrop'),
  collider: () => import('./collider/Backdrop'),
  silk: () => import('./silk/Backdrop')
} satisfies Record<string, () => Promise<LookModule>>

export type LookId = keyof typeof load

export const LOOKS: { id: LookId; name: string; line: string }[] = [
  { id: 'prism', name: 'Prism', line: 'Where it is today' },
  { id: 'daylight', name: 'Daylight', line: 'The light follows your day' },
  { id: 'collider', name: 'Collider', line: 'Projects are bodies of energy' },
  { id: 'silk', name: 'Silk', line: 'Every project is a material' }
]

const backdrops = Object.fromEntries(
  LOOKS.map((l) => [l.id, lazy(() => (load[l.id]() as Promise<LookModule>).then((m) => ({ default: m.default })))])
) as unknown as Record<LookId, ComponentType>

const Plain = ({ text, className }: HeadlineProps) => <h1 className={className}>{text}</h1>

const headlines = Object.fromEntries(
  LOOKS.map((l) => [l.id, lazy(() => (load[l.id]() as Promise<LookModule>).then((m) => ({ default: m.Headline ?? Plain })))])
) as unknown as Record<LookId, ComponentType<HeadlineProps>>

const KEY = 'collide-os:look'
const isLook = (s: string | null): s is LookId => !!s && s in load

function initial(): LookId {
  const q = new URLSearchParams(location.search).get('look')
  if (isLook(q)) return q
  try {
    const s = localStorage.getItem(KEY)
    if (isLook(s)) return s
  } catch {
    /* no storage */
  }
  return 'prism'
}

const Ctx = createContext<LookId>('prism')
export const useLook = (): LookId => useContext(Ctx)

export function LookProvider({ children }: { children: ReactNode }) {
  const [look, setLook] = useState<LookId>(initial)
  const bare = new URLSearchParams(location.search).has('bare')

  useEffect(() => {
    document.documentElement.dataset.look = look
    try {
      localStorage.setItem(KEY, look)
    } catch {
      /* no storage */
    }
  }, [look])

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const m = /^Digit([1-9])$/.exec(e.code)
      if (!e.altKey || !m) return
      const l = LOOKS[Number(m[1]) - 1]
      if (l) {
        e.preventDefault()
        setLook(l.id)
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  const Backdrop = backdrops[look]
  const i = LOOKS.findIndex((l) => l.id === look)
  return (
    <Ctx.Provider value={look}>
      <div className="backdrop" aria-hidden>
        <Suspense fallback={null}>
          <Backdrop key={look} />
        </Suspense>
      </div>
      {children}
      {!bare && (
        <button className="look-switch mono" onClick={() => setLook(LOOKS[(i + 1) % LOOKS.length].id)} title="⌥1–⌥4">
          <span>
            {i + 1}/{LOOKS.length}
          </span>
          <b>{LOOKS[i].name}</b>
          <span>{LOOKS[i].line}</span>
        </button>
      )}
    </Ctx.Provider>
  )
}

/** Screen headline. Each look may bring its own entrance; the class names stay the same. */
export function Display({ children, className = '' }: { children: string; className?: string }) {
  const H = headlines[useLook()]
  const cls = `display ${className}`.trim()
  return (
    <Suspense fallback={<Plain text={children} className={cls} />}>
      <H text={children} className={cls} />
    </Suspense>
  )
}
