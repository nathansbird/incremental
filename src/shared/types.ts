// Shared data model. The renderer holds it as one document; main stores it as Postgres rows.

export interface Project {
  id: string
  name: string
  description?: string
  thesis: string
  /** index into the categorical palette; fixed at creation so color follows the entity */
  slot: number
  createdAt: string
  archived?: boolean
}

export interface Task {
  id: string
  projectId: string
  title: string
  /** one of DIFFICULTY_STEPS */
  difficulty: number
  done: boolean
  /** ISO date the task was first written */
  createdOn: string
  /** set during review for unfinished tasks */
  fate?: 'carry' | 'drop'
  /** set aside during the day: out of the plan, never carried over, not counted as a miss */
  skipped?: boolean
}

export interface Ratings {
  planning: number | null
  alignment: number | null
  satisfaction: number | null
}

export interface ProjectDay {
  projectId: string
  /** null until decided */
  working: boolean | null
  urgency: number | null
  difficulty: number | null
  morning: string
  night: string
  ratings: Ratings
  /** true once yesterday's notes have been read in full */
  readYesterday: boolean
}

export type Phase = 'center' | 'plan' | 'brief' | 'today' | 'review' | 'reveal' | 'closed'

export interface Score {
  /** percent change applied to the index, clamped to [-0.2, 1] */
  delta: number
  headline: string
  rationale: string
  source: 'claude' | 'local'
  model?: string
  at: string
}

export interface Day {
  date: string
  phase: Phase
  startedAt: string
  closedAt?: string
  /** project ids in the order they were centered */
  order: string[]
  projects: Record<string, ProjectDay>
  tasks: Task[]
  /** index into `order` (center) or working list (plan/review) to resume a flow */
  cursor: number
  score?: Score
  /** closed without review — no score, index unchanged */
  skipped?: boolean
}

export interface Settings {
  model: string
}

/** Preferences that belong to this Mac, kept in a local file instead of the shared database. */
export interface Prefs {
  /** focus mode hides the window and moves the chosen tasks to the menubar */
  menubarFocus: boolean
}

export const DEFAULT_PREFS: Prefs = { menubarFocus: false }

/** A focused task as the menubar panel shows it. */
export interface FocusItem {
  id: string
  title: string
  project: string
  difficulty: number
  done: boolean
}

/** What was clicked in the menubar: a task to tick or untick, or the way back to the window. */
export type MenubarEvent = { type: 'toggle'; id: string } | { type: 'exit' }

export interface Data {
  version: 1
  projects: Project[]
  days: Record<string, Day>
  /** carry-over pool: suggestions, never obligations */
  backlog: Task[]
  settings: Settings
}

/** What the scorer sees. Built in the renderer, scored in main. */
export interface ScoreRequest {
  date: string
  projects: {
    name: string
    description?: string
    thesis: string
    working: boolean
    urgency: number | null
    difficulty: number | null
    morning: string
    night: string
    ratings: Ratings
    tasks: { title: string; difficulty: number; done: boolean; skipped?: boolean }[]
  }[]
  recent: { date: string; delta: number }[]
  model: string
}

export interface KeyStatus {
  hasKey: boolean
  source: 'env' | 'stored' | null
}

export interface DbStatus {
  configured: boolean
  source: 'env' | 'stored' | 'browser' | null
  /** host and database name, never the credentials */
  host: string | null
}

export interface Bridge {
  kind: 'electron' | 'web'
  load(): Promise<Data | null>
  save(data: Data): Promise<void>
  dbStatus(): Promise<DbStatus>
  setDb(url: string | null): Promise<DbStatus>
  keyStatus(): Promise<KeyStatus>
  setKey(key: string | null): Promise<KeyStatus>
  score(req: ScoreRequest): Promise<Score>
  prefs(): Promise<Prefs>
  setPrefs(patch: Partial<Prefs>): Promise<Prefs>
  /** Hide the window and show these tasks under a menubar item; null brings the window back. */
  menubar(items: FocusItem[] | null): Promise<void>
  /** Listen for clicks in the menubar panel. Returns the unsubscribe. */
  onMenubar(fn: (e: MenubarEvent) => void): () => void
}

/** The menubar panel's own, much smaller bridge. */
export interface PanelBridge {
  items(): Promise<FocusItem[]>
  onItems(fn: (items: FocusItem[]) => void): () => void
  toggle(id: string): void
  exit(): void
  resize(height: number): void
  close(): void
}

export const DEFAULT_MODEL = 'claude-opus-5-5'
/** Urgency and difficulty, for projects and tasks alike. */
export const DIFFICULTY_STEPS = [1, 2, 5, 10]

/** Journal word targets: required to continue, encouraged, celebrated. */
export const WORDS = { required: 30, encouraged: 50, celebrated: 100 }
