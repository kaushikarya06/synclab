import type { Topic } from '../../types'

export const electronProcesses: Topic = {
  id: 'electron-processes',
  title: 'Processes and the security boundary',
  milestone: 'M0',
  summary:
    'SyncLab is several programs cooperating. Learn what a process is, why the UI is walled off from your files, and how the two sides talk.',

  explanation: [
    'A process is a running program. The operating system gives every process its own private memory and a number called a PID (process ID). One process cannot reach into another process\'s memory - the operating system enforces that wall.',
    'When you start SyncLab, you are not running one program. You are running several processes that cooperate. Electron is a combination of two things: Chromium (the engine that draws web pages, the same one inside Google Chrome) and Node.js (a runtime that can read files, open network sockets and start other programs).',
    'SyncLab splits the work between two kinds of process. The main process runs Node.js and is allowed to touch the operating system: windows, files, ports. The renderer process runs your user interface, which is a web page. We treat that page as untrusted and keep it in a sandbox: it cannot read files, start programs or open raw sockets.',
    'The two sides talk through IPC (inter-process communication): the page sends a small message, the main process checks it, and sends an answer back. A tiny script called the preload script defines exactly which messages are allowed.'
  ],

  why: [
    'A web page is code that arrived from somewhere. Even in your own app, a page can be tricked into running someone else\'s code - for example through a pasted document or a bug in a library. If that page could read your files, a trick would become a break-in.',
    'So Electron lets you shrink the page\'s powers to almost nothing and give it back only the few abilities you choose. This idea is called least privilege: every part gets the minimum access it needs. If the sandboxed page is ever compromised, the damage stops at the sandbox wall.'
  ],

  examples: [
    'Google Chrome runs every tab in its own sandboxed process. A crash or exploit in one tab does not take down the browser or read your files.',
    'VS Code, Slack, Discord and many other desktop apps are Electron apps. Each has a main process and one or more renderer processes.',
    'Your computer\'s Task Manager (Windows) or Activity Monitor (macOS) lets you see these processes: an Electron app appears as a group of entries with the same name.'
  ],

  diagram: {
    title: 'SyncLab process map',
    art: [
      '  Renderer process               Main process (Node.js)',
      '  (sandboxed web page)           (full operating-system access)',
      ' +----------------------+      +------------------------------+',
      ' |  React user interface|      |  creates windows             |',
      ' |  no require()        | IPC  |  checks every request        |',
      ' |  no files, no sockets|<---->|  reads files, uses the OS    |',
      ' +----------+-----------+      +------------------------------+',
      '            |  window.synclab',
      ' +----------v-----------+',
      ' |  Preload script      |  the only bridge: a short list of',
      ' |  (tiny, typed)       |  named functions, nothing else',
      ' +----------------------+'
    ].join('\n'),
    caption: 'Arrows are messages. The page never touches the operating system directly.'
  },

  experiment: [
    'Start SyncLab with "npm run dev". Open the Dashboard and find the "Security check" card.',
    'Read each probe. They run real tests inside the page: is require() missing? Is process missing? Is JavaScript eval blocked? Does an outside web request fail?',
    'In development mode press Ctrl+Shift+I (Windows) or Cmd+Option+I (macOS) to open the developer tools, click Console, and type: typeof require',
    'Type: Object.keys(window.synclab) - this is the complete list of things the page may ask the main process to do.',
    'While SyncLab is running, open a terminal and list its processes using the commands below. Count them.'
  ],

  commands: [
    {
      os: 'macos',
      command: 'ps -ax -o pid,ppid,rss,command | grep -i "[e]lectron"',
      note: 'Lists processes whose command contains "electron": PID, parent PID, memory (KB) and command.'
    },
    {
      os: 'windows',
      command:
        "Get-Process | Where-Object { $_.ProcessName -match 'electron' } | Select-Object Id, ProcessName, @{n='MemMB';e={[math]::Round($_.WorkingSet64/1MB)}}",
      note: 'PowerShell: lists Electron processes with their ID and memory in megabytes.'
    },
    { os: 'both', command: 'node -v', note: 'Prints the version of Node.js installed on your computer.' }
  ],

  expectedOutput: [
    'Example only - your PIDs, paths and sizes will differ:',
    '',
    '  PID  PPID    RSS COMMAND',
    ' 8412  8391 151204 .../Electron --inspect ...            <- main process',
    ' 8440  8412 112876 .../Electron Helper (GPU) ...         <- draws pixels',
    ' 8441  8412  64300 .../Electron Helper (Renderer) ...    <- SyncLab UI',
    ' 8442  8412  48120 .../Electron Helper ... --type=utility'
  ].join('\n'),

  outputExplained: [
    'Several processes appear for one app. The one whose parent is your terminal (or the launcher) is the main process; the others have the main process as their PPID (parent), so they were started by it.',
    'The "Renderer" entry is the sandboxed page. The GPU process draws graphics. Utility processes do background work - from milestone 1 on, SyncLab\'s own servers will appear here as separate processes with their own PIDs.',
    'In the console, typeof require printing "undefined" proves the page has no Node.js. If it printed "function", the sandbox would be broken.'
  ],

  mistakes: [
    'Turning on nodeIntegration "to make things easier". That gives every script in the page full access to your computer.',
    'Exposing ipcRenderer directly to the page. The page could then send any message to any channel, defeating the allow-list.',
    'Trusting the data the page sends. Treat it like input from the internet: validate every field.',
    'Loading web pages from the internet in the same window as the app\'s own UI.',
    'Using file:// for the UI. A custom scheme (SyncLab uses app://) lets us attach security headers and check paths.'
  ],

  challenge:
    'Try to make the page read a file. In the developer console run: fetch("file:///etc/hosts") (macOS) or fetch("file:///C:/Windows/System32/drivers/etc/hosts") (Windows). It fails. Find the one line in src/main/security.ts that blocks it, and explain in two sentences why a page with no Node.js could still have tried.',

  quiz: [
    {
      question: 'Which part of SyncLab is allowed to read files on your disk?',
      options: ['The renderer (the UI page)', 'The main process', 'The preload script, always', 'The CSS'],
      answer: 1,
      explanation:
        'Only the main process runs with full Node.js access. The renderer is sandboxed, and the preload script exposes only a few functions.'
    },
    {
      question: 'In the page, typeof require is "undefined". What does that tell you?',
      options: [
        'The app is broken',
        'Node.js is not available to the page, so the sandbox is working',
        'JavaScript is turned off',
        'The preload script crashed'
      ],
      answer: 1,
      explanation: 'No require() means no Node.js modules (no fs, no child_process) are reachable from the page.'
    },
    {
      question: 'Why does the main process validate IPC messages even though SyncLab\'s own UI sends them?',
      options: [
        'It is slower but prettier',
        'The page is untrusted: if it were compromised it could send anything',
        'Electron requires a schema for every message',
        'To make messages smaller'
      ],
      answer: 1,
      explanation: 'Security checks belong on the trusted side of the boundary. The main process cannot know the page is behaving.'
    }
  ],

  docs: [
    { title: 'Electron: Process model', url: 'https://www.electronjs.org/docs/latest/tutorial/process-model' },
    { title: 'Electron: Security checklist', url: 'https://www.electronjs.org/docs/latest/tutorial/security' },
    { title: 'Electron: Context isolation', url: 'https://www.electronjs.org/docs/latest/tutorial/context-isolation' },
    { title: 'Electron: Process sandboxing', url: 'https://www.electronjs.org/docs/latest/tutorial/sandbox' },
    { title: 'Electron: Inter-process communication', url: 'https://www.electronjs.org/docs/latest/tutorial/ipc' }
  ]
}
