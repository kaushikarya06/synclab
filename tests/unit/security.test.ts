import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildCsp, isAllowedOrigin, isSafeExternalUrl, resolveAppFile } from '../../src/main/security'

describe('buildCsp', () => {
  it('production policy forbids inline scripts, eval and outside connections', () => {
    const csp = buildCsp({ dev: false })
    const script = csp.split('; ').find((d) => d.startsWith('script-src'))
    expect(script).toBe("script-src 'self'")
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain("connect-src 'self' ws://127.0.0.1:*")
    expect(csp).not.toMatch(/https?:\/\//)
  })

  it('development policy allows inline scripts for hot reload but still no eval', () => {
    const csp = buildCsp({ dev: true })
    expect(csp).toContain("script-src 'self' 'unsafe-inline'")
    expect(csp).not.toContain('unsafe-eval')
  })
})

describe('isAllowedOrigin', () => {
  it('accepts only the app origin and the configured dev origin', () => {
    expect(isAllowedOrigin('app://synclab/index.html')).toBe(true)
    expect(isAllowedOrigin('http://localhost:5173/', 'http://localhost:5173')).toBe(true)
    expect(isAllowedOrigin('http://localhost:5173/', undefined)).toBe(false)
    expect(isAllowedOrigin('https://evil.example/')).toBe(false)
    expect(isAllowedOrigin('app://other-host/index.html')).toBe(false)
    expect(isAllowedOrigin('file:///etc/passwd')).toBe(false)
    expect(isAllowedOrigin('not a url')).toBe(false)
    expect(isAllowedOrigin(undefined)).toBe(false)
    expect(isAllowedOrigin(null)).toBe(false)
  })
})

describe('isSafeExternalUrl', () => {
  it('allows plain https only', () => {
    expect(isSafeExternalUrl('https://www.electronjs.org/docs')).toBe(true)
    expect(isSafeExternalUrl('http://example.com')).toBe(false)
    expect(isSafeExternalUrl('file:///etc/passwd')).toBe(false)
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeExternalUrl('https://user:pass@example.com')).toBe(false)
    expect(isSafeExternalUrl('nonsense')).toBe(false)
  })
})

describe('resolveAppFile (path traversal defence)', () => {
  const root = resolve('/srv/synclab/renderer')

  it('maps normal requests inside the root', () => {
    expect(resolveAppFile(root, 'app://synclab/')).toBe(resolve(root, 'index.html'))
    expect(resolveAppFile(root, 'app://synclab/assets/app.js?x=1')).toBe(resolve(root, 'assets/app.js'))
  })

  it('refuses every way of escaping the root', () => {
    const attacks = [
      'app://synclab/../secret.txt',
      'app://synclab/%2e%2e/secret.txt',
      'app://synclab/..%2f..%2fsecret.txt',
      'app://synclab/assets/%2e%2e/%2e%2e/secret.txt',
      'app://synclab/%00index.html'
    ]
    for (const url of attacks) {
      const result = resolveAppFile(root, url)
      // Either refused outright, or resolved safely inside the root. Never outside.
      if (result !== null) expect(result.startsWith(root)).toBe(true)
    }
    expect(resolveAppFile(root, 'app://synclab/%00index.html')).toBeNull()
  })

  it('refuses other hosts, schemes and malformed input', () => {
    expect(resolveAppFile(root, 'app://evil/index.html')).toBeNull()
    expect(resolveAppFile(root, 'https://synclab/index.html')).toBeNull()
    expect(resolveAppFile(root, 'app://synclab/%E0%A4%A')).toBeNull()
    expect(resolveAppFile(root, 'garbage')).toBeNull()
  })
})
