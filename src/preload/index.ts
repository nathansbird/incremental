import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge, Data, ScoreRequest } from '../shared/types'

const bridge: Bridge = {
  kind: 'electron',
  load: () => ipcRenderer.invoke('data:load'),
  save: (data: Data) => ipcRenderer.invoke('data:save', data),
  keyStatus: () => ipcRenderer.invoke('key:status'),
  setKey: (key: string | null) => ipcRenderer.invoke('key:set', key),
  score: (req: ScoreRequest) => ipcRenderer.invoke('score:day', req),
  dataLocation: () => ipcRenderer.invoke('data:location'),
  revealData: () => ipcRenderer.invoke('data:reveal')
}

contextBridge.exposeInMainWorld('collide', bridge)
