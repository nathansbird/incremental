import { AnimatePresence, motion } from 'framer-motion'
import { useRef, useState } from 'react'
import type { Project } from '../../../shared/types'
import { usePrism } from '../components/Prism'
import { Display } from '../looks'
import { Button, Label, Logo, Rise, Screen, ease, useSubmitKey } from '../components/ui'
import { dateKey } from '../lib/date'
import { nextSlot } from '../lib/palette'
import { activeProjects, blankProjectDay, useStore } from '../lib/store'
import { uid } from '../lib/text'

async function toLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const S = 256
    const c = document.createElement('canvas')
    c.width = c.height = S
    const g = c.getContext('2d')!
    const w = img.naturalWidth || S
    const h = img.naturalHeight || S
    const k = Math.max(S / w, S / h)
    g.drawImage(img, (S - w * k) / 2, (S - h * k) / 2, w * k, h * k)
    return c.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

interface Draft {
  id: string | null
  name: string
  thesis: string
  logo?: string
}

const blank: Draft = { id: null, name: '', thesis: '' }

export function Projects({ onDone, setup = false }: { onDone?: () => void; setup?: boolean }) {
  const { data, update } = useStore()
  const projects = activeProjects(data)
  const first = setup
  const [d, setD] = useState<Draft>(blank)
  const file = useRef<HTMLInputElement>(null)
  usePrism({ intensity: 0.55, x: 0.5, y: 0.06, spread: 0.6, angle: 0 })

  const valid = d.name.trim().length > 0 && d.thesis.trim().length > 0

  const commit = () => {
    if (!valid) return
    update((draft) => {
      if (d.id) {
        const p = draft.projects.find((x) => x.id === d.id)
        if (p) Object.assign(p, { name: d.name.trim(), thesis: d.thesis.trim(), logo: d.logo })
        return
      }
      const p: Project = {
        id: uid(),
        name: d.name.trim(),
        thesis: d.thesis.trim(),
        logo: d.logo,
        slot: nextSlot(draft.projects.filter((x) => !x.archived).map((x) => x.slot)),
        createdAt: new Date().toISOString()
      }
      draft.projects.push(p)
      // join today's centering if the day is still open
      const today = draft.days[dateKey()]
      if (today && today.phase !== 'closed' && !today.order.includes(p.id)) {
        today.order.push(p.id)
        today.projects[p.id] = blankProjectDay(p.id)
      }
    })
    setD(blank)
  }

  useSubmitKey(commit, valid)

  const archive = (id: string) =>
    update((draft) => {
      const p = draft.projects.find((x) => x.id === id)
      if (p) p.archived = true
    })

  return (
    <Screen className="projects">
      <div className="col narrow">
        <Rise i={0}>
          <Display>{first ? 'What are you building?' : 'Projects'}</Display>
        </Rise>
        {first && (
          <Rise i={1}>
            <p className="lede">Each one gets a name, a mark, and the reason you're in it at all.</p>
          </Rise>
        )}

        <Rise i={2} className="project-form">
          <button className="logo-drop" onClick={() => file.current?.click()} aria-label="Upload logo">
            {d.logo ? <img src={d.logo} alt="" /> : <span className="mono">logo</span>}
          </button>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (f) setD({ ...d, logo: await toLogo(f) })
              e.target.value = ''
            }}
          />
          <div className="project-fields">
            <input
              className="name-input"
              placeholder="Name"
              value={d.name}
              onChange={(e) => setD({ ...d, name: e.target.value })}
              autoFocus
            />
            <textarea
              className="thesis-input"
              placeholder="Thesis — why you're involved at all"
              rows={3}
              value={d.thesis}
              onChange={(e) => setD({ ...d, thesis: e.target.value })}
            />
            <div className="row gap">
              <Button onClick={commit} disabled={!valid} hint="⌘↵">
                {d.id ? 'Save' : 'Add'}
              </Button>
              {d.id && (
                <Button variant="quiet" onClick={() => setD(blank)}>
                  Cancel
                </Button>
              )}
            </div>
          </div>
        </Rise>

        <div className="project-list">
          <AnimatePresence initial={false}>
            {projects.map((p) => (
              <motion.div
                key={p.id}
                layout
                className={`project-row ${d.id === p.id ? 'editing' : ''}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.5, ease }}
              >
                <Logo project={p} size={44} />
                <div className="project-row-text" onClick={() => setD({ id: p.id, name: p.name, thesis: p.thesis, logo: p.logo })}>
                  <div className="project-row-name">{p.name}</div>
                  <div className="project-row-thesis">{p.thesis}</div>
                </div>
                <button className="icon-btn" onClick={() => archive(p.id)} title="Archive">
                  ×
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {projects.length > 0 && onDone && (
          <Rise i={3} className="row end">
            <Button onClick={onDone} variant={first ? 'primary' : 'ghost'}>
              {first ? 'Begin' : 'Done'}
            </Button>
          </Rise>
        )}
        {projects.length === 0 && <Label className="muted center-text">At least one.</Label>}
      </div>
    </Screen>
  )
}
