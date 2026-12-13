import type { CommandEntry } from './types'

/**
 * The command reference. Every entry is read-only: it shows information and never
 * changes or deletes anything. Later milestones add networking, ports, DNS, HTTP,
 * packet inspection, SSH and more.
 */
export const commands: CommandEntry[] = [
  {
    id: 'list-processes',
    title: 'List running processes',
    category: 'Processes',
    purpose: 'See which programs are running, their IDs and how much memory they use.',
    syntax: {
      macos: 'ps -ax -o pid,ppid,rss,command',
      windows: 'Get-Process'
    },
    example: {
      macos: 'ps -ax -o pid,ppid,rss,command | grep -i "[e]lectron"',
      windows: "Get-Process | Where-Object { $_.ProcessName -match 'electron' } | Select-Object Id, ProcessName, WorkingSet64"
    },
    expectedOutput: [
      '  PID  PPID    RSS COMMAND',
      ' 8412  8391 151204 .../Electron ...',
      ' 8441  8412  64300 .../Electron Helper (Renderer) ...'
    ].join('\n'),
    explanation:
      'PID identifies the process, PPID is its parent. RSS (resident set size) is memory in kilobytes. The [e] in the grep pattern stops grep from matching its own command line.'
  },
  {
    id: 'process-start-time',
    title: 'See when a process started and how long it has run',
    category: 'Processes',
    purpose: 'Tell a long-running process from a freshly restarted one, for example after a supervisor restarts it.',
    syntax: {
      macos: 'ps -o pid,etime,command -p <pid>',
      windows: 'Get-Process -Id <pid> | Select-Object Id, ProcessName, StartTime'
    },
    example: {
      macos: 'ps -o pid,etime,command -p $$',
      windows: 'Get-Process -Id $PID | Select-Object Id, ProcessName, StartTime'
    },
    expectedOutput: [
      '  PID     ELAPSED COMMAND',
      ' 8412       05:17 -zsh'
    ].join('\n'),
    explanation:
      'ELAPSED (macOS) is how long the process has been running, as [[dd-]hh:]mm:ss. A freshly restarted process has a small elapsed time and a new PID. $$ (macOS shell) and $PID (PowerShell) are the shell\'s own process ID, so this example is always safe to run.'
  },
  {
    id: 'node-version',
    title: 'Check Node.js and npm versions',
    category: 'Environment',
    purpose: 'Confirm the toolchain needed to run SyncLab is installed.',
    syntax: { macos: 'node -v && npm -v', windows: 'node -v; npm -v' },
    example: { macos: 'node -v && npm -v', windows: 'node -v; npm -v' },
    expectedOutput: 'v24.22.3\n10.9.9',
    explanation:
      'node -v prints the Node.js version, npm -v the package manager version. SyncLab needs Node.js 22.12 or newer; your numbers may differ.'
  },
  {
    id: 'find-program',
    title: 'Find where a program is installed',
    category: 'Filesystem',
    purpose: 'See which file runs when you type a command.',
    syntax: { macos: 'which <program>', windows: 'where.exe <program>' },
    example: { macos: 'which node', windows: 'where.exe node' },
    expectedOutput: '/usr/local/bin/node',
    explanation:
      'Your shell searches the folders in the PATH environment variable in order and shows the first match. Useful when two versions of a tool are installed.'
  },
  {
    id: 'follow-log',
    title: 'Follow a log file live',
    category: 'Logs',
    purpose: 'Watch new lines appear at the end of SyncLab\'s log file as they are written.',
    syntax: { macos: 'tail -f <file>', windows: 'Get-Content <file> -Wait -Tail 20' },
    example: {
      macos: 'tail -f ~/Library/Logs/SyncLab/synclab.log',
      windows: 'Get-Content "$env:APPDATA\\SyncLab\\logs\\synclab.log" -Wait -Tail 20'
    },
    expectedOutput: '{"ts":"2026-11-27T13:49:11.045Z","level":"info","scope":"main","msg":"app ready", ...}',
    explanation:
      'Each line is one JSON object (JSON Lines). Press Ctrl+C to stop following. The Dashboard\'s Event log shows the same entries; the exact file path is shown in the Runtime card.'
  },
  {
    id: 'text-to-bytes',
    title: 'See the UTF-8 bytes of some text',
    category: 'Encoding',
    purpose: 'Check for yourself how many bytes a piece of text takes on the wire.',
    syntax: {
      macos: "printf '<text>' | xxd",
      windows: "[BitConverter]::ToString([Text.Encoding]::UTF8.GetBytes('<text>'))"
    },
    example: {
      macos: "printf 'héllo' | xxd",
      windows: "[BitConverter]::ToString([Text.Encoding]::UTF8.GetBytes('héllo'))"
    },
    expectedOutput: ['macOS:   00000000: 68c3 a96c 6c6f                      h..llo', 'Windows: 68-C3-A9-6C-6C-6F'].join('\n'),
    explanation:
      'Five characters, six bytes: the letter é is the two bytes c3 a9 in UTF-8, and every other letter is one byte. xxd prints bytes in hexadecimal (with the text on the right); the PowerShell version prints the same bytes separated by dashes. Both are read-only.'
  },
  {
    id: 'base64-encode',
    title: 'Encode text as Base64',
    category: 'Encoding',
    purpose: 'Turn bytes into safe text, and compare with the Base64 tab of the Serialization Lab.',
    syntax: {
      macos: "printf '<text>' | base64",
      windows: "[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('<text>'))"
    },
    example: {
      macos: "printf 'hello' | base64",
      windows: "[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('hello'))"
    },
    expectedOutput: 'aGVsbG8=',
    explanation:
      'Five bytes become eight characters: groups of 3 bytes become 4 characters, and the = at the end is padding for the incomplete last group. Use printf, not echo, on macOS: echo adds a newline, which would change the bytes and the result. Base64 is not encryption; anyone can reverse it.'
  },
  {
    id: 'listening-ports',
    title: 'See which programs are listening for connections',
    category: 'Network',
    purpose: 'Find out which ports are taken and by whom, for example to see the Socket Lab server or to diagnose "address already in use".',
    syntax: {
      macos: 'lsof -nP -iTCP -sTCP:LISTEN',
      windows: 'Get-NetTCPConnection -State Listen | Sort-Object LocalPort | Select-Object LocalAddress, LocalPort, OwningProcess'
    },
    example: {
      macos: 'lsof -nP -iTCP -sTCP:LISTEN',
      windows: 'Get-NetTCPConnection -State Listen | Sort-Object LocalPort | Select-Object LocalAddress, LocalPort, OwningProcess'
    },
    expectedOutput: [
      'macOS:',
      'COMMAND   PID USER  FD  TYPE NODE NAME',
      'SyncLab  8412 you   23u IPv4  TCP 127.0.0.1:54123 (LISTEN)',
      '',
      'Windows:',
      'LocalAddress LocalPort OwningProcess',
      '127.0.0.1         54123          8412'
    ].join('\n'),
    explanation:
      'Each line is a socket in the LISTEN state: an address, a port and the process that owns it. 127.0.0.1 means only this computer can connect; 0.0.0.0 or :: would mean every network interface. Match the process ID with the Systems Explorer or Task Manager. The command only reads; it changes nothing.'
  },
  {
    id: 'my-addresses',
    title: 'Show this computer\'s IP addresses',
    category: 'Network',
    purpose: 'Compare the operating system\'s own report with the Networking Playground.',
    syntax: { macos: 'ifconfig | grep "inet "', windows: 'ipconfig' },
    example: { macos: 'ifconfig | grep "inet "', windows: 'ipconfig' },
    expectedOutput: [
      'macOS:',
      '\tinet 127.0.0.1 netmask 0xff000000',
      '\tinet 192.168.1.20 netmask 0xffffff00 broadcast 192.168.1.255',
      '',
      'Windows (excerpt):',
      'Wireless LAN adapter Wi-Fi:',
      '   IPv4 Address. . . . . . . . . . . : 192.168.1.20',
      '   Subnet Mask . . . . . . . . . . . : 255.255.255.0'
    ].join('\n'),
    explanation:
      '255.255.255.0 and 0xffffff00 are the netmask for a /24 subnet. The broadcast address is the network with all host bits set to 1. Your numbers will differ.'
  }
]
