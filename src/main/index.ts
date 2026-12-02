import { app, BrowserWindow, ipcMain, safeStorage, screen, shell, nativeTheme, type Rectangle } from 'electron'
import { join } from 'node:path'
import { promises as fs, existsSync } from 'node:fs'
import type { Data, DbStatus, KeyStatus, Score, ScoreRequest } from '../shared/types'
import { localScore } from '../shared/score'
import { scoreWithClaude } from './scorer'
import * as db from './db'

const dir = () => app.getPath('userData')
const keyFile = () => join(dir(), 'anthropic.key')
const dbFile = () => join(dir(), 'database.key')

async function atomicWrite(path: string, contents: string | Buffer) {
  const tmp = `${path}.tmp`
  await fs.writeFile(tmp, contents)
  await fs.rename(tmp, path)
}

async function readSecret(path: string): Promise<string | null> {
  if (!existsSync(path)) return null
  try {
    const buf = await fs.readFile(path)
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8')
  } catch {
    return null
  }
}

async function writeSecret(path: string, value: string | null) {
  if (!value) return fs.rm(path, { force: true })
  await fs.mkdir(dir(), { recursive: true })
  await atomicWrite(path, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(value) : Buffer.from(value))
}

async function readKey(): Promise<{ key: string | null; source: KeyStatus['source'] }> {
  if (process.env.ANTHROPIC_API_KEY) return { key: process.env.ANTHROPIC_API_KEY, source: 'env' }
  const key = await readSecret(keyFile())
  return { key, source: key ? 'stored' : null }
}

async function keyStatus(): Promise<KeyStatus> {
  const { key, source } = await readKey()
  return { hasKey: !!key, source }
}

async function setKey(key: string | null): Promise<KeyStatus> {
  await writeSecret(keyFile(), key?.trim() || null)
  return keyStatus()
}

async function readDbUrl(): Promise<{ url: string | null; source: DbStatus['source'] }> {
  if (process.env.INCREMENTAL_DATABASE_URL) return { url: process.env.INCREMENTAL_DATABASE_URL, source: 'env' }
  const url = await readSecret(dbFile())
  return { url, source: url ? 'stored' : null }
}

async function dbStatus(): Promise<DbStatus> {
  const { url, source } = await readDbUrl()
  return { configured: !!url, source, host: url ? db.describe(url) : null }
}

async function setDb(url: string | null): Promise<DbStatus> {
  const next = url?.trim() || null
  if (next) await db.verify(next)
  await writeSecret(dbFile(), next)
  await db.connect((await readDbUrl()).url)
  return dbStatus()
}

async function score(req: ScoreRequest): Promise<Score> {
  const { key } = await readKey()
  if (!key) return localScore(req)
  try {
    return await scoreWithClaude(key, req)
  } catch (err) {
    const fallback = localScore(req)
    const reason = err instanceof Error ? err.message : 'unknown error'
    return { ...fallback, rationale: `${fallback.rationale} (Claude unavailable: ${reason})` }
  }
}

const MIN_SIZE = { width: 980, height: 680 }
const FLOAT = { width: 340, minHeight: 96, margin: 20 }

/** The window's bounds from before it floated; null while it is a normal window. */
let unfloated: Rectangle | null = null
/** Where the widget was last left, so it comes back to the same spot. */
let floatedAt: { x: number; y: number } | null = null

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi))

function setFloating(win: BrowserWindow, height: number | null) {
  if (height === null) {
    if (!unfloated) return
    const { x, y } = win.getBounds()
    floatedAt = { x, y }
    win.setAlwaysOnTop(false)
    win.setVisibleOnAllWorkspaces(false, { skipTransformProcessType: true })
    win.setResizable(true)
    win.setBounds(unfloated, true)
    win.setMinimumSize(MIN_SIZE.width, MIN_SIZE.height)
    win.setWindowButtonVisibility(true)
    unfloated = null
    return
  }

  if (!unfloated && win.isFullScreen()) {
    win.once('leave-full-screen', () => setFloating(win, height))
    win.setFullScreen(false)
    return
  }

  const from = unfloated ? win.getBounds() : (floatedAt ?? win.getBounds())
  const area = screen.getDisplayMatching({ x: from.x, y: from.y, width: FLOAT.width, height: FLOAT.minHeight }).workArea
  const h = clamp(Math.round(height), FLOAT.minHeight, area.height - FLOAT.margin * 2)
  const at = unfloated || floatedAt ? from : { x: area.x + area.width, y: area.y }
  const bounds = {
    x: clamp(at.x, area.x + FLOAT.margin, area.x + area.width - FLOAT.width - FLOAT.margin),
    y: clamp(at.y, area.y + FLOAT.margin, area.y + area.height - h - FLOAT.margin),
    width: FLOAT.width,
    height: h
  }

  if (unfloated) {
    if (win.getBounds().height !== h) win.setBounds(bounds, true)
    return
  }
  unfloated = win.getNormalBounds()
  win.setMinimumSize(FLOAT.width, FLOAT.minHeight)
  win.setWindowButtonVisibility(false)
  win.setAlwaysOnTop(true, 'floating')
  win.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true })
  win.setBounds(bounds, true)
  win.setResizable(false)
}

function createWindow() {
  nativeTheme.themeSource = 'dark'
  unfloated = null
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    show: false,
    backgroundColor: '#000000',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 20, y: 20 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true
    }
  })
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(async () => {
  await db.connect((await readDbUrl()).url)

  ipcMain.handle('data:load', () => db.load())
  ipcMain.handle('data:save', (_e, data: Data) => db.save(data))
  ipcMain.handle('db:status', () => dbStatus())
  ipcMain.handle('db:set', (_e, url: string | null) => setDb(url))
  ipcMain.handle('key:status', () => keyStatus())
  ipcMain.handle('key:set', (_e, key: string | null) => setKey(key))
  ipcMain.handle('score:day', (_e, req: ScoreRequest) => score(req))
  ipcMain.handle('window:float', (e, height: unknown) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (win) setFloating(win, typeof height === 'number' && Number.isFinite(height) ? height : null)
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

let quitting = false
app.on('will-quit', (e) => {
  if (quitting) return
  quitting = true
  e.preventDefault()
  db.settle()
    .then(() => db.connect(null))
    .finally(() => app.quit())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
