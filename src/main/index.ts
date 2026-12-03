import { app, BrowserWindow, ipcMain, safeStorage, shell, nativeTheme } from 'electron'
import { join } from 'node:path'
import { promises as fs, existsSync } from 'node:fs'
import { DEFAULT_PREFS, type Data, type DbStatus, type KeyStatus, type Prefs, type Score, type ScoreRequest } from '../shared/types'
import { localScore } from '../shared/score'
import { scoreWithClaude } from './scorer'
import * as db from './db'
import * as menubar from './menubar'

const dir = () => app.getPath('userData')
const keyFile = () => join(dir(), 'anthropic.key')
const dbFile = () => join(dir(), 'database.key')
const prefsFile = () => join(dir(), 'prefs.json')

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

async function readPrefs(): Promise<Prefs> {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(await fs.readFile(prefsFile(), 'utf8')) }
  } catch {
    return DEFAULT_PREFS
  }
}

async function setPrefs(patch: Partial<Prefs>): Promise<Prefs> {
  const next = { ...(await readPrefs()), ...patch }
  await fs.mkdir(dir(), { recursive: true })
  await atomicWrite(prefsFile(), JSON.stringify(next))
  return next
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

const MIN_SIZE = { width: 800, height: 680 }

function createWindow() {
  nativeTheme.themeSource = 'dark'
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
  // A reloaded renderer has forgotten its focus tasks, so it must not stay hidden behind the menubar.
  win.webContents.on('did-finish-load', menubar.leave)
  win.on('closed', menubar.leave)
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
  ipcMain.handle('prefs:get', () => readPrefs())
  ipcMain.handle('prefs:set', (_e, patch: Partial<Prefs>) => setPrefs(patch))
  menubar.register()

  createWindow()
  app.on('activate', () => {
    if (menubar.active()) menubar.leave()
    else if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

let quitting = false
app.on('will-quit', (e) => {
  if (quitting) return
  quitting = true
  e.preventDefault()
  const cleanup = db.settle().then(() => db.connect(null))
  const deadline = new Promise((r) => setTimeout(r, 5000))
  Promise.race([cleanup, deadline]).finally(() => app.exit(0))
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
