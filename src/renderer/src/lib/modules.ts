import {
  Activity,
  BookOpen,
  Braces,
  Cable,
  Cpu,
  Database,
  GitMerge,
  Globe,
  LayoutDashboard,
  Radio,
  ScanSearch,
  Terminal,
  Timer,
  type LucideIcon
} from 'lucide-react'

export type RouteId =
  | 'dashboard'
  | 'learn'
  | 'systems'
  | 'networking'
  | 'sockets'
  | 'httpws'
  | 'serialization'
  | 'crdt'
  | 'syncsim'
  | 'inspector'
  | 'storage'
  | 'unix'

export interface ModuleDef {
  id: RouteId
  label: string
  icon: LucideIcon
  group: 'Overview' | 'Labs' | 'Tools'
  /** Milestone that delivers it; undefined means it exists now. */
  milestone?: string
  blurb: string
  learns: string[]
}

export const MODULES: ModuleDef[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview', blurb: '', learns: [] },
  { id: 'learn', label: 'Learn', icon: BookOpen, group: 'Overview', blurb: '', learns: [] },
  {
    id: 'systems',
    label: 'Systems Explorer',
    icon: Cpu,
    group: 'Labs',
    blurb: 'Live processes, memory, CPU and event-loop lag read from real APIs, plus a supervisor you can crash on purpose.',
    learns: ['What a process is', 'How a supervisor restarts crashed processes', 'Why health checks and backoff exist']
  },
  {
    id: 'serialization',
    label: 'Serialization Lab',
    icon: Braces,
    group: 'Labs',
    blurb: 'Turn objects into bytes and back: JSON, UTF-8, Base64, binary buffers, message framing and validation.',
    learns: ['Why computers need a wire format', 'How text becomes bytes (UTF-8)', 'Why messages need boundaries (framing)']
  },
  {
    id: 'networking',
    label: 'Networking Playground',
    icon: Globe,
    group: 'Labs',
    blurb: 'Your real network interfaces, a subnet calculator, real DNS lookups and a real port test.',
    learns: ['What an IP address, a subnet and a port are', 'What DNS does', 'TCP versus UDP']
  },
  {
    id: 'sockets',
    label: 'Socket Lab',
    icon: Cable,
    group: 'Labs',
    blurb: 'Start a real TCP server, connect clients, and watch the connection open, carry messages and close.',
    learns: ['The TCP connection lifecycle', 'What a socket is', 'How servers handle many clients']
  },
  {
    id: 'httpws',
    label: 'HTTP & WebSocket Lab',
    icon: Radio,
    group: 'Labs',
    milestone: 'M4',
    blurb: 'A real HTTP API and WebSocket server with a live, timestamped stream of every request, header and message.',
    learns: ['Request and response versus a persistent connection', 'What headers and status codes mean', 'How a WebSocket upgrade works']
  },
  {
    id: 'crdt',
    label: 'CRDT Playground',
    icon: GitMerge,
    group: 'Labs',
    milestone: 'M6',
    blurb: 'Two independent Yjs replicas editing one document through a local server, including offline edits and merging.',
    learns: ['Why replicas converge without a referee', 'CRDT versus operational transformation', 'What a Yjs update contains']
  },
  {
    id: 'syncsim',
    label: 'Sync Simulator',
    icon: Timer,
    group: 'Labs',
    milestone: 'M7',
    blurb: 'Disconnect clients, add latency, drop and duplicate messages, and watch synchronization recover. Simulated effects are clearly labelled.',
    learns: ['What acknowledgements are for', 'Why duplicate delivery is harmless to a CRDT', 'How reconnection catches up missed changes']
  },
  {
    id: 'inspector',
    label: 'Network Inspector',
    icon: ScanSearch,
    group: 'Tools',
    milestone: 'M4',
    blurb: 'A developer-tools style panel for every application message: direction, type, size, latency and payload.',
    learns: ['The difference between application messages and raw packets', 'How to read a message payload', 'How to measure latency']
  },
  {
    id: 'storage',
    label: 'Storage Explorer',
    icon: Database,
    group: 'Tools',
    milestone: 'M5',
    blurb: 'Inspect the SQLite database that keeps your documents, and run safe read-only SQL queries against it.',
    learns: ['Tables, indexes and transactions', 'What WAL mode is', 'How data survives a restart']
  },
  {
    id: 'unix',
    label: 'Command Center',
    icon: Terminal,
    group: 'Tools',
    milestone: 'M8',
    blurb: 'A searchable reference of terminal commands for macOS and Windows, with safe examples and explained output.',
    learns: ['Filesystem, process and network commands', 'How to read command output', 'Which commands are safe to run']
  }
]

export const STATUS_ICON = Activity
