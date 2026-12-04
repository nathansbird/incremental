import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge, ConnectRequest, Data, FocusItem, MenubarEvent, Prefs, ScoreRequest, ScrollTouch, SyncStatus } from '../shared/types'

const bridge: Bridge = {
  kind: 'electron',
  load: () => ipcRenderer.invoke('data:load'),
  save: (data: Data, rev: number) => ipcRenderer.invoke('data:save', data, rev),
  syncStatus: () => ipcRenderer.invoke('sync:status'),
  connect: (req: ConnectRequest) => ipcRenderer.invoke('sync:connect', req),
  syncNow: () => ipcRenderer.invoke('sync:now'),
  onSyncStatus: (fn: (s: SyncStatus) => void) => {
    const on = (_e: unknown, s: SyncStatus) => fn(s)
    ipcRenderer.on('sync:status', on)
    return () => void ipcRenderer.off('sync:status', on)
  },
  onRemoteChange: (fn: () => void) => {
    const on = () => fn()
    ipcRenderer.on('data:remote', on)
    return () => void ipcRenderer.off('data:remote', on)
  },
  keyStatus: () => ipcRenderer.invoke('key:status'),
  setKey: (key: string | null) => ipcRenderer.invoke('key:set', key),
  score: (req: ScoreRequest) => ipcRenderer.invoke('score:day', req),
  prefs: () => ipcRenderer.invoke('prefs:get'),
  setPrefs: (patch: Partial<Prefs>) => ipcRenderer.invoke('prefs:set', patch),
  menubar: (items: FocusItem[] | null) => ipcRenderer.invoke('menubar:set', items),
  onMenubar: (fn: (e: MenubarEvent) => void) => {
    const on = (_e: unknown, e: MenubarEvent) => fn(e)
    ipcRenderer.on('menubar:event', on)
    return () => void ipcRenderer.off('menubar:event', on)
  },
  dictate: () => ipcRenderer.invoke('dictation:start'),
  haptic: () => ipcRenderer.send('haptic'),
  onScrollTouch: (fn: (e: ScrollTouch) => void) => {
    const on = (_e: unknown, e: ScrollTouch) => fn(e)
    ipcRenderer.on('scroll:touch', on)
    return () => void ipcRenderer.off('scroll:touch', on)
  }
}

contextBridge.exposeInMainWorld('incremental', bridge)
