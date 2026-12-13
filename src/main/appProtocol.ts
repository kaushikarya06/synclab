/**
 * How the UI files reach the window.
 *
 * Instead of opening the HTML with file://, we register our own address scheme,
 * app://synclab/. A custom scheme lets us (a) attach a Content Security Policy
 * to every response, (b) refuse any path outside the UI folder, and (c) give the
 * page a proper "origin" that IPC can check.
 */
import { net, protocol, type Session } from 'electron'
import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { APP_SCHEME, buildCsp, resolveAppFile } from './security'
import type { Logger } from './logger'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff'
}

/** Must run BEFORE the app is "ready". */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }
  ])
}

export function installAppProtocol(rendererDir: string, log: Logger): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const file = resolveAppFile(rendererDir, request.url)
    if (!file) {
      log.warn('app:// request refused', { url: request.url })
      return new Response('Forbidden', { status: 403 })
    }
    try {
      const upstream = await net.fetch(pathToFileURL(file).toString())
      if (!upstream.ok) return new Response('Not found', { status: 404 })
      const headers = new Headers()
      headers.set('Content-Type', MIME[extname(file).toLowerCase()] ?? 'application/octet-stream')
      headers.set('Content-Security-Policy', buildCsp({ dev: false }))
      headers.set('X-Content-Type-Options', 'nosniff')
      return new Response(upstream.body, { status: 200, headers })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

/** In development the UI comes from Vite's dev server, so we attach the CSP there instead. */
export function installDevCsp(ses: Session, devOrigin: string): void {
  ses.webRequest.onHeadersReceived((details, callback) => {
    if (details.url.startsWith(devOrigin)) {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [buildCsp({ dev: true })]
        }
      })
    } else {
      callback({ responseHeaders: details.responseHeaders })
    }
  })
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

/**
 * Defense in depth: the CSP already limits the page, but this guard also cancels
 * any web request that leaves this computer. SyncLab works fully offline, so it
 * should never need to.
 */
export function installNetworkGuard(ses: Session, log: Logger): void {
  ses.webRequest.onBeforeRequest((details, callback) => {
    try {
      const url = new URL(details.url)
      const isWeb = ['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)
      if (isWeb && !LOCAL_HOSTS.has(url.hostname)) {
        log.warn('blocked outbound request', { url: details.url })
        callback({ cancel: true })
        return
      }
    } catch {
      // Unparseable URL: let the engine reject it.
    }
    callback({})
  })
}
