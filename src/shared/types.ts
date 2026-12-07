// Shared data model. The renderer holds it as one document; main and the server store it as synced rows.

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

export interface Note {
  id: string
  title: string
  body: string
  /** absent on a general note */
  projectId?: string
  /** the task it was written against; task ids survive carry-over */
  taskId?: string
  createdAt: string
  updatedAt: string
}

/** Written by an agent for one morning, shown before centering. Markdown with fenced chart and task blocks (see shared/brief.ts). */
export interface MorningBrief {
  date: string
  body: string
  createdAt: string
  updatedAt: string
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
  /** the morning brief was read before centering */
  briefRead?: boolean
}

export interface Settings {
  model: string
}

/** Preferences that belong to this Mac, kept in a local file instead of the synced data. */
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

/** Fingers landing on or leaving the trackpad during a two-finger scroll. */
export interface ScrollTouch {
  down: boolean
  /** macOS natural scrolling: content follows the fingers */
  natural: boolean
}

/** What was clicked in the menubar: a task to tick or untick, or the way back to the window. */
export type MenubarEvent = { type: 'toggle'; id: string } | { type: 'exit' }

export interface Data {
  version: 1
  projects: Project[]
  days: Record<string, Day>
  /** carry-over pool: suggestions, never obligations */
  backlog: Task[]
  notes: Note[]
  /** by date */
  briefs: Record<string, MorningBrief>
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

/** Where the data lives besides this Mac. `none` until the first launch's choice is made. */
export type SyncMode = 'none' | 'offline' | 'server'

export type ConnectRequest = { mode: 'offline' } | { mode: 'server'; url: string; key: string }

export interface SyncStatus {
  mode: SyncMode
  /** the server's address, never the key */
  url: string | null
  /** env means INCREMENTAL_SERVER_URL and INCREMENTAL_API_KEY, which the app can't change */
  source: 'env' | 'stored' | 'browser' | null
  state: 'idle' | 'syncing' | 'unreachable' | 'rejected' | 'error'
  /** rows edited here that the server hasn't received */
  pending: number
  lastSyncedAt: string | null
  error: string | null
}

/** A loaded document and the revision main diffs its next save against. */
export interface Loaded {
  data: Data
  rev: number
}

/** What GET /v1/status answers. `instance` changes only when the server's data is replaced. */
export interface ServerInfo {
  instance: string
  version: string
}

export interface Bridge {
  kind: 'electron' | 'web'
  load(): Promise<Loaded>
  /** `rev` is the revision of the load this document grew from. */
  save(data: Data, rev: number): Promise<void>
  syncStatus(): Promise<SyncStatus>
  /** Choose offline, or a server (verified before it's kept). Resolves after the first sync. */
  connect(req: ConnectRequest): Promise<SyncStatus>
  syncNow(): Promise<SyncStatus>
  onSyncStatus(fn: (s: SyncStatus) => void): () => void
  /** Another device or an integration changed the data. Returns the unsubscribe. */
  onRemoteChange(fn: () => void): () => void
  keyStatus(): Promise<KeyStatus>
  setKey(key: string | null): Promise<KeyStatus>
  score(req: ScoreRequest): Promise<Score>
  prefs(): Promise<Prefs>
  setPrefs(patch: Partial<Prefs>): Promise<Prefs>
  /** Hide the window and show these tasks under a menubar item; null brings the window back. */
  menubar(items: FocusItem[] | null): Promise<void>
  /** Listen for clicks in the menubar panel. Returns the unsubscribe. */
  onMenubar(fn: (e: MenubarEvent) => void): () => void
  /** Start macOS dictation in the focused text field. */
  dictate(): Promise<void>
  /** One tap of trackpad haptic feedback. */
  haptic(): void
  /** Listen for the trackpad being touched and released while scrolling. Returns the unsubscribe. */
  onScrollTouch(fn: (e: ScrollTouch) => void): () => void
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
