import { BrowserWindow, session } from 'electron'
import { isAllowedOrigin } from './security'
import type { Logger } from './logger'

/**
 * The security-critical window settings, in one place. The same object creates
 * the window AND is reported on the Dashboard, so the two can never disagree.
 * (The Dashboard's "Security check" then tests the real behaviour from inside the page.)
 */
export const SECURITY_PREFS = {
  contextIsolation: true, // preload and page run in separate JavaScript worlds
  sandbox: true, // renderer runs in the OS-level Chromium sandbox
  nodeIntegration: false, // the page has no require(), no process, no fs
  webSecurity: true // same-origin policy stays on
} as const

export interface WindowOptions {
  preloadPath: string
  /** Either an app:// URL (production) or the Vite dev-server URL (development). */
  url: string
  devOrigin?: string
  allowDevTools: boolean
  log: Logger
}

/**
 * Create the main window with the strictest settings that still let the app work.
 * Read each webPreferences line: every one is a security decision.
 */
export function createMainWindow(options: WindowOptions): BrowserWindow {
  const { preloadPath, url, devOrigin, allowDevTools, log } = options
  const isMac = process.platform === 'darwin'

  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1000,
    minHeight: 680,
    show: false, // show only when the first paint is ready, to avoid a white flash
    backgroundColor: '#0a0c0f',
    title: 'SyncLab',
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 14, y: 12 } }
      : { titleBarOverlay: { color: '#0f1217', symbolColor: '#8b96a5', height: 40 } }),
    webPreferences: {
      preload: preloadPath,
      ...SECURITY_PREFS,
      allowRunningInsecureContent: false,
      spellcheck: false,
      devTools: allowDevTools
    }
  })

  win.once('ready-to-show', () => win.show())

  // Never open new windows from the page; never navigate away from our own origin.
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    log.warn('blocked window.open', { target })
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, target) => {
    if (!isAllowedOrigin(target, devOrigin)) {
      event.preventDefault()
      log.warn('blocked navigation', { target })
    }
  })
  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
    log.warn('blocked <webview> attach')
  })
  win.webContents.on('did-fail-load', (_e, code, description, failedUrl) => {
    log.error('page failed to load', { code, description, failedUrl })
  })

  void win.loadURL(url)
  return win
}

/**
 * Deny every permission request (camera, microphone, geolocation, notifications...)
 * except one harmless one: letting the UI's "copy" buttons write to the clipboard.
 */
export function denyAllPermissions(): void {
  const ses = session.defaultSession
  const allowed = (permission: string): boolean => permission === 'clipboard-sanitized-write'
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed(permission)))
  ses.setPermissionCheckHandler((_wc, permission) => allowed(permission))
  ses.setDevicePermissionHandler(() => false)
}
