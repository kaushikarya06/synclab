/**
 * Preload script: the only bridge between the sandboxed page and the main process.
 *
 * It runs in a special JavaScript world with access to a tiny part of Electron.
 * We deliberately expose a handful of named functions - never `ipcRenderer`
 * itself - so the page can only do what is listed here.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CHANNELS } from '@shared/channels'
import type { LogEntry, ServiceStatus, SyncLabApi } from '@shared/ipc-contract'
import type { SocketUpdate } from '@shared/network/schemas'

const api: SyncLabApi = {
  platform: process.platform,
  getAppInfo: () => ipcRenderer.invoke(CHANNELS.appGetInfo),
  getRecentLogs: (limit = 200) => ipcRenderer.invoke(CHANNELS.logGetRecent, { limit }),
  openExternal: async (url) => {
    const result = (await ipcRenderer.invoke(CHANNELS.appOpenExternal, { url })) as { opened: boolean }
    return result.opened
  },
  onLog: (listener) => {
    const handler = (_event: IpcRendererEvent, entry: LogEntry): void => listener(entry)
    ipcRenderer.on(CHANNELS.logEntry, handler)
    return () => {
      ipcRenderer.removeListener(CHANNELS.logEntry, handler)
    }
  },
  getSystemSnapshot: () => ipcRenderer.invoke(CHANNELS.systemGetSnapshot),
  listServices: () => ipcRenderer.invoke(CHANNELS.serviceList),
  serviceAction: (name, action) => ipcRenderer.invoke(CHANNELS.serviceAction, { name, action }),
  onServices: (listener) => {
    const handler = (_event: IpcRendererEvent, services: ServiceStatus[]): void => listener(services)
    ipcRenderer.on(CHANNELS.serviceStatus, handler)
    return () => {
      ipcRenderer.removeListener(CHANNELS.serviceStatus, handler)
    }
  },
  listNetworkInterfaces: () => ipcRenderer.invoke(CHANNELS.networkInterfaces),
  dnsLookup: (host) => ipcRenderer.invoke(CHANNELS.networkDnsLookup, { host }),
  checkPort: (port) => ipcRenderer.invoke(CHANNELS.networkPortCheck, { port }),
  getSocketState: () => ipcRenderer.invoke(CHANNELS.socketState),
  socketAction: (action) => ipcRenderer.invoke(CHANNELS.socketAction, action),
  onSocketUpdate: (listener) => {
    const handler = (_event: IpcRendererEvent, update: SocketUpdate): void => listener(update)
    ipcRenderer.on(CHANNELS.socketUpdate, handler)
    return () => {
      ipcRenderer.removeListener(CHANNELS.socketUpdate, handler)
    }
  }
}

contextBridge.exposeInMainWorld('synclab', api)
