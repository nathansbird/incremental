import { app, BrowserWindow, ipcMain, safeStorage, shell, nativeTheme } from 'electron'
import { join } from 'node:path'
import { promises as fs, existsSync } from 'node:fs'
import type { Data, KeyStatus, Score, ScoreRequest } from '../shared/types'
import { localScore } from '../shared/score'
import { scoreWithClaude } from './scorer'

const dir = () => app.getPath('userData')
const dataFile = () => join(dir(), 'collide-os.json')
const keyFile = () => join(dir(), 'anthropic.key')
const backupDir = () => join(dir(), 'backups')

async function atomicWrite(path: string, contents: string | Buffer) {
  const tmp = `${path}.tmp`
  await fs.writeFile(tmp, contents)
  await fs.rename(tmp, path)
}

async function load(): Promise<Data | null> {
  try {
    return JSON.parse(await fs.readFile(dataFile(), 'utf8')) as Data
  } catch {
    return null
  }
}

let lastBackup = ''
async function save(data: Data) {
  await fs.mkdir(dir(), { recursive: true })
  const json = JSON.stringify(data, null, 2)
  await atomicWrite(dataFile(), json)
  // One snapshot per calendar day. Journals are irreplaceable.
  const today = new Date().toLocaleDateString('en-CA')
  if (lastBackup !== today) {
    await fs.mkdir(backupDir(), { recursive: true })
    await fs.writeFile(join(backupDir(), `${today}.json`), json)
    lastBackup = today
  }
}

async function readKey(): Promise<{ key: string | null; source: KeyStatus['source'] }> {
  if (process.env.ANTHROPIC_API_KEY) return { key: process.env.ANTHROPIC_API_KEY, source: 'env' }
  if (!existsSync(keyFile())) return { key: null, source: null }
  try {
    const buf = await fs.readFile(keyFile())
    const key = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8')
    return { key, source: 'stored' }
  } catch {
    return { key: null, source: null }
  }
}

async function keyStatus(): Promise<KeyStatus> {
  const { key, source } = await readKey()
  return { hasKey: !!key, source }
}

async function setKey(key: string | null): Promise<KeyStatus> {
  if (!key) {
    await fs.rm(keyFile(), { force: true })
  } else {
    await fs.mkdir(dir(), { recursive: true })
    const buf = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key.trim()) : Buffer.from(key.trim())
    await atomicWrite(keyFile(), buf)
  }
  return keyStatus()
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

function createWindow() {
  nativeTheme.themeSource = 'dark'
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 680,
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

app.whenReady().then(() => {
  ipcMain.handle('data:load', () => load())
  ipcMain.handle('data:save', (_e, data: Data) => save(data))
  ipcMain.handle('data:location', () => dataFile())
  ipcMain.handle('data:reveal', () => shell.showItemInFolder(dataFile()))
  ipcMain.handle('key:status', () => keyStatus())
  ipcMain.handle('key:set', (_e, key: string | null) => setKey(key))
  ipcMain.handle('score:day', (_e, req: ScoreRequest) => score(req))

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
