import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge, Data, FocusItem, MenubarEvent, Prefs, ScoreRequest } from '../shared/types'

const bridge: Bridge = {
  kind: 'electron',
  load: () => ipcRenderer.invoke('data:load'),
  save: (data: Data) => ipcRenderer.invoke('data:save', data),
  dbStatus: () => ipcRenderer.invoke('db:status'),
  setDb: (url: string | null) => ipcRenderer.invoke('db:set', url),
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
  }
}

contextBridge.exposeInMainWorld('incremental', bridge)
