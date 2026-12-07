import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { z } from 'zod'
import type { RowStore } from '../../src/shared/store'
import { DIFFICULTY_STEPS } from '../../src/shared/types'
import { VERSION } from './version'
import * as domain from './domain'

const json = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] })

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('A date as YYYY-MM-DD.')
const difficulty = z
  .number()
  .int()
  .refine((n) => DIFFICULTY_STEPS.includes(n))
  .describe(`Effort on the 1, 2, 5, 10 scale: 1 trivial, 2 small, 5 substantial, 10 the hardest thing of the day.`)
const project = z.string().describe('A project id, or its name (case is ignored).')

const BRIEF_GUIDE = `Post the morning brief for a day. The person reads it when they open the app that morning, before going through their projects, and can reopen it from the brief tab any time that day. Posting again for the same date replaces the body, but a brief the person has already read is not shown again on its own. Without a date, uses the server's today.

The body is Markdown (headings, bold, italics, links, lists, simple tables, inline code). Plain text works too and keeps its line breaks.

Charts and suggested tasks go in fenced blocks holding JSON, placed wherever they belong in the text. A block that does not check out rejects the whole post with a list of what to fix.

\`\`\`chart blocks. Every chart takes optional "title", "caption", "format" ("number" or "percent", where percent values are fractions: 0.12 shows as 12%) and "unit" (appended as written, e.g. " pts" or "h").
- line or area: {"type":"area","x":"date","series":[{"key":"value","label":"Index"}],"data":[{"date":"2026-12-01","value":1.02},...],"baseline":1}. At least 2 rows. x values may be YYYY-MM-DD dates (shown as "Dec 1") or labels. Up to 4 series; a series may set "dashed":true. "baseline" draws a dotted reference line.
- bar: same x/series/data shape, at least 1 row, plus "stacked":true for stacked bars and "horizontal":true for long category labels.
- donut: {"type":"donut","data":[{"label":"Collide","value":12},...],"center":{"value":"21","label":"points"}}. Up to 8 slices; center defaults to the total.
- stats: {"type":"stats","items":[{"label":"Index","value":1.0412,"delta":0.031,"note":"vs last week","trend":[1,1.01,1.03,1.04]}]}. Up to 4 tiles. "delta" is a fractional change (0.031 shows as +3.1%), "trend" draws a sparkline.
Charts are drawn in one ink color; series are told apart by opacity and dashes, so keep to the few that matter.

\`\`\`task blocks suggest something for the backlog. The person sees each as a card, can edit its title and difficulty, picks or confirms the project, and adds it or dismisses it. Nothing lands in the backlog until they add it. {"title":"Draft the pricing page copy","project":"Collide","difficulty":2,"why":"You mentioned it in two journal entries and it unblocks launch."}. "title" is required. "project" is optional, but when given it must match a project's name or id. "difficulty" is optional, on the ${DIFFICULTY_STEPS.join(', ')} scale. "why" is one short sentence on why it's worth doing. A block may also hold an array of tasks. Suggest a few well-chosen tasks, not a list of everything.`

function build(store: RowStore): McpServer {
  const server = new McpServer({ name: 'incremental', version: VERSION })

  server.registerTool(
    'list_projects',
    {
      description:
        'List the projects the person works across in Incremental, with id, name, description, thesis (why the project matters) and whether it is archived. Call this first to learn project names and ids.',
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    () => json(store.load().projects)
  )

  server.registerTool(
    'get_day',
    {
      description:
        "Get one day: its phase (center, plan, brief, today, review, reveal, closed), each project's journal entries (morning and night), urgency, difficulty and ratings, the planned tasks with done/skipped state, and the score once the day is closed. Without a date, returns the most recent day, which is usually today.",
      inputSchema: { date: date.optional() },
      annotations: { readOnlyHint: true }
    },
    ({ date }) => {
      const data = store.load()
      const d = date ?? domain.latestDate(data)
      if (!d) return json({ message: 'No days have been recorded yet.' })
      return json(domain.dayView(data, d))
    }
  )

  server.registerTool(
    'add_task',
    {
      description:
        "Add an action item. With a date, it goes on that day's plan (the day must exist and not be closed). Without a date, it goes on the most recent day if that day is still open, and otherwise into the backlog, the pool of carried-over suggestions the person pulls from when planning. The result says where it went.",
      inputSchema: { project, title: z.string().min(1).describe('A short, concrete action.'), difficulty, date: date.optional() }
    },
    (input) => json(store.edit((draft) => domain.addTaskAnywhere(draft, input)))
  )

  server.registerTool(
    'update_task',
    {
      description: "Change a task on a day's plan: its title or difficulty, mark it done or not done, or set it aside as skipped (out of the plan, not counted as a miss). Get the date and task id from get_day.",
      inputSchema: {
        date,
        id: z.string().describe('The task id.'),
        title: z.string().min(1).optional(),
        difficulty: difficulty.optional(),
        done: z.boolean().optional(),
        skipped: z.boolean().optional()
      }
    },
    ({ date, id, ...patch }) => json(store.edit((draft) => domain.updateTask(draft, date, id, patch)))
  )

  server.registerTool(
    'list_backlog',
    {
      description: 'List the backlog: unfinished tasks carried over from earlier days, plus tasks added for later. These are suggestions, not obligations.',
      inputSchema: {},
      annotations: { readOnlyHint: true }
    },
    () => json(domain.backlogView(store.load()))
  )

  server.registerTool(
    'list_notes',
    {
      description: 'List notes, most recently edited first, optionally for one project and/or matching a search query in the title or body. Notes without a project are general notes.',
      inputSchema: { project: project.optional(), query: z.string().optional().describe('Case-insensitive text to look for in title or body.') },
      annotations: { readOnlyHint: true }
    },
    ({ project, query }) => json(domain.listNotes(store.load(), { project, q: query }))
  )

  server.registerTool(
    'get_note',
    { description: 'Get one note in full by id.', inputSchema: { id: z.string() }, annotations: { readOnlyHint: true } },
    ({ id }) => json(domain.getNote(store.load(), id))
  )

  server.registerTool(
    'create_note',
    {
      description: 'Write a new note. Attach it to a project, and optionally to a task (which also sets the project). Leave both out for a general note.',
      inputSchema: {
        title: z.string().optional(),
        body: z.string().optional().describe('Plain text.'),
        project: project.optional(),
        taskId: z.string().optional().describe('The id of a task on any day or in the backlog.')
      }
    },
    (input) => json(store.edit((draft) => domain.createNote(draft, input)))
  )

  server.registerTool(
    'update_note',
    {
      description: "Edit a note. Only the fields you pass change. body replaces the whole body, so read the note first if you mean to append. Pass project or taskId as null to detach.",
      inputSchema: {
        id: z.string(),
        title: z.string().optional(),
        body: z.string().optional(),
        project: project.nullable().optional(),
        taskId: z.string().nullable().optional()
      }
    },
    ({ id, ...input }) => json(store.edit((draft) => domain.updateNote(draft, id, input)))
  )

  server.registerTool(
    'post_brief',
    {
      description: BRIEF_GUIDE,
      inputSchema: { body: z.string().min(1).describe('Markdown, with optional ```chart and ```task blocks.'), date: date.optional() }
    },
    ({ body, date }) => json(store.edit((draft) => domain.postBrief(draft, date ?? domain.today(), body)))
  )

  server.registerTool(
    'get_journal',
    {
      description:
        "Read a project's journal: the morning entry (intent, written before planning) and night entry (reflection, written at review) for each day, with that day's urgency, difficulty and ratings (Planning, Alignment, Satisfaction, 1 to 5). Oldest first; days without writing are left out.",
      inputSchema: { project, from: date.optional(), to: date.optional() },
      annotations: { readOnlyHint: true }
    },
    ({ project, from, to }) => json(domain.journal(store.load(), project, from, to))
  )

  return server
}

export async function mcpResponse(store: RowStore, req: Request): Promise<Response> {
  const server = build(store)
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  try {
    return await transport.handleRequest(req)
  } finally {
    await server.close()
  }
}
