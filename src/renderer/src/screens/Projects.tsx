import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import type { Project } from '../../../shared/types'
import { useEnergy } from '../lib/scene'
import { Button, Display, Rise, Screen, SUBMIT_KEYS, ease, useSubmitKey } from '../components/ui'
import { dateKey } from '../lib/date'
import { nextSlot } from '../lib/palette'
import { activeProjects, blankProjectDay, useStore } from '../lib/store'
import { uid } from '../lib/text'

interface Draft {
  id: string | null
  name: string
  description: string
  thesis: string
}

const blank: Draft = { id: null, name: '', description: '', thesis: '' }

export function Projects({ onDone, setup = false }: { onDone?: () => void; setup?: boolean }) {
  const { data, update } = useStore()
  const projects = activeProjects(data)
  const first = setup
  const [d, setD] = useState<Draft>(blank)
  useEnergy(0.55)

  const valid = d.name.trim().length > 0 && d.thesis.trim().length > 0

  const commit = () => {
    if (!valid) return
    update((draft) => {
      if (d.id) {
        const p = draft.projects.find((x) => x.id === d.id)
        if (p) Object.assign(p, { name: d.name.trim(), description: d.description.trim(), thesis: d.thesis.trim() })
        return
      }
      const p: Project = {
        id: uid(),
        name: d.name.trim(),
        description: d.description.trim(),
        thesis: d.thesis.trim(),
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
        <Rise i={2} className="project-form">
          <div className="project-fields">
            <input
              className="name-input"
              placeholder="Initiative"
              value={d.name}
              onChange={(e) => setD({ ...d, name: e.target.value })}
              autoFocus
            />
            <input
              className="description-input"
              placeholder="Description"
              value={d.description}
              onChange={(e) => setD({ ...d, description: e.target.value })}
            />
            <textarea
              className="thesis-input"
              placeholder="Thesis (Imagine your spouse is asking you to drop it. How would you defend it?)"
              rows={3}
              value={d.thesis}
              onChange={(e) => setD({ ...d, thesis: e.target.value })}
            />
            <div className="row gap">
              <Button onClick={commit} disabled={!valid} hint={SUBMIT_KEYS}>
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
                <div className="project-row-text" onClick={() => setD({ id: p.id, name: p.name, description: p.description ?? '', thesis: p.thesis })}>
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
      </div>
    </Screen>
  )
}
