import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge, Data, ScoreRequest } from '../shared/types'

const bridge: Bridge = {
  kind: 'electron',
  load: () => ipcRenderer.invoke('data:load'),
  save: (data: Data) => ipcRenderer.invoke('data:save', data),
  dbStatus: () => ipcRenderer.invoke('db:status'),
  setDb: (url: string | null) => ipcRenderer.invoke('db:set', url),
  keyStatus: () => ipcRenderer.invoke('key:status'),
  setKey: (key: string | null) => ipcRenderer.invoke('key:set', key),
  score: (req: ScoreRequest) => ipcRenderer.invoke('score:day', req),
  float: (height: number | null) => ipcRenderer.invoke('window:float', height)
}

contextBridge.exposeInMainWorld('incremental', bridge)
