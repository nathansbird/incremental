import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import type { RowStore, SyncRow } from '../../src/shared/store'
import type { ServerInfo } from '../../src/shared/types'
import { DIFFICULTY_STEPS } from '../../src/shared/types'
import * as domain from './domain'
import { HttpError } from './domain'
import type { KeyStore } from './keys'
import { mcpResponse } from './mcp'
import { VERSION } from './version'

const MAX_PUSH_ROWS = 2000

const difficulty = z.number().int().refine((n) => DIFFICULTY_STEPS.includes(n), `Difficulty must be one of ${DIFFICULTY_STEPS.join(', ')}.`)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Dates are YYYY-MM-DD.')

const NewTask = z.object({ project: z.string().min(1), title: z.string().min(1), difficulty })
const TaskPatch = z.object({ title: z.string().min(1).optional(), difficulty: difficulty.optional(), done: z.boolean().optional(), skipped: z.boolean().optional() })
const NoteInput = z.object({
  title: z.string().optional(),
  body: z.string().optional(),
  project: z.string().nullable().optional(),
  taskId: z.string().nullable().optional()
})
const Push = z.object({
  rows: z
    .array(z.object({ table: z.string(), key: z.string(), data: z.record(z.string(), z.unknown()), clocks: z.record(z.string(), z.string()) }))
    .max(MAX_PUSH_ROWS)
})
const KeyName = z.object({ name: z.string().trim().min(1).max(100) })

async function body<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    throw new HttpError(400, 'Body must be JSON.')
  }
  return schema.parse(raw)
}

const dateParam = (c: Context) => date.parse(c.req.param('date'))

export function createApp(store: RowStore, keys: KeyStore): Hono {
  const app = new Hono()
  const instance = store.meta('instance') ?? store.setMeta('instance', crypto.randomUUID())

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status)
    if (err instanceof z.ZodError) return c.json({ error: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') }, 400)
    console.error(err)
    return c.json({ error: 'Internal error.' }, 500)
  })
  app.notFound((c) => c.json({ error: 'Not found.' }, 404))

  app.get('/health', (c) => c.json({ ok: true }))

  app.use('/v1/*', async (c, next) => {
    const header = c.req.header('authorization') ?? ''
    const key = header.match(/^Bearer\s+(\S+)$/i)?.[1]
    if (!key) return c.json({ error: 'Missing API key. Send Authorization: Bearer <key>.' }, 401)
    if (!keys.check(key)) return c.json({ error: 'API key not recognised or revoked.' }, 401)
    await next()
  })
  app.use('/mcp', async (c, next) => {
    const key = (c.req.header('authorization') ?? '').match(/^Bearer\s+(\S+)$/i)?.[1]
    if (!key || !keys.check(key)) return c.json({ error: 'API key not recognised or revoked.' }, 401)
    await next()
  })

  app.get('/v1/status', (c) => c.json({ instance, version: VERSION } satisfies ServerInfo))

  app.post('/v1/sync/push', bodyLimit({ maxSize: 10 * 1024 * 1024, onError: (c) => c.json({ error: 'Push is too large.' }, 413) }), async (c) => {
    const { rows } = await body(c, Push)
    let merged
    try {
      merged = store.apply(rows as SyncRow[])
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : 'Malformed rows.')
    }
    return c.json({ accepted: merged.changed })
  })

  app.get('/v1/sync/pull', (c) => {
    const since = z.coerce.number().int().min(0).default(0).parse(c.req.query('since'))
    const limit = z.coerce.number().int().min(1).default(500).parse(c.req.query('limit'))
    return c.json(store.since(since, Math.min(limit, 1000)))
  })

  app.use('/v1/*', bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json({ error: 'Body is too large.' }, 413) }))

  app.get('/v1/data', (c) => c.json(store.load()))

  app.get('/v1/projects', (c) => c.json(store.load().projects))

  app.get('/v1/days', (c) => {
    const from = date.optional().parse(c.req.query('from'))
    const to = date.optional().parse(c.req.query('to'))
    return c.json(domain.listDays(store.load(), from, to))
  })
  app.get('/v1/days/:date', (c) => c.json(domain.dayView(store.load(), dateParam(c))))

  app.post('/v1/days/:date/tasks', async (c) => {
    const d = dateParam(c)
    const input = await body(c, NewTask)
    return c.json(store.edit((draft) => domain.addDayTask(draft, d, input)), 201)
  })
  app.patch('/v1/days/:date/tasks/:id', async (c) => {
    const d = dateParam(c)
    const patch = await body(c, TaskPatch)
    return c.json(store.edit((draft) => domain.updateTask(draft, d, c.req.param('id'), patch)))
  })
  app.delete('/v1/days/:date/tasks/:id', (c) => {
    const d = dateParam(c)
    store.edit((draft) => domain.deleteTask(draft, d, c.req.param('id')))
    return c.body(null, 204)
  })

  app.get('/v1/backlog', (c) => c.json(domain.backlogView(store.load())))
  app.post('/v1/backlog', async (c) => {
    const input = await body(c, NewTask)
    return c.json(store.edit((draft) => domain.addBacklog(draft, input)), 201)
  })
  app.delete('/v1/backlog/:id', (c) => {
    store.edit((draft) => domain.deleteBacklog(draft, c.req.param('id')))
    return c.body(null, 204)
  })

  app.get('/v1/notes', (c) => c.json(domain.listNotes(store.load(), { project: c.req.query('project'), q: c.req.query('q') })))
  app.get('/v1/notes/:id', (c) => c.json(domain.getNote(store.load(), c.req.param('id'))))
  app.post('/v1/notes', async (c) => {
    const input = await body(c, NoteInput)
    return c.json(store.edit((draft) => domain.createNote(draft, input)), 201)
  })
  app.patch('/v1/notes/:id', async (c) => {
    const input = await body(c, NoteInput)
    return c.json(store.edit((draft) => domain.updateNote(draft, c.req.param('id'), input)))
  })
  app.delete('/v1/notes/:id', (c) => {
    store.edit((draft) => domain.deleteNote(draft, c.req.param('id')))
    return c.body(null, 204)
  })

  app.get('/v1/keys', (c) => c.json(keys.list()))
  app.post('/v1/keys', async (c) => {
    const { name } = await body(c, KeyName)
    const { key, info } = keys.create(name)
    return c.json({ ...info, key }, 201)
  })
  app.delete('/v1/keys/:id', (c) => {
    if (!keys.revoke(c.req.param('id'))) throw new HttpError(404, 'Key not found or already revoked.')
    return c.body(null, 204)
  })

  app.post('/mcp', (c) => mcpResponse(store, c.req.raw))
  app.on(['GET', 'DELETE'], '/mcp', (c) => c.json({ error: 'This MCP endpoint is stateless. Use POST.' }, 405))

  return app
}
