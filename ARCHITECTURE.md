# SyncLab architecture (milestone 1)

This document describes what exists now. It grows with every milestone.

## The idea in one paragraph

SyncLab is an Electron app. Electron runs one trusted **main process** (Node.js, full operating-system access) and one or more **renderer processes** (web pages). The renderer is treated as untrusted: it is sandboxed, has no Node.js, and may only ask the main process for things through a short, validated list of messages. The main process also starts separate **utility processes** so that experiments cannot take down the app. Today there is one, the **lab-server** (it answers health checks; real TCP and HTTP servers move into it in milestones 3 and 4). A sync server joins it later.

```
 Renderer (sandboxed React page)  <-- IPC, validated -->  Main process (supervisor)  --spawns-->  lab-server (utility process)
        ^                                                                                              ^
        +---------------------------- WebSocket to 127.0.0.1 (M4+, real) ------------------------------+
```

## Trust boundaries and security decisions

| Decision | Where | Why |
|---|---|---|
| `contextIsolation`, `sandbox`, no `nodeIntegration`, `webSecurity` | `src/main/windows.ts` (`SECURITY_PREFS`) | The page cannot reach Node.js or tamper with the preload script. |
| UI served from `app://synclab/`, not `file://` | `src/main/appProtocol.ts` | We can attach a CSP to every response and control exactly which files are readable. |
| Content Security Policy | `src/main/security.ts` (`buildCsp`) | No inline scripts, no eval, connections only to itself and `ws://127.0.0.1`. |
| Path traversal check | `resolveAppFile` | Requests like `app://synclab/..%2f..%2fsecret` are refused. |
| Outbound network guard | `installNetworkGuard` | Any request leaving this computer is cancelled and logged. The app works offline. |
| Permissions denied by default | `denyAllPermissions` | Only clipboard writes are allowed (for "Copy" buttons). |
| Navigation and `window.open` blocked | `createMainWindow` | The window can only ever show our own UI. |
| Three IPC gates: sender, request schema, response schema | `src/main/ipc-core.ts` | The main process never trusts the renderer. |
| Tiny preload bridge | `src/preload/index.ts` | `ipcRenderer` is never exposed; only five named members. |
| External links open in your normal browser, https only | `app:open-external` | The app window never navigates away. |

The Dashboard's Security check runs seven real probes from inside the page, and `tests/e2e/smoke.spec.ts` checks the same properties from outside.

## Folders

```
src/main/       trusted: index.ts (startup), windows.ts, appProtocol.ts, security.ts,
                ipc-core.ts, logger.ts, lifecycle.ts,
                supervisor.ts (restart rules), spawner.ts (Electron utilityProcess),
                system.ts (OS and process snapshot), children/ (code that runs in the child)
src/preload/    index.ts - the bridge, bundled as one CommonJS file (required by the sandbox)
src/renderer/   the UI: React, Zustand, Tailwind; features/ holds one folder per lab
src/shared/     channels.ts (names), ipc-contract.ts (zod schemas + the window.synclab type),
                serialization/ (pure byte-level code: utf8, encodings, json-lab, binary, framing, validation)
content/        learn topics, glossary, command reference (typed data, the single source of truth)
scripts/        build-docs.ts, docs-render.ts (content -> Markdown)
tests/unit/     fast tests of pure modules; tests/e2e/ launches the real app
```

Modules that need no Electron (`security`, `ipc-core`, `logger`, `lifecycle`, `supervisor`, `system`, `children/lab-server-core`) do not import it, so they are unit-tested directly. The supervisor receives its way of launching children as a parameter, so tests use a fake child.

## Data flow: one IPC request

1. The page calls `window.synclab.getAppInfo()`.
2. The preload script forwards it with `ipcRenderer.invoke('app:get-info')`.
3. `ipc-core` checks the sender's URL is `app://synclab/...` (or the dev server), validates the payload against `ipc-contract.ts`, runs the handler, and validates the response.
4. The answer travels back; any failure is logged and the page receives a generic error.

## Process supervision (milestone 1)

`supervisor.ts` starts children, watches them and applies fixed rules: a child must send `ready` within 8 s or is killed; a stop is a polite `shutdown` message followed by a kill after 2 s; an unexpected exit is a crash and the child is restarted after 0.5 s, 1 s, 2 s, 4 s, 8 s (exponential backoff); after 5 crashes in a row it gives up (`failed`); 20 s without crashing resets the counter; a health check pings every 2 s and a child that misses 3 in a row is killed and restarted. Every state change is logged and pushed to the UI. `spawner.ts` is the only file that knows how a child is really launched (`utilityProcess.fork`); the child's own code (`children/lab-server.ts`) is a second build entry, so the build produces `out/main/index.js` and `out/main/lab-server.js`.

The supervisor registers a shutdown hook, so quitting the app stops the child and no orphan is left. The Systems Explorer's crash and hang buttons send real fault commands to the child; they are labelled as such in the UI.

## System snapshot (milestone 1)

`system.ts` builds a measured snapshot once a second on request: operating-system facts from `node:os`, the process list from Electron's `app.getAppMetrics()` (the supervised child is recognised by PID), the main process's memory, and event-loop lateness measured by a 20 ms timer. Nothing is estimated; Windows reports no load average, so none is shown.

## Serialization modules (milestone 2)

`src/shared/serialization/` holds the byte-level code of the Serialization Lab. It is plain TypeScript with no Electron, DOM or Node imports, so the renderer uses it directly and the unit tests run it in plain Node. `utf8.ts` and `encodings.ts` (hex, hand-written Base64) turn text and bytes into each other; `json-lab.ts` runs the real `JSON.stringify` and `JSON.parse` to show what JSON loses; `binary.ts` defines a small fixed-layout message with `DataView` and a chosen byte order; `framing.ts` encodes length-prefixed or newline-delimited frames and contains a streaming decoder that buffers partial input, refuses an announced length above a maximum before buffering, and stops for good after an error; `validation.ts` checks incoming bytes in five ordered stages (size, encoding, syntax, depth, schema with zod).

The framing decoder is written for reuse: the Socket Lab (M3) feeds it real TCP chunks. In M2 the only simulated part was where the chunk boundaries fall, and the Framing tab said so. Hex and Base64 are tested against Node's own `Buffer`, and the framing decoder is tested against hundreds of seeded random ways of cutting the same stream.

## Networking and sockets (milestone 3)

`src/shared/network/ip.ts` is pure logic with no Node imports: IPv4 and IPv6 parsing, RFC 5952 IPv6 formatting, classification (loopback, private, link-local, shared CGNAT, documentation, multicast, reserved, broadcast, public), CIDR arithmetic including /31 and /32, and the well-known port list. It is tested against known answers.

`src/main/net-info.ts` reads real facts: `os.networkInterfaces()`, `dns.lookup` (the operating system's resolver, hosts file included, which is **not** a raw DNS query, and the UI says so), and a port check that tries to listen on 127.0.0.1 exclusively and reports free, in use, denied or error.

`src/main/socket-lab.ts` is the socket engine: one TCP server and up to six clients, all real `node:net` sockets. Safety rules are enforced in main, not in the UI: the server binds **127.0.0.1 only**; clients may connect only to loopback hosts (localhost, 127.x.x.x, ::1); at most 12 server connections, 4096-byte messages, 64 KB frames, 16 KB per action. Every action arrives over IPC and is validated with zod before it reaches the engine. State changes are batched (25 ms) into one push to the renderer, with a 400-event ring buffer, so a burst of traffic cannot flood the UI.

What is real: the sockets, the ephemeral ports, FIN and RST (`resetAndDestroy`), and the chunk boundaries observed on arrival. What the learner controls: how the sender writes (one write per message, all in one write, or small pieces with a 20 ms pause). Arrivals are never simulated, so counts of chunks may differ between machines and runs; tests never assert exact chunk counts.

**Design decision:** the socket engine runs in the main process, not in the supervised lab-server child. That keeps the code small and testable for a learner, and the engine is confined by the limits above. A production system would isolate it in a child process (the supervisor from M1 already makes that possible). Its shutdown hook is registered after the supervisor's, so it stops first and every socket is closed (and its `close` event awaited) before the process exits.

New IPC channels: `network:interfaces`, `network:dns-lookup`, `network:port-check`, `sockets:state`, `sockets:action`, and the push channel `sockets:update`. The preload bridge grew from 9 to 15 functions; the dashboard's probe and the end-to-end test both check the exact list.

## Logging and error reporting

`logger.ts` writes JSON lines to a rotating file (1 MB, one previous generation), keeps the last 500 entries in memory, and pushes each new entry to the UI over the `log:entry` channel. The logger never throws. `uncaughtException`, `unhandledRejection`, and renderer or child process crashes are all logged.

## Shutdown

Anything that owns a resource registers a hook with `lifecycle.ts`. On quit, hooks run in reverse order (last started, first stopped), each with a timeout, failures are logged and do not stop the others, and the whole sequence runs once. `before-quit`, `SIGINT` and `SIGTERM` all go through it.

## Content system

`content/` holds typed topics, glossary terms and commands. The app renders them, and `npm run docs:build` writes `LEARNING_GUIDE.md`, `GLOSSARY.md` and `COMMAND_CHEATSHEET.md` from the same data. A unit test enforces that every topic fills all twelve parts.

## Build tooling

electron-vite builds three targets: main (two entry files: the app and the lab-server child) and preload (CommonJS) and the renderer (Vite). The unit tests use Vitest; end-to-end tests use Playwright's Electron support.

## Not built yet

HTTP servers (M4), SQLite (M5), the WebSocket protocol and Yjs (M4, M6), packaging (M9). Their sidebar entries say so.
