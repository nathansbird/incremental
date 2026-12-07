import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useState, type ReactNode } from 'react'
import { proposalId, splitBrief, type Proposal, type Segment } from '../../../shared/brief'
import type { Data, Task } from '../../../shared/types'
import { dateKey } from '../lib/date'
import { DEFAULT_DIFFICULTY, activeProjects, nextDifficulty, projectById, useStore } from '../lib/store'
import { BriefChart } from './briefChart'
import { CheckIcon } from './icons'
import { Markdown } from './markdown'
import { Picker } from './picker'
import { Button, Pips, ease } from './ui'

/** Where an added proposal is now: still in the backlog, or already pulled onto a day. */
function placed(data: Data, id: string): { task: Task; where: 'backlog' | 'planned' } | null {
  const b = data.backlog.find((t) => t.id === id)
  if (b) return { task: b, where: 'backlog' }
  for (const d of Object.values(data.days)) {
    const t = d.tasks.find((x) => x.id === id)
    if (t) return { task: t, where: 'planned' }
  }
  return null
}

function ProposalCard({ date, task, n }: { date: string; task: Proposal; n: number }) {
  const { data, update } = useStore()
  const id = proposalId(date, n, task.title)
  const at = placed(data, id)
  const projects = activeProjects(data)
  const named = task.project?.toLowerCase()
  const [projectId, setProjectId] = useState(projects.find((p) => p.id === task.project || p.name.toLowerCase() === named)?.id ?? '')
  const [title, setTitle] = useState(task.title)
  const [difficulty, setDifficulty] = useState(task.difficulty ?? DEFAULT_DIFFICULTY)
  const [dismissed, setDismissed] = useState(false)
  const ready = !!projectId && !!title.trim()

  const add = () => {
    if (!ready) return
    update((d) => {
      if (placed(d, id)) return
      d.backlog.push({ id, projectId, title: title.trim(), difficulty, done: false, createdOn: dateKey() })
    })
  }
  const undo = () => update((d) => void (d.backlog = d.backlog.filter((t) => t.id !== id)))

  if (at || dismissed) {
    return (
      <motion.div className={`proposal settled ${at ? '' : 'dismissed'}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, ease }}>
        <span className="proposal-mark">{at && <CheckIcon />}</span>
        <span className="proposal-settled-title">{at?.task.title ?? task.title}</span>
        <span className="mono proposal-state">
          {!at ? 'dismissed' : at.where === 'planned' ? 'planned' : `in ${projectById(data, at.task.projectId)?.name ?? ''} backlog`}
        </span>
        {at?.where === 'backlog' && (
          <Button variant="quiet" onClick={undo}>
            Undo
          </Button>
        )}
        {!at && (
          <Button variant="quiet" onClick={() => setDismissed(false)}>
            Restore
          </Button>
        )}
      </motion.div>
    )
  }

  return (
    <motion.div className="proposal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, ease }}>
      <input
        className="proposal-title"
        value={title}
        aria-label="Task title"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
            e.preventDefault()
            add()
          }
        }}
      />
      {task.why && <p className="proposal-why">{task.why}</p>}
      <div className="proposal-foot">
        <Picker
          label="Project"
          value={projectId}
          groups={[{ options: projects.map((p) => ({ id: p.id, title: p.name })) }]}
          onPick={setProjectId}
        />
        <button className="pips-btn proposal-diff" onClick={() => setDifficulty(nextDifficulty(difficulty))} title="Change difficulty">
          <Pips n={difficulty} />
          <span className="mono">{difficulty}</span>
        </button>
        <span className="proposal-spacer" />
        <Button variant="quiet" onClick={() => setDismissed(true)}>
          Dismiss
        </Button>
        <Button variant="ghost" onClick={add} disabled={!ready}>
          Add to backlog
        </Button>
      </div>
    </motion.div>
  )
}

type Group = { kind: 'tasks'; items: Extract<Segment, { kind: 'task' }>[] } | Exclude<Segment, { kind: 'task' }>

function group(segments: Segment[]): Group[] {
  const out: Group[] = []
  for (const s of segments) {
    const last = out.at(-1)
    if (s.kind !== 'task') out.push(s)
    else if (last?.kind === 'tasks') last.items.push(s)
    else out.push({ kind: 'tasks', items: [s] })
  }
  return out
}

/** A brief's text with its charts and suggested tasks in place. */
export function BriefBody({ date, body }: { date: string; body: string }) {
  const groups = useMemo(() => group(splitBrief(body)), [body])
  return (
    <div className="brief-body">
      {groups.map((g, i): ReactNode => {
        if (g.kind === 'markdown') return <Markdown key={i} className="morning-brief-body" text={g.text} />
        if (g.kind === 'code')
          return (
            <pre key={i} className="md-pre">
              <code>{g.text}</code>
            </pre>
          )
        if (g.kind === 'chart') return <BriefChart key={i} chart={g.chart} />
        if (g.kind === 'invalid')
          return (
            <p key={i} className="bc-invalid mono">
              {g.lang} block {g.at} skipped: {g.error}
            </p>
          )
        return (
          <section key={i} className="proposals">
            <div className="label">Suggested for your backlog</div>
            <AnimatePresence initial={false}>
              {g.items.map((t) => (
                <ProposalCard key={t.n} date={date} task={t.task} n={t.n} />
              ))}
            </AnimatePresence>
          </section>
        )
      })}
    </div>
  )
}
