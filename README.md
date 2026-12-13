# SyncLab

A desktop application for learning how modern collaborative software works underneath: processes, networking, sockets, serialization, CRDTs and synchronization. It runs entirely on your own computer and needs no internet connection after installation.

**Status: milestone 3 of 9.** What exists today: a secure Electron application shell, a dashboard that shows real runtime data, a live event log, seven security experiments that run on the app itself, the **Systems Explorer** with a real process supervisor (you can crash and hang a child process on purpose and watch it recover), the **Serialization Lab** (UTF-8, Base64 and hex, what JSON loses, a binary message format, message framing, layered validation: all real code, with the chunk cutting in the Framing tab clearly labelled as simulated), the **Networking Playground** (your real network interfaces, a subnet calculator, real DNS lookups, a port check) and the **Socket Lab** (a real TCP server and clients on 127.0.0.1 only, with FIN, RST, framing mismatches and chunk boundaries you can watch), and four Learn topics. The other labs listed in the sidebar are honest placeholders that say which milestone builds them.

## What you need

| Software | Version | Why |
|---|---|---|
| Node.js | 22.12 or newer (24 LTS recommended) | Runs the build tools. Download the "LTS" installer from https://nodejs.org |
| A terminal | PowerShell (Windows) or Terminal (macOS) | You will paste commands |
| Internet | once | `npm install` downloads packages and the Electron program |

Git is optional.

## 1. Check your tools

Open a terminal and run:

```
node -v
npm -v
```

You should see two version numbers, for example `v24.22.3` and `10.9.9`. If you see "not recognized" or "command not found", install Node.js, then close and reopen the terminal.

## 2. Install

**Windows (PowerShell)**

```powershell
cd C:\Users\LENOVO\Desktop\project\synclab
npm install
```

**macOS (Terminal)**

```bash
cd ~/path/to/synclab
npm install
```

Replace the path with the folder that contains this README. `npm install` downloads the libraries into a `node_modules` folder and, through the `postinstall` step, downloads the Electron program itself. It takes a few minutes the first time.

## 3. Run the app

```
npm run dev
```

A window opens. This is development mode: the interface reloads when you save a source file, and developer tools are available (Ctrl+Shift+I on Windows, Cmd+Option+I on macOS). Stop it with Ctrl+C in the terminal, or close the window.

To run the production build without hot reload:

```
npm run build
npm run start
```

## 4. Try the experiments

1. **Dashboard.** Every number is measured: uptime, versions and the process ID come from the running program. Open Task Manager (Windows) or Activity Monitor (macOS) and find the same process ID.
2. **Security check card.** Seven probes try forbidden things from inside the page and report what happened. All seven should say "as expected".
3. **Systems Explorer.** Click "Crash it" on the lab-server and watch the supervisor detect the crash, wait (backoff), and restart it under a new PID. Then click "Hang it" and watch the health checks catch a process that is alive but stuck. The Dashboard event log records every step.
4. **Learn.** Open "Processes and the security boundary" and "Supervising processes: crashes, restarts and backoff" and follow their experiments.

## 5. Run the tests

```
npm test
```

Runs the unit tests (security rules, IPC validation, logger, shutdown, the supervisor's restart rules, the lab-server child, system snapshots, the serialization modules, IP and subnet logic, the socket engine against real loopback sockets, learning content). Expected: every test passes.

```
npm run test:e2e
```

Builds the app, launches it for real, and checks its security properties and the supervisor from the outside (including a real crash, a real hang, and that the child process is gone when the app quits). On Linux or in a container running as root, set `SYNCLAB_E2E_NO_SANDBOX=1` first; on Windows and macOS you do not need to.

```
npm run typecheck
```

## 6. Read the logs

The Dashboard's "Event log" shows the live feed. The same entries are written to a file, one JSON object per line. The exact path is shown in the Runtime card; typically:

- Windows: `%APPDATA%\SyncLab\logs\synclab.log`
- macOS: `~/Library/Logs/SyncLab/synclab.log`

Follow it live (PowerShell): `Get-Content "$env:APPDATA\SyncLab\logs\synclab.log" -Wait -Tail 20`

macOS: `tail -f ~/Library/Logs/SyncLab/synclab.log`

## 7. Regenerate the documents

`LEARNING_GUIDE.md`, `GLOSSARY.md` and `COMMAND_CHEATSHEET.md` are generated from the typed files in `content/`, the same files the app reads:

```
npm run docs:build
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| `node` or `npm` "is not recognized" | Install Node.js LTS, then close and reopen the terminal. |
| PowerShell: "running scripts is disabled on this system" (mentions `npm.ps1`) | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, answer Y, and try again. Or use `npm.cmd` instead of `npm`. |
| "Electron failed to install correctly" or the app does not start | Run `npx install-electron`. Electron 42 and later no longer download themselves automatically. |
| `npm install` fails with network errors | Check your connection or any proxy or VPN, then run it again. |
| Window opens blank | Run `npm run build` and `npm run start`; check the log file for `page failed to load`. |
| "another SyncLab is already running" in the log | Only one copy can run at once. Close the other one. |
| `npm install` or `npx install-electron` hangs or says `fetch failed` | Some networks cannot reach GitHub (where Electron is downloaded) or answer badly over IPv6. In PowerShell run `$env:NODE_OPTIONS="--dns-result-order=ipv4first"`, then for Electron `$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"` followed by `npx install-electron`. Try another network (for example a phone hotspot) if it still fails. |
| Strange behaviour after switching Node versions | Delete the `node_modules` folder and run `npm install` again. |

If the window shows a lab-server that keeps failing, look in the log file for lines from `supervisor` and `child`.

Environment variables for experiments: `SYNCLAB_USER_DATA=<folder>` runs with a throw-away profile (used by the tests); `SYNCLAB_DEVTOOLS=1` enables developer tools in a built app.

## Project map

See `ARCHITECTURE.md`. Short version: `src/main` (trusted, full OS access), `src/preload` (the tiny bridge), `src/renderer` (the sandboxed UI), `src/shared` (the contract between them), `content/` (everything you read), `tests/`.

## Roadmap

M0 secure shell (done) · M1 Systems Explorer and process supervisor (done) · M2 Serialization Lab (done) · M3 Networking Playground and Socket Lab (done) · M4 HTTP/WebSocket Lab and Network Inspector · M5 SQLite Storage Explorer · M6 CRDT Playground · M7 Sync Simulator · M8 Command Center and documents · M9 packaging for macOS and Windows.
