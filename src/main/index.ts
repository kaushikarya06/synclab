/**
 * SyncLab - main process entry point.
 *
 * The main process is the only part of the app with full operating-system
 * access, so it stays small and careful: it creates windows, answers validated
 * IPC requests, and shuts everything down cleanly.
 */
import { app, BrowserWindow, ipcMain, session, shell } from 'electron'
import dns from 'node:dns'
import net from 'node:net'
import os from 'node:os'
import { join } from 'node:path'
import { CHANNELS } from '@shared/channels'
import type { AppInfo, ServiceStatus } from '@shared/ipc-contract'
import { installAppProtocol, installDevCsp, installNetworkGuard, registerAppScheme } from './appProtocol'
import { createIpcRegistry, type IpcMainLike } from './ipc-core'
import { createLifecycle } from './lifecycle'
import { createLogHub, errorFields } from './logger'
import { checkPort, listInterfaces, lookupHost } from './net-info'
import { createSocketLab } from './socket-lab'
import { APP_URL, isAllowedOrigin, isSafeExternalUrl } from './security'
import { createElectronSpawner, SERVICE_DEFS } from './spawner'
import { createSupervisor, type ActionResult } from './supervisor'
import { buildSystemSnapshot, createLoopMonitor } from './system'
import { createMainWindow, denyAllPermissions, SECURITY_PREFS } from './windows'

// Must happen before the app is ready.
registerAppScheme()
app.setName('SyncLab')
if (process.env['SYNCLAB_USER_DATA']) {
  // Lets tests (and curious people) run with a throw-away profile.
  app.setPath('userData', process.env['SYNCLAB_USER_DATA'])
  app.setPath('logs', join(process.env['SYNCLAB_USER_DATA'], 'logs'))
}

const devUrl = process.env['ELECTRON_RENDERER_URL']
const isDev = Boolean(devUrl)
const devOrigin = devUrl ? new URL(devUrl).origin : undefined
const startedAt = Date.now()

const hub = createLogHub({ dir: app.getPath('logs'), minLevel: isDev ? 'debug' : 'info' })
const log = hub.logger('main')
const lifecycle = createLifecycle(hub.logger('lifecycle'))

let mainWindow: BrowserWindow | null = null
let shutdownDone = false

/** Send one message to every open window. A page that is reloading or closing is skipped. */
function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue
    try {
      win.webContents.send(channel, payload)
    } catch {
      // The page is reloading or closing (its frame is gone). Dropping one push is harmless:
      // logs are also in the file and memory buffer, and the UI re-reads service status on load.
      // Never log here: logging would re-enter this function and loop.
    }
  }
}

// ---- Error reporting: nothing fails silently -------------------------------
process.on('uncaughtException', (err) => log.error('uncaughtException', errorFields(err)))
process.on('unhandledRejection', (reason) => log.error('unhandledRejection', errorFields(reason)))
app.on('render-process-gone', (_e, _wc, details) => log.error('renderer process gone', { ...details }))
app.on('child-process-gone', (_e, details) => log.error('child process gone', { ...details }))

// ---- Single instance -------------------------------------------------------
if (!app.requestSingleInstanceLock()) {
  log.warn('another SyncLab is already running; quitting this one')
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
  void start()
}

function buildAppInfo(): AppInfo {
  return {
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8,
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    pid: process.pid,
    startedAt,
    isPackaged: app.isPackaged,
    isDev,
    logFile: hub.filePath,
    webPreferences: { ...SECURITY_PREFS }
  }
}

async function start(): Promise<void> {
  await app.whenReady()
  log.info('app ready', { version: app.getVersion(), electron: process.versions.electron, isDev })

  const ses = session.defaultSession
  denyAllPermissions()
  installNetworkGuard(ses, hub.logger('network-guard'))
  if (devOrigin) installDevCsp(ses, devOrigin)
  else installAppProtocol(join(__dirname, '../renderer'), hub.logger('protocol'))

  // ---- IPC: the only doors between the UI and the main process -------------
  const ipc = createIpcRegistry({
    ipcMain: ipcMain as unknown as IpcMainLike,
    isTrustedUrl: (url) => isAllowedOrigin(url, devOrigin),
    log: hub.logger('ipc')
  })
  ipc.handle(CHANNELS.appGetInfo, () => buildAppInfo())
  ipc.handle(CHANNELS.logGetRecent, ({ limit }) => hub.recent(limit))
  ipc.handle(CHANNELS.appOpenExternal, async ({ url }) => {
    if (!isSafeExternalUrl(url)) {
      log.warn('refused to open external URL', { url })
      return { opened: false }
    }
    await shell.openExternal(url)
    return { opened: true }
  })

  // ---- Supervised child processes (milestone 1) -----------------------------
  const sup = createSupervisor({
    services: SERVICE_DEFS,
    spawn: createElectronSpawner(__dirname, hub.logger('child')),
    log: hub.logger('supervisor')
  })
  const loopMonitor = createLoopMonitor()
  lifecycle.register('loop-monitor', () => loopMonitor.stop())

  ipc.handle(CHANNELS.systemGetSnapshot, () =>
    buildSystemSnapshot({
      os,
      appMetrics: () => app.getAppMetrics(),
      memoryUsage: () => process.memoryUsage(),
      processUptimeSec: () => process.uptime(),
      pid: process.pid,
      loop: () => loopMonitor.stats(),
      now: Date.now,
      supervisedPids: () => {
        const map = new Map<number, string>()
        for (const s of sup.status()) if (s.pid !== null) map.set(s.pid, s.name)
        return map
      }
    })
  )
  ipc.handle(CHANNELS.serviceList, () => sup.status())
  ipc.handle(CHANNELS.serviceAction, async ({ name, action }): Promise<ActionResult> => {
    if (!sup.has(name)) {
      log.warn('service action refused: unknown service', { name, action })
      return { ok: false, message: `unknown service "${name}"` }
    }
    switch (action) {
      case 'start':
        return sup.start(name)
      case 'stop':
        return sup.stop(name)
      case 'restart':
        return sup.restart(name)
      case 'ping':
        return sup.ping(name)
      case 'crash':
        return sup.crash(name)
      case 'hang':
        return sup.hang(name)
    }
  })
  const offStatus = sup.subscribe((services: ServiceStatus[]) => broadcast(CHANNELS.serviceStatus, services))

  // Push every log line to the UI's live event feed.
  const unsubscribe = hub.subscribe((entry) => broadcast(CHANNELS.logEntry, entry))
  lifecycle.register('log-feed', unsubscribe)
  // Registered after the log feed, so it is stopped BEFORE it (last started, first stopped):
  // the children's goodbye messages still reach the log.
  lifecycle.register(
    'supervisor',
    async () => {
      offStatus()
      await sup.shutdownAll()
    },
    { timeoutMs: 10_000 }
  )
  // ---- Networking Playground and Socket Lab (milestone 3) ----------------------------------
  ipc.handle(CHANNELS.networkInterfaces, () => listInterfaces(os))
  ipc.handle(CHANNELS.networkDnsLookup, ({ host }) => lookupHost(host, { dns, now: Date.now }))
  ipc.handle(CHANNELS.networkPortCheck, ({ port }) => checkPort(port, net))

  const socketLab = createSocketLab({ net, log: hub.logger('socket-lab'), now: Date.now })
  ipc.handle(CHANNELS.socketState, () => ({ state: socketLab.state(), events: socketLab.recentEvents() }))
  ipc.handle(CHANNELS.socketAction, (action) => socketLab.act(action))
  const offSockets = socketLab.subscribe((update) => broadcast(CHANNELS.socketUpdate, update))
  // Registered after the supervisor and before the log feed is stopped: sockets close first, and their goodbye lines are still logged.
  lifecycle.register(
    'socket-lab',
    async () => {
      offSockets()
      await socketLab.shutdown()
    },
    { timeoutMs: 5000 }
  )

  sup.start('lab-server')

  openWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openWindow()
  })
}

function openWindow(): void {
  mainWindow = createMainWindow({
    preloadPath: join(__dirname, '../preload/index.js'),
    url: devUrl ?? APP_URL,
    ...(devOrigin ? { devOrigin } : {}),
    allowDevTools: isDev || process.env['SYNCLAB_DEVTOOLS'] === '1',
    log: hub.logger('window')
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  log.info('main window created')
}

// ---- Reliable shutdown ------------------------------------------------------
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', (event) => {
  if (shutdownDone) return // second pass: let Electron quit
  event.preventDefault()
  if (lifecycle.isShuttingDown()) return
  void lifecycle.shutdown('before-quit').finally(() => {
    shutdownDone = true
    app.quit()
  })
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    log.info('signal received', { signal })
    app.quit()
  })
}
