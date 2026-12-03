import { BrowserWindow, ipcMain, screen, Tray, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import type { FocusItem, MenubarEvent } from '../shared/types'

const PANEL = { width: 320, height: 160, gap: 6, margin: 8 }

/** The window whose focus mode moved to the menubar. It stays loaded, hidden, and keeps owning the data. */
let owner: BrowserWindow | null = null
let tray: Tray | null = null
let panel: BrowserWindow | null = null
let items: FocusItem[] = []
let height = PANEL.height
let wasFullScreen = false
let blurredAt = 0

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi))

function place() {
  if (!tray || !panel) return
  const at = tray.getBounds()
  const area = screen.getDisplayMatching(at).workArea
  const y = Math.max(at.y + at.height, area.y) + PANEL.gap
  panel.setBounds({
    x: clamp(Math.round(at.x + at.width / 2 - PANEL.width / 2), area.x + PANEL.margin, area.x + area.width - PANEL.width - PANEL.margin),
    y,
    width: PANEL.width,
    height: clamp(height, 1, area.y + area.height - PANEL.margin - y)
  })
}

function togglePanel() {
  if (!panel) return
  if (panel.isVisible()) return panel.hide()
  // Clicking the menubar item while the panel is open blurs it first: don't reopen what that click just closed.
  if (Date.now() - blurredAt < 300) return
  place()
  panel.show()
}

function createPanel(): BrowserWindow {
  const win = new BrowserWindow({
    width: PANEL.width,
    height,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    type: 'panel',
    vibrancy: 'popover',
    visualEffectState: 'active',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: join(__dirname, '../preload/panel.js'),
      sandbox: true,
      contextIsolation: true
    }
  })
  win.setAlwaysOnTop(true, 'pop-up-menu')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  win.on('blur', () => {
    blurredAt = Date.now()
    win.hide()
  })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/panel.html`)
  else win.loadFile(join(__dirname, '../renderer/panel.html'))
  return win
}

function enter(win: BrowserWindow, next: FocusItem[]) {
  items = next
  if (!tray) {
    owner = win
    tray = new Tray(join(__dirname, '../../resources/trayTemplate.png'))
    tray.setToolTip('Incremental focus')
    tray.on('click', togglePanel)
    panel = createPanel()
    wasFullScreen = win.isFullScreen()
    if (wasFullScreen) {
      win.once('leave-full-screen', () => owner === win && win.hide())
      win.setFullScreen(false)
    } else win.hide()
  }
  const left = items.filter((i) => !i.done).length
  tray.setTitle(left ? `${left} left` : 'Done', { fontType: 'monospacedDigit' })
  panel?.webContents.send('panel:items', items)
}

export const active = () => !!tray

/** Back to the window. Safe to call when focus mode isn't in the menubar. */
export function leave() {
  if (!tray) return
  const win = owner
  owner = null
  tray.destroy()
  tray = null
  if (panel && !panel.isDestroyed()) panel.destroy()
  panel = null
  items = []
  if (!win || win.isDestroyed()) return
  win.show()
  if (wasFullScreen) win.setFullScreen(true)
  win.webContents.send('menubar:event', { type: 'exit' } satisfies MenubarEvent)
}

export function register() {
  const fromPanel = (e: IpcMainEvent | IpcMainInvokeEvent) => !!panel && e.sender === panel.webContents

  ipcMain.handle('menubar:set', (e, next: FocusItem[] | null) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win || win === panel) return
    if (next?.length) enter(win, next)
    else if (win === owner) leave()
  })
  ipcMain.handle('panel:items', (e) => (fromPanel(e) ? items : []))
  ipcMain.on('panel:toggle', (e, id: string) => {
    if (fromPanel(e)) owner?.webContents.send('menubar:event', { type: 'toggle', id } satisfies MenubarEvent)
  })
  ipcMain.on('panel:exit', (e) => {
    if (fromPanel(e)) leave()
  })
  ipcMain.on('panel:close', (e) => {
    if (fromPanel(e)) panel?.hide()
  })
  ipcMain.on('panel:height', (e, h: unknown) => {
    if (!fromPanel(e) || typeof h !== 'number' || !Number.isFinite(h)) return
    height = Math.ceil(h)
    if (panel?.isVisible()) place()
  })
}
