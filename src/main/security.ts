/**
 * Security rules, written as small pure functions so they can be unit-tested
 * without starting Electron.
 *
 * The big idea: the app's UI is a web page, and web pages must be treated as
 * untrusted. We shrink what that page can do (Content Security Policy), where it
 * can navigate (origin checks) and which files it can read (path checks).
 */
import { resolve, sep } from 'node:path'

/** The app's own origin. The UI is served from app://synclab/..., not file://. */
export const APP_SCHEME = 'app'
export const APP_HOST = 'synclab'
export const APP_URL = `${APP_SCHEME}://${APP_HOST}/index.html`

/**
 * Content Security Policy: a list of rules the browser engine enforces about
 * what the page may load or run. Each directive below is a deliberate choice.
 */
export function buildCsp(opts: { dev: boolean }): string {
  const { dev } = opts
  const directives: Record<string, string[]> = {
    // Anything not listed below is blocked.
    'default-src': ["'none'"],
    // Only our own bundled scripts. No inline scripts, and no eval() in production.
    // (Dev mode needs inline scripts for hot-reload.)
    'script-src': dev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    // React sets inline style="" attributes, so inline styles stay allowed.
    // Inline *scripts* are the dangerous ones, and those are blocked above.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:'],
    'font-src': ["'self'"],
    // The ONLY outside connections the UI may make: back to itself, and
    // WebSockets to a server on this very computer (used from milestone 6 on).
    'connect-src': dev
      ? ["'self'", 'ws://127.0.0.1:*', 'ws://localhost:*', 'http://localhost:*']
      : ["'self'", 'ws://127.0.0.1:*'],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
    'frame-ancestors': ["'none'"],
    'object-src': ["'none'"]
  }
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ')
}

/** Is this URL one of the two origins our UI is allowed to run from? */
export function isAllowedOrigin(url: string | null | undefined, devOrigin?: string): boolean {
  if (!url) return false
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol === `${APP_SCHEME}:` && parsed.host === APP_HOST) return true
  if (devOrigin && parsed.origin === devOrigin) return true
  return false
}

/** Only https links may be handed to the operating system's browser. */
export function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.username === '' && parsed.password === ''
  } catch {
    return false
  }
}

/**
 * Map a request like app://synclab/assets/index.js to a real file under
 * `rootDir`, refusing anything that would escape that folder (a "path
 * traversal" attack such as app://synclab/..%2f..%2fsecret.txt).
 * Returns null when the request is not allowed.
 */
export function resolveAppFile(rootDir: string, requestUrl: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(requestUrl)
  } catch {
    return null
  }
  if (parsed.protocol !== `${APP_SCHEME}:` || parsed.host !== APP_HOST) return null

  let pathname: string
  try {
    pathname = decodeURIComponent(parsed.pathname)
  } catch {
    return null
  }
  if (pathname.includes('\0')) return null
  if (pathname === '/' || pathname === '') pathname = '/index.html'

  const root = resolve(rootDir)
  const target = resolve(root, `.${pathname}`)
  if (target !== root && !target.startsWith(root + sep)) return null
  return target
}
