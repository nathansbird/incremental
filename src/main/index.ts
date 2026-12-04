import { app, BrowserWindow, ipcMain, Menu, powerMonitor, shell, nativeTheme, systemPreferences } from 'electron'
import { join } from 'node:path'
import { DEFAULT_PREFS, type ConnectRequest, type Data, type KeyStatus, type Prefs, type Score, type ScoreRequest, type ScrollTouch } from '../shared/types'
import { localScore } from '../shared/score'
import { scoreWithClaude } from './scorer'
import * as db from './db'
import * as sync from './sync'
import { atomicWrite, file, readJson, readSecret, writeSecret } from './files'
import * as haptic from './haptic'
import * as menubar from './menubar'

const keyFile = () => file('anthropic.key')
const prefsFile = () => file('prefs.json')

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

async function readPrefs(): Promise<Prefs> {
  return { ...DEFAULT_PREFS, ...(await readJson<Partial<Prefs>>(prefsFile())) }
}

async function setPrefs(patch: Partial<Prefs>): Promise<Prefs> {
  const next = { ...(await readPrefs()), ...patch }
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

/** Unset means the macOS default, which is natural scrolling. */
const naturalScroll = () => process.platform !== 'darwin' || systemPreferences.getUserDefault('com.apple.swipescrolldirection', 'string') !== '0'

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
  // Wheel events alone can't tell when the fingers leave the trackpad.
  win.webContents.on('input-event', (_e, input) => {
    if (input.type !== 'gestureScrollBegin' && input.type !== 'gestureScrollEnd') return
    win.webContents.send('scroll:touch', { down: input.type === 'gestureScrollBegin', natural: naturalScroll() } satisfies ScrollTouch)
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(async () => {
  db.open(file('incremental.db'))
  await sync.init()

  ipcMain.handle('data:load', () => db.load())
  ipcMain.handle('data:save', (_e, data: Data, rev: number) => {
    if (db.save(data, rev)) sync.afterSave()
  })
  ipcMain.handle('sync:status', () => sync.current())
  ipcMain.handle('sync:connect', (_e, req: ConnectRequest) => sync.connect(req))
  ipcMain.handle('sync:now', () => sync.sync().then(sync.current))
  ipcMain.handle('key:status', () => keyStatus())
  ipcMain.handle('key:set', (_e, key: string | null) => setKey(key))
  ipcMain.handle('score:day', (_e, req: ScoreRequest) => score(req))
  ipcMain.handle('prefs:get', () => readPrefs())
  ipcMain.handle('prefs:set', (_e, patch: Partial<Prefs>) => setPrefs(patch))
  ipcMain.handle('dictation:start', () => {
    if (process.platform === 'darwin') Menu.sendActionToFirstResponder('startDictation:')
  })
  ipcMain.on('haptic', haptic.tap)
  haptic.prepare()
  menubar.register()

  powerMonitor.on('resume', sync.nudge)
  app.on('browser-window-focus', sync.nudge)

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
  const cleanup = sync.flush().finally(db.close)
  const deadline = new Promise((r) => setTimeout(r, 5000))
  Promise.race([cleanup, deadline]).finally(() => app.exit(0))
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
