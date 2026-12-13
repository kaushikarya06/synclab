/**
 * End-to-end smoke test: launches the REAL built app and checks its security
 * properties and core screens from the outside. Run with: npm run test:e2e
 */
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

let app: ElectronApplication
let page: Page
let userData: string
let logFile = ''

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'synclab-e2e-'))
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v
  env['SYNCLAB_USER_DATA'] = userData
  env['NODE_OPTIONS'] = ''
  delete env['ELECTRON_RENDERER_URL']
  delete env['ELECTRON_RUN_AS_NODE']
  // Containers and CI often run as root, where Chromium's OS sandbox cannot start.
  const args = [resolve(__dirname, '../..')]
  if (process.env['SYNCLAB_E2E_NO_SANDBOX']) args.push('--no-sandbox')
  app = await electron.launch({ args, env })
  page = await app.firstWindow()
  await page.waitForSelector('[data-testid="runtime-info"]')
  logFile = await page.evaluate(() => window.synclab.getAppInfo().then((i) => i.logFile))
})

test.afterAll(async () => {
  await app.close().catch(() => undefined)
})

test('window opens with the right title', async () => {
  expect(await page.title()).toBe('SyncLab')
})

test('the page has no Node.js and only the whitelisted bridge', async () => {
  const types = await page.evaluate(() => [typeof (globalThis as any).require, typeof (globalThis as any).process, typeof (globalThis as any).Buffer])
  expect(types).toEqual(['undefined', 'undefined', 'undefined'])
  const keys = await page.evaluate(() => Object.keys(window.synclab).sort())
  expect(keys).toEqual([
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
  ])
})

test('every security probe on the dashboard passes', async () => {
  const list = page.locator('[data-testid="security-probes"]')
  await expect(list.locator('li[data-pass="pending"]')).toHaveCount(0)
  await expect(list.locator('li')).toHaveCount(7)
  await expect(list.locator('li[data-pass="true"]')).toHaveCount(7)
})

test('the runtime card shows the real main-process PID', async () => {
  const realPid = await app.evaluate(() => process.pid)
  await expect(page.locator('[data-testid="runtime-info"]')).toContainText(String(realPid))
})

test('pages are served with a strict CSP and path traversal is refused', async () => {
  const csp = await page.evaluate(async () => (await fetch('/index.html')).headers.get('content-security-policy'))
  expect(csp).toContain("default-src 'none'")
  expect(csp).not.toContain('unsafe-eval')
  const statuses = await page.evaluate(async () => {
    const urls = ['/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/does-not-exist.js']
    return Promise.all(urls.map(async (u) => (await fetch(u)).status))
  })
  for (const status of statuses) expect(status).not.toBe(200)
})

test('IPC answers valid requests and rejects invalid ones', async () => {
  const ok = await page.evaluate(async () => (await window.synclab.getRecentLogs(5)).length)
  expect(ok).toBeGreaterThan(0)
  const rejected = await page.evaluate(async () => {
    try {
      await window.synclab.getRecentLogs(0)
      return 'accepted'
    } catch {
      return 'rejected'
    }
  })
  expect(rejected).toBe('rejected')
  const external = await page.evaluate(() => window.synclab.openExternal('http://insecure.example/'))
  expect(external).toBe(false)
})

test('the live event log shows startup entries', async () => {
  await expect(page.getByRole('log')).toContainText('app ready')
})

test('the Learn page shows all 12 parts and a working quiz', async () => {
  await page.getByRole('button', { name: /^Learn/ }).click()
  const topic = page.locator('[data-testid="topic"]')
  await expect(topic.locator('h1')).toContainText('Processes and the security boundary')
  await expect(topic.locator('section h2')).toHaveCount(12)
  const quiz = page.locator('[data-testid="quiz"]')
  await quiz.getByRole('button', { name: 'The main process' }).click()
  await expect(quiz).toContainText('Correct.')
})

// ---- Milestone 1: the supervisor and the Systems Explorer ------------------

type Svc = Awaited<ReturnType<typeof window.synclab.listServices>>[number]
const service = (): Promise<Svc> => page.evaluate(() => window.synclab.listServices().then((l) => l[0]!))
const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0) // signal 0 only checks that the process exists
    return true
  } catch {
    return false
  }
}
const act = (action: 'start' | 'stop' | 'restart' | 'ping' | 'crash' | 'hang') =>
  page.evaluate((a) => window.synclab.serviceAction('lab-server', a), action)

test.describe('supervised child process', () => {
  test.describe.configure({ mode: 'serial', timeout: 45_000 })

  test('the lab-server is a real, separate operating-system process', async () => {
    await expect.poll(async () => (await service()).state).toBe('running')
    const svc = await service()
    const mainPid = await app.evaluate(() => process.pid)
    expect(svc.pid).not.toBeNull()
    expect(svc.pid).not.toBe(mainPid)
    expect(alive(svc.pid!)).toBe(true)
    const snap = await page.evaluate(() => window.synclab.getSystemSnapshot())
    expect(snap.processes.find((p) => p.pid === svc.pid)?.supervisedAs).toBe('lab-server')
    expect(snap.processes.some((p) => p.pid === mainPid)).toBe(true)
  })

  test('the Systems Explorer shows real data', async () => {
    await page.getByRole('button', { name: /^Systems Explorer/ }).click()
    const card = page.locator('[data-testid="service-lab-server"]')
    await expect(card).toHaveAttribute('data-state', 'running')
    const svc = await service()
    await expect(card).toContainText(String(svc.pid))
    const row = page.locator(`[data-testid="process-table"] tr[data-pid="${svc.pid}"]`)
    await expect(row).toContainText('supervised: lab-server')
    await expect(page.locator('[data-testid="os-info"]')).toContainText('Logical CPUs')
    await expect(page.getByRole('img', { name: /^SyncLab total memory: latest/ })).toBeVisible({ timeout: 10_000 })
  })

  test('ping measures a real round trip', async () => {
    const result = await act('ping')
    expect(result.ok).toBe(true)
    expect(result.message).toMatch(/^answered in [\d.]+ ms$/)
    const svc = await service()
    expect(svc.lastPing).toMatchObject({ ok: true })
    expect(svc.lastPing!.childUptimeMs!).toBeGreaterThan(0)
  })

  test('the IPC layer refuses unknown services and actions', async () => {
    const unknown = await page.evaluate(() => window.synclab.serviceAction('rm -rf', 'stop'))
    expect(unknown.ok).toBe(false)
    const badAction = await page.evaluate(async () => {
      try {
        await window.synclab.serviceAction('lab-server', 'format-disk' as never)
        return 'accepted'
      } catch {
        return 'rejected'
      }
    })
    expect(badAction).toBe('rejected')
  })

  test('a real crash is detected, backed off, and restarted under a new PID', async () => {
    const before = await service()
    expect(await act('crash')).toMatchObject({ ok: true })
    await expect.poll(async () => (await service()).crashes, { timeout: 10_000 }).toBe(1)
    await expect.poll(async () => (await service()).state, { timeout: 10_000 }).toBe('running')
    const after = await service()
    expect(after.pid).not.toBe(before.pid)
    expect(alive(before.pid!)).toBe(false)
    expect(alive(after.pid!)).toBe(true)
    expect(after.lastExit).toMatchObject({ expected: false, code: 1 })
    await expect(page.locator('[data-testid="service-last-exit"]')).toContainText('UNEXPECTED')
  })

  test('a hung process is detected by health checks, killed and restarted', async () => {
    await expect.poll(async () => (await service()).state).toBe('running')
    const before = await service()
    expect(await act('hang')).toMatchObject({ ok: true })
    // The process never crashes: it stays alive but stops answering. ~3 missed checks later it is killed.
    await expect
      .poll(async () => (await service()).lastExit?.reason ?? '', { timeout: 25_000 })
      .toContain('unresponsive')
    await expect.poll(async () => (await service()).state, { timeout: 15_000 }).toBe('running')
    const after = await service()
    expect(after.pid).not.toBe(before.pid)
    expect(alive(before.pid!)).toBe(false)
    expect(after.crashes).toBe(2)
  })

  test('stop is graceful and expected; start brings it back', async () => {
    const before = await service()
    expect(await act('stop')).toMatchObject({ ok: true })
    const stopped = await service()
    expect(stopped.state).toBe('stopped')
    expect(stopped.lastExit).toMatchObject({ expected: true, code: 0 })
    expect(alive(before.pid!)).toBe(false)
    expect(await act('start')).toMatchObject({ ok: true })
    await expect.poll(async () => (await service()).state).toBe('running')
  })

  test('the lesson link opens the supervision topic', async () => {
    await page.getByRole('button', { name: 'Open the lesson' }).click()
    const topic = page.locator('[data-testid="topic"]')
    await expect(topic.locator('h1')).toContainText('Supervising processes')
    await expect(topic.locator('section h2')).toHaveCount(12)
  })
})

// ---- Milestone 2: the Serialization Lab ------------------------------------

test.describe('serialization lab', () => {
  test.describe.configure({ mode: 'serial' })
  const lab = () => page.locator('[data-testid="serialization-lab"]')

  test('opens, has no "not built yet" notice, and shows six tabs', async () => {
    await page.getByRole('button', { name: /^Serialization Lab/ }).click()
    await expect(lab()).toBeVisible()
    await expect(page.getByText('not built yet')).toHaveCount(0)
    await expect(lab().getByRole('tab')).toHaveCount(6)
  })

  test('typing "héllo" shows 5 characters and 6 bytes, with the real UTF-8 bytes', async () => {
    await page.locator('[data-testid="text-input"]').fill('héllo')
    await expect(page.locator('[data-testid="size-characters"]')).toHaveText('5')
    await expect(page.locator('[data-testid="size-bytes"]')).toHaveText('6')
    await expect(page.locator('[data-testid="utf8-grid"]')).toHaveAttribute('data-hex', '68 c3 a9 6c 6c 6f')
  })

  test('losing a byte is reported in strict mode', async () => {
    await page.locator('[data-testid="text-input"]').fill('é')
    await page.locator('[data-testid="cut-toggle"]').click()
    await expect(page.locator('[data-testid="decode-error"]')).toBeVisible()
    await page.locator('[data-testid="strict-toggle"]').click()
    await expect(page.locator('[data-testid="decoded-text"]')).toHaveText('�')
  })

  test('Base64 of "hello" is aGVsbG8= and a typo in the decoder is reported', async () => {
    await page.locator('[data-testid="tab-base64"]').click()
    await page.locator('[data-testid="b64-input"]').fill('hello')
    await expect(page.locator('[data-testid="b64-out"]')).toHaveText('aGVsbG8=')
    await expect(page.locator('[data-testid="hex-out"]')).toHaveText('68656c6c6f')
    await page.locator('[data-testid="b64-incoming"]').fill('aGVs!G8=')
    await expect(page.locator('[data-testid="b64-error"]')).toContainText('position 5')
    await page.locator('[data-testid="b64-incoming"]').fill('aGVsbG8=')
    await expect(page.locator('[data-testid="b64-decoded"]')).toHaveText('hello')
  })

  test('the JSON gallery runs the real stringify: a Map silently becomes {}', async () => {
    await page.locator('[data-testid="tab-json"]').click()
    await expect(page.locator('[data-testid="gallery-map"]')).toContainText('{}')
    await expect(page.locator('[data-testid="gallery-bigint"]')).toContainText('throws')
    await page.locator('[data-testid="json-input"]').fill('{"a": 1,}')
    await expect(page.locator('[data-testid="json-error"]')).toContainText('Not valid JSON')
  })

  test('the binary format has the documented layout, and byte order changes it', async () => {
    await page.locator('[data-testid="tab-binary"]').click()
    await page.locator('[data-testid="bin-id"]').fill('258')
    await page.locator('[data-testid="bin-text"]').fill('hi')
    await expect(page.locator('[data-testid="bin-grid"]')).toHaveAttribute('data-hex', '01 02 00 00 01 02 01 00 02 68 69')
    await page.locator('[data-testid="endian-little"]').click()
    await expect(page.locator('[data-testid="bin-grid"]')).toHaveAttribute('data-hex', '01 02 02 01 00 00 01 02 00 68 69')
    await page.locator('[data-testid="flip-version"]').click()
    await expect(page.locator('[data-testid="bin-decode-error"]')).toContainText('Unknown version')
  })

  test('framing: the streaming decoder finds every message however the stream is cut', async () => {
    await page.locator('[data-testid="tab-framing"]').click()
    await page.locator('[data-testid="framing-input"]').fill('hello\nhéllo\nbye')
    const result = page.locator('[data-testid="framing-result"]')
    for (const size of ['1', '3', '5', '64']) {
      await page.locator('[data-testid="chunk-size"]').fill(size)
      await expect(result).toContainText('"hello"  "héllo"  "bye"')
    }
    await page.locator('[data-testid="chunk-random"]').click()
    await expect(result).toContainText('"hello"  "héllo"  "bye"')
    await page.locator('[data-testid="mode-newline"]').click()
    await expect(result).toContainText('"hello"  "héllo"  "bye"')
    await expect(page.getByText('chunks simulated')).toBeVisible()
  })

  test('validation: each bad input fails at the right stage and later stages are skipped', async () => {
    await page.locator('[data-testid="tab-validation"]').click()
    await expect(page.locator('[data-testid="val-verdict"]')).toContainText('accepted')

    const stage = (name: string) => page.locator(`[data-testid="stage-${name}"]`)
    const cases: Array<[string, string]> = [
      ['preset-truncated-json', 'syntax'],
      ['preset-too-deep', 'depth'],
      ['preset-wrong-types', 'schema'],
      ['preset-unknown-field', 'schema'],
      ['preset-too-big', 'size'],
      ['preset-broken-utf-8', 'encoding']
    ]
    for (const [preset, failing] of cases) {
      await page.locator(`[data-testid="${preset}"]`).click()
      await expect(page.locator('[data-testid="val-verdict"]')).toContainText('rejected')
      await expect(stage(failing)).toHaveAttribute('data-state', 'failed')
    }
    // "Too big" stops before parsing anything.
    await page.locator('[data-testid="preset-too-big"]').click()
    await expect(stage('syntax')).toHaveAttribute('data-state', 'skipped')
    // The schema stage names every bad field.
    await page.locator('[data-testid="preset-wrong-types"]').click()
    await expect(page.locator('[data-testid="val-issues"]')).toContainText('type')
    await expect(page.locator('[data-testid="val-issues"]')).toContainText('id')
  })

  test('the lesson link opens the serialization topic with all 12 parts', async () => {
    await page.getByRole('button', { name: /^Serialization Lab/ }).click()
    await page.locator('[data-testid="open-serialization-topic"]').click()
    const topic = page.locator('[data-testid="topic"]')
    await expect(topic.locator('h1')).toContainText('Serialization')
    await expect(topic.locator('section h2')).toHaveCount(12)
  })
})

test.describe('networking playground', () => {
  test.describe.configure({ mode: 'serial' })
  const pg = () => page.locator('[data-testid="networking-playground"]')

  test('opens with no "not built yet" notice and lists the real loopback interface', async () => {
    await page.getByRole('button', { name: /^Networking Playground/ }).click()
    await expect(pg()).toBeVisible()
    await expect(page.getByText('not built yet')).toHaveCount(0)
    await expect(page.locator('[data-testid="iface-table"]')).toContainText('127.0.0.1')
  })

  test('the CIDR calculator: 192.168.1.10/24 has 254 usable hosts and network 192.168.1.0', async () => {
    await page.locator('[data-testid="calc-input"]').fill('192.168.1.10/24')
    await expect(page.locator('[data-testid="cidr-network"]')).toContainText('192.168.1.0')
    await expect(page.locator('[data-testid="cidr-broadcast"]')).toContainText('192.168.1.255')
    await expect(page.locator('[data-testid="cidr-hosts"]')).toContainText('254')
    await expect(page.locator('[data-testid="cidr-mask"]')).toContainText('255.255.255.0')
  })

  test('a single public address is classified, and nonsense is rejected with a reason', async () => {
    await page.locator('[data-testid="calc-input"]').fill('8.8.8.8')
    await expect(page.locator('[data-testid="addr-result"]')).toContainText(/public/i)
    await page.locator('[data-testid="calc-input"]').fill('300.1.1.1')
    await expect(page.locator('[data-testid="calc-error"]')).toBeVisible()
  })

  test('DNS: localhost resolves through the operating system, and a malformed name is refused', async () => {
    await page.locator('[data-testid="dns-input"]').fill('localhost')
    await page.locator('[data-testid="dns-run"]').click()
    await expect(page.locator('[data-testid="dns-result"]')).toBeVisible()
    await expect(page.locator('[data-testid="dns-result"]')).toHaveAttribute('data-ok', 'true')
    await page.locator('[data-testid="dns-input"]').fill('not a host!')
    await page.locator('[data-testid="dns-run"]').click()
    await expect(page.locator('[data-testid="dns-error"]')).toBeVisible()
  })

  test('port check: an out-of-range port is refused, a valid one gets a real answer', async () => {
    await page.locator('[data-testid="port-input"]').fill('70000')
    await expect(page.locator('[data-testid="port-check"]')).toBeDisabled()
    await page.locator('[data-testid="port-input"]').fill('443')
    await expect(page.locator('[data-testid="port-range"]')).toContainText(/https/i)
    await page.locator('[data-testid="port-input"]').fill('45871')
    await page.locator('[data-testid="port-check"]').click()
    const status = page.locator('[data-testid="port-result"]')
    await expect(status).toBeVisible()
    expect(['free', 'in-use', 'denied', 'error']).toContain(await status.getAttribute('data-status'))
  })

  test('the lesson link opens the networking topic with all 12 parts', async () => {
    await page.locator('[data-testid="open-network-topic"]').click()
    const topic = page.locator('[data-testid="topic"]')
    await expect(topic.locator('h1')).toContainText('TCP')
    await expect(topic.locator('section h2')).toHaveCount(12)
  })
})

test.describe('socket lab', () => {
  test.describe.configure({ mode: 'serial', timeout: 45_000 })
  const lab = () => page.locator('[data-testid="socket-lab"]')
  const log = () => page.locator('[data-testid="socket-log"]')

  test('opens with the server stopped', async () => {
    await page.getByRole('button', { name: /^Socket Lab/ }).click()
    await expect(lab()).toBeVisible()
    await expect(page.getByText('not built yet')).toHaveCount(0)
    await expect(page.locator('[data-testid="srv-status"]')).toHaveAttribute('data-state', 'stopped')
  })

  test('start server, connect, send: a real OS socket echoes the framed message back', async () => {
    await page.locator('[data-testid="srv-start"]').click()
    await expect(page.locator('[data-testid="srv-status"]')).toHaveAttribute('data-state', 'listening')
    await expect(log().locator('tr[data-kind="listening"]')).toHaveCount(1)
    await page.locator('[data-testid="cli-connect"]').click()
    await expect(log().locator('tr[data-kind="connect"]')).toHaveCount(1)
    await expect(log().locator('tr[data-kind="accept"]')).toHaveCount(1)
    await page.locator('[data-testid="send-messages"]').fill('hello world')
    await page.locator('[data-testid="send-go"]').click()
    // The reply is decoded by the CLIENT's framing decoder: a frame event on the client side.
    await expect(log().locator('tr[data-kind="frame"][data-side="client"]')).toContainText('echo: hello world')
  })

  test('the same bytes arrive however the sender cuts them (dribble, 1 byte at a time)', async () => {
    await page.locator('[data-testid="send-messages"]').fill('slow one\nslow two')
    await page.locator('[data-testid="delivery-dribble"]').click()
    await page.locator('[data-testid="piece-size"]').fill('1')
    await page.locator('[data-testid="send-go"]').click()
    await expect(log().locator('tr[data-kind="frame"][data-side="client"]', { hasText: 'echo: slow two' })).toHaveCount(1, { timeout: 15_000 })
  })

  test('closing with FIN is logged on both ends', async () => {
    const closeBtn = page.locator('[data-testid^="close-"]').first()
    await closeBtn.click()
    await expect(log().locator('tr[data-kind="fin-sent"]').first()).toBeVisible()
    await expect(page.locator('[data-testid="conn-table"] tr[data-state="closed"]').first()).toBeVisible({ timeout: 10_000 })
  })

  test('a framing mismatch drops the connection instead of hanging', async () => {
    await page.locator('[data-testid="cli-framing"]').selectOption('length-prefix')
    await expect(page.locator('[data-testid="mismatch-warning"]')).toBeVisible()
    await page.locator('[data-testid="cli-connect"]').click()
    await page.locator('[data-testid="send-messages"]').fill('this is not length-prefixed')
    await page.locator('[data-testid="delivery-separate"]').click()
    await page.locator('[data-testid="send-go"]').click()
    await expect(log().locator('tr[data-kind="error"], tr[data-kind="close"]').last()).toBeVisible({ timeout: 10_000 })
  })

  test('a non-loopback host is refused before any socket is opened', async () => {
    await page.locator('[data-testid="cli-host"]').fill('93.184.216.34')
    await page.locator('[data-testid="cli-connect"]').click()
    await expect(page.locator('[data-testid="lab-feedback"]')).toHaveAttribute('data-ok', 'false')
    await expect(page.locator('[data-testid="lab-feedback"]')).toContainText(/loopback|this computer/i)
    await page.locator('[data-testid="cli-host"]').fill('127.0.0.1')
  })

  test('after the server stops, connecting is refused by the operating system', async () => {
    await page.locator('[data-testid="srv-stop"]').click()
    await expect(page.locator('[data-testid="srv-status"]')).toHaveAttribute('data-state', 'stopped')
    await page.locator('[data-testid="cli-connect"]').click()
    await expect(log().locator('tr[data-kind="refused"]')).toHaveCount(1, { timeout: 10_000 })
  })

  test('the lesson link opens the same topic', async () => {
    await page.locator('[data-testid="open-socket-topic"]').click()
    await expect(page.locator('[data-testid="topic"] h1')).toContainText('TCP')
  })
})

test('a lab that is not built yet says so honestly', async () => {
  await page.getByRole('button', { name: /^HTTP & WebSocket Lab/ }).click()
  await expect(page.getByText('not built yet')).toBeVisible()
})

// Kept near the end on purpose: Playwright's own bookkeeping waits for a
// navigation to "finish", and a navigation we cancel never does, which makes
// later locator assertions stall. The app itself is unaffected (checked below
// with plain evaluate() calls, which do not wait).
test('navigation away from the app is blocked and logged', async () => {
  await page.evaluate(() => {
    window.location.href = 'https://example.com/'
  })
  await expect
    .poll(async () => {
      const logs = await page.evaluate(() => window.synclab.getRecentLogs(100))
      return logs.some((l) => l.msg === 'blocked navigation')
    })
    .toBe(true)
  expect(page.url().startsWith('app://synclab/')).toBe(true)
  expect(await page.evaluate(() => document.querySelectorAll('nav').length)).toBe(1)
})

test('closing the app runs the shutdown hooks and writes to the log file', async () => {
  await expect.poll(async () => (await service()).state).toBe('running')
  const childPid = (await service()).pid!
  expect(alive(childPid)).toBe(true)
  await app.close()
  // The supervisor stops its child during shutdown: no orphan is left running.
  await expect.poll(() => alive(childPid), { timeout: 10_000 }).toBe(false)
  expect(existsSync(logFile)).toBe(true)
  const text = readFileSync(logFile, 'utf8')
  expect(text).toContain('"msg":"app ready"')
  expect(text).toContain('"msg":"shutdown finished"')
  expect(text).toContain('"name":"supervisor","ok":true')
})
