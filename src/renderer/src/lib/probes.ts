/**
 * Security probes: real experiments the page runs on ITSELF to prove the
 * sandbox is doing its job. Nothing here is hard-coded to "pass": each probe
 * actually attempts the forbidden thing and reports what happened.
 */
export interface ProbeResult {
  actual: string
  pass: boolean
}

export interface Probe {
  id: string
  label: string
  expected: string
  explain: string
  run: () => Promise<ProbeResult>
}

/**
 * The complete list of functions the preload script is allowed to expose.
 * Adding a function to the bridge makes the probe below fail until this list is
 * changed too, so the bridge can never grow by accident.
 */
export const EXPECTED_BRIDGE_KEYS = [
  'checkPort',
  'dnsLookup',
  'getAppInfo',
  'getRecentLogs',
  'getSocketState',
  'getSystemSnapshot',
  'listNetworkInterfaces',
  'listServices',
  'onLog',
  'onServices',
  'onSocketUpdate',
  'openExternal',
  'platform',
  'serviceAction',
  'socketAction'
]

export const PROBES: Probe[] = [
  {
    id: 'no-require',
    label: 'typeof require',
    expected: 'undefined',
    explain: 'The page has no Node.js module loader, so it cannot import fs or child_process.',
    run: async () => {
      const actual = typeof (globalThis as Record<string, unknown>)['require']
      return { actual, pass: actual === 'undefined' }
    }
  },
  {
    id: 'no-process',
    label: 'typeof process',
    expected: 'undefined',
    explain: 'The Node.js "process" object (environment variables, exit, binding) is not visible to the page.',
    run: async () => {
      const actual = typeof (globalThis as Record<string, unknown>)['process']
      return { actual, pass: actual === 'undefined' }
    }
  },
  {
    id: 'no-buffer',
    label: 'typeof Buffer',
    expected: 'undefined',
    explain: 'Buffer is a Node.js-only type. Its absence confirms the page is a plain browser environment.',
    run: async () => {
      const actual = typeof (globalThis as Record<string, unknown>)['Buffer']
      return { actual, pass: actual === 'undefined' }
    }
  },
  {
    id: 'bridge-surface',
    label: 'Object.keys(window.synclab)',
    expected: EXPECTED_BRIDGE_KEYS.join(', '),
    explain: 'This is the complete list of abilities the page has. Anything not listed here is impossible for it.',
    run: async () => {
      const keys = Object.keys(window.synclab).sort()
      const pass = keys.join() === [...EXPECTED_BRIDGE_KEYS].sort().join()
      return { actual: keys.join(', '), pass }
    }
  },
  {
    id: 'no-eval',
    label: 'new Function("return 1")',
    expected: 'blocked',
    explain: 'The Content Security Policy has no unsafe-eval, so the page cannot turn strings into code.',
    run: async () => {
      try {
        new Function('return 1')()
        return { actual: 'allowed', pass: false }
      } catch {
        return { actual: 'blocked', pass: true }
      }
    }
  },
  {
    id: 'no-outside-network',
    label: 'fetch("https://example.com")',
    expected: 'blocked',
    explain: 'connect-src only allows this app and WebSockets to 127.0.0.1. The main process also cancels outbound requests.',
    run: async () => {
      try {
        await fetch('https://example.com/', { mode: 'no-cors' })
        return { actual: 'request sent', pass: false }
      } catch {
        return { actual: 'blocked', pass: true }
      }
    }
  },
  {
    id: 'no-file-read',
    label: 'fetch("file:///")',
    expected: 'blocked',
    explain: 'The page cannot read your disk. Only the main process can, and it only does so for requests we wrote.',
    run: async () => {
      try {
        await fetch('file:///')
        return { actual: 'allowed', pass: false }
      } catch {
        return { actual: 'blocked', pass: true }
      }
    }
  }
]
