// Rich blocks inside a morning brief. Agents write them as fenced ```chart and ```task blocks holding JSON.

import { DIFFICULTY_STEPS } from './types'

export type Format = 'number' | 'percent'

export interface Series {
  key: string
  label?: string
  dashed?: boolean
}

interface Common {
  title?: string
  caption?: string
  format?: Format
  unit?: string
}

export type Row = Record<string, string | number | null>

export interface LineChart extends Common {
  type: 'line' | 'area'
  x: string
  series: Series[]
  data: Row[]
  baseline?: number
}

export interface BarChart extends Common {
  type: 'bar'
  x: string
  series: Series[]
  data: Row[]
  stacked?: boolean
  horizontal?: boolean
}

export interface DonutChart extends Common {
  type: 'donut'
  data: { label: string; value: number }[]
  center?: { value: string | number; label?: string }
}

export interface Stat {
  label: string
  value: string | number
  format?: Format
  unit?: string
  /** fractional change, 0.12 is +12% */
  delta?: number
  note?: string
  trend?: number[]
}

export interface StatsChart {
  type: 'stats'
  title?: string
  caption?: string
  items: Stat[]
}

export type Chart = LineChart | BarChart | DonutChart | StatsChart

export interface Proposal {
  title: string
  project?: string
  difficulty?: number
  why?: string
}

export type Segment =
  | { kind: 'markdown'; text: string }
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'chart'; chart: Chart }
  | { kind: 'task'; task: Proposal; n: number }
  | { kind: 'invalid'; lang: string; at: number; error: string }

export const MAX_SERIES = 4
export const MAX_SLICES = 8
export const MAX_STATS = 4

type Obj = Record<string, unknown>

class Invalid extends Error {}

const fail = (msg: string): never => {
  throw new Invalid(msg)
}

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function optStr(o: Obj, k: string): string | undefined {
  if (o[k] === undefined) return undefined
  if (typeof o[k] !== 'string') fail(`"${k}" must be a string.`)
  return o[k] as string
}

function reqStr(o: Obj, k: string): string {
  const s = optStr(o, k)
  if (!s?.trim()) fail(`"${k}" is required.`)
  return s!.trim()
}

function optFormat(o: Obj): Format | undefined {
  const f = optStr(o, 'format')
  if (f !== undefined && f !== 'number' && f !== 'percent') fail('"format" must be "number" or "percent".')
  return f as Format | undefined
}

const common = (o: Obj): Common => ({ title: optStr(o, 'title'), caption: optStr(o, 'caption'), format: optFormat(o), unit: optStr(o, 'unit') })

function series(o: Obj): Series[] {
  const raw = o.series
  if (!Array.isArray(raw) || raw.length === 0) fail('"series" must be a non-empty array of { key, label?, dashed? }.')
  const list = raw as unknown[]
  if (list.length > MAX_SERIES) fail(`At most ${MAX_SERIES} series.`)
  return list.map((s, i) => {
    if (typeof s === 'string') return { key: s }
    if (!isObj(s)) fail(`series[${i}] must be an object or a key.`)
    const so = s as Obj
    return { key: reqStr(so, 'key'), label: optStr(so, 'label'), dashed: so.dashed === true || undefined }
  })
}

function rows(o: Obj, x: string, keys: string[], min: number): Row[] {
  if (!Array.isArray(o.data) || o.data.length < min) fail(`"data" must be an array of at least ${min} row${min > 1 ? 's' : ''}.`)
  return (o.data as unknown[]).map((r, i) => {
    if (!isObj(r)) fail(`data[${i}] must be an object.`)
    const ro = r as Obj
    if (typeof ro[x] !== 'string' && !isNum(ro[x])) fail(`data[${i}].${x} must be a string or number.`)
    for (const k of keys) if (ro[k] !== undefined && ro[k] !== null && !isNum(ro[k])) fail(`data[${i}].${k} must be a number or null.`)
    return ro as Row
  })
}

export function parseChart(v: unknown): Chart {
  if (!isObj(v)) return fail('A chart must be a JSON object.')
  const type = v.type
  if (type === 'line' || type === 'area' || type === 'bar') {
    const x = reqStr(v, 'x')
    const s = series(v)
    const data = rows(v, x, s.map((z) => z.key), type === 'bar' ? 1 : 2)
    if (type === 'bar') return { type, ...common(v), x, series: s, data, stacked: v.stacked === true || undefined, horizontal: v.horizontal === true || undefined }
    if (v.baseline !== undefined && !isNum(v.baseline)) fail('"baseline" must be a number.')
    return { type, ...common(v), x, series: s, data, baseline: v.baseline as number | undefined }
  }
  if (type === 'donut') {
    if (!Array.isArray(v.data) || v.data.length === 0) fail('"data" must be a non-empty array of { label, value }.')
    const list = v.data as unknown[]
    if (list.length > MAX_SLICES) fail(`At most ${MAX_SLICES} slices.`)
    const data = list.map((d, i) => {
      if (!isObj(d) || !isNum(d.value) || d.value < 0) return fail(`data[${i}] needs a label and a non-negative value.`)
      return { label: reqStr(d, 'label'), value: d.value }
    })
    let center: DonutChart['center']
    if (v.center !== undefined) {
      if (!isObj(v.center) || (typeof v.center.value !== 'string' && !isNum(v.center.value))) fail('"center" must be { value, label? }.')
      const c = v.center as Obj
      center = { value: c.value as string | number, label: optStr(c, 'label') }
    }
    return { type, ...common(v), data, center }
  }
  if (type === 'stats') {
    if (!Array.isArray(v.items) || v.items.length === 0) fail('"items" must be a non-empty array.')
    const list = v.items as unknown[]
    if (list.length > MAX_STATS) fail(`At most ${MAX_STATS} stats.`)
    const items = list.map((it, i): Stat => {
      if (!isObj(it)) return fail(`items[${i}] must be an object.`)
      if (typeof it.value !== 'string' && !isNum(it.value)) fail(`items[${i}].value must be a string or number.`)
      if (it.delta !== undefined && !isNum(it.delta)) fail(`items[${i}].delta must be a number.`)
      if (it.trend !== undefined && (!Array.isArray(it.trend) || it.trend.length < 2 || !it.trend.every(isNum)))
        fail(`items[${i}].trend must be an array of at least 2 numbers.`)
      return {
        label: reqStr(it, 'label'),
        value: it.value as string | number,
        format: optFormat(it),
        unit: optStr(it, 'unit'),
        delta: it.delta as number | undefined,
        note: optStr(it, 'note'),
        trend: it.trend as number[] | undefined
      }
    })
    return { type, title: optStr(v, 'title'), caption: optStr(v, 'caption'), items }
  }
  return fail('"type" must be one of line, area, bar, donut, stats.')
}

export function parseProposal(v: unknown): Proposal {
  if (!isObj(v)) return fail('A task must be a JSON object.')
  if (v.difficulty !== undefined && (!isNum(v.difficulty) || !DIFFICULTY_STEPS.includes(v.difficulty)))
    fail(`"difficulty" must be one of ${DIFFICULTY_STEPS.join(', ')}.`)
  return { title: reqStr(v, 'title'), project: optStr(v, 'project')?.trim() || undefined, difficulty: v.difficulty as number | undefined, why: optStr(v, 'why') }
}

const FENCE = /^\s*(`{3,}|~{3,})\s*([\w-]*)\s*$/

function block(lang: 'chart' | 'task', at: number, text: string, n: number): Segment[] {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (e) {
    return [{ kind: 'invalid', lang, at, error: `Not valid JSON: ${(e as Error).message}` }]
  }
  try {
    if (lang === 'chart') return [{ kind: 'chart', chart: parseChart(json) }]
    const list = Array.isArray(json) ? json : [json]
    return list.map((t, i) => ({ kind: 'task', task: parseProposal(t), n: n + i }))
  } catch (e) {
    if (e instanceof Invalid) return [{ kind: 'invalid', lang, at, error: e.message }]
    throw e
  }
}

/** Splits a brief into markdown runs and the fenced blocks between them. Tasks are numbered in order of appearance. */
export function splitBrief(body: string): Segment[] {
  const lines = body.replace(/\r\n?/g, '\n').split('\n')
  const out: Segment[] = []
  let text: string[] = []
  let tasks = 0
  const blocks = { chart: 0, task: 0 }
  const flush = () => {
    if (text.join('').trim()) out.push({ kind: 'markdown', text: text.join('\n') })
    text = []
  }
  for (let i = 0; i < lines.length; i++) {
    const open = lines[i].match(FENCE)
    if (!open) {
      text.push(lines[i])
      continue
    }
    flush()
    const fence = open[1]
    const lang = open[2].toLowerCase()
    const closes = (line: string) => {
      const t = line.trim()
      return t.length >= fence.length && t === fence[0].repeat(t.length)
    }
    const inner: string[] = []
    for (i++; i < lines.length && !closes(lines[i]); i++) inner.push(lines[i])
    const raw = inner.join('\n')
    if (lang === 'chart' || lang === 'task' || lang === 'tasks') {
      const kind = lang === 'chart' ? 'chart' : 'task'
      const segs = block(kind, ++blocks[kind], raw, tasks)
      tasks += segs.filter((s) => s.kind === 'task').length
      out.push(...segs)
    } else out.push({ kind: 'code', lang, text: raw })
  }
  flush()
  return out
}

/** Problems an agent should fix before the brief is stored, one line each. */
export function briefErrors(body: string, knownProject: (ref: string) => boolean): string[] {
  const errors: string[] = []
  for (const s of splitBrief(body)) {
    if (s.kind === 'task' && s.task.project && !knownProject(s.task.project)) errors.push(`task "${s.task.title}": no project named "${s.task.project}".`)
    if (s.kind === 'invalid') errors.push(`${s.lang} block ${s.at}: ${s.error}`)
  }
  return errors
}

/** A stable task id for a proposal, so the brief knows whether it was already added. */
export function proposalId(date: string, n: number, title: string): string {
  const src = `${date}|${n}|${title}`
  let a = 5381
  let b = 52711
  for (let i = 0; i < src.length; i++) {
    const c = src.charCodeAt(i)
    a = (a * 33) ^ c
    b = (b * 31) ^ c
  }
  return `bp${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`.slice(0, 16)
}

export function formatValue(v: number, format?: Format, unit?: string): string {
  const n =
    format === 'percent'
      ? `${(v * 100).toLocaleString(undefined, { maximumFractionDigits: Math.abs(v) < 0.1 ? 1 : 0 })}%`
      : v.toLocaleString(undefined, { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 })
  return unit ? `${n}${unit}` : n
}
