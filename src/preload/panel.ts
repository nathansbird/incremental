import { contextBridge, ipcRenderer } from 'electron'
import type { FocusItem, PanelBridge } from '../shared/types'

const bridge: PanelBridge = {
  items: () => ipcRenderer.invoke('panel:items'),
  onItems: (fn) => {
    const on = (_e: unknown, items: FocusItem[]) => fn(items)
    ipcRenderer.on('panel:items', on)
    return () => void ipcRenderer.off('panel:items', on)
  },
  toggle: (id) => ipcRenderer.send('panel:toggle', id),
  exit: () => ipcRenderer.send('panel:exit'),
  resize: (height) => ipcRenderer.send('panel:height', height),
  close: () => ipcRenderer.send('panel:close')
}

contextBridge.exposeInMainWorld('incrementalPanel', bridge)
