/**
 * Entry point of the lab-server child process.
 *
 * Electron starts this file with `utilityProcess.fork()`. A utility process is a
 * separate operating-system process that runs Node.js but has no window. It talks
 * to the main process through `process.parentPort`.
 */
import { createLabServer } from './lab-server-core'

const parentPort = process.parentPort

if (!parentPort) {
  console.error('lab-server must be started by SyncLab (it needs Electron utilityProcess).')
  process.exit(2)
}

const server = createLabServer({
  pid: process.pid,
  send: (message) => parentPort.postMessage(message),
  exit: (code) => process.exit(code),
  mono: () => performance.now(),
  rssBytes: () => process.memoryUsage().rss,
  busyWait: (ms) => {
    const end = performance.now() + ms
    while (performance.now() < end) {
      // Spinning on purpose: while this loop runs, the event loop cannot answer anything.
    }
  },
  log: (message) => console.log(message)
})

parentPort.on('message', (event) => server.handle(event.data))
server.start()
