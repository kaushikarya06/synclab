import { create } from 'zustand'
import type { AppInfo, LogEntry, ServiceStatus } from '@shared/ipc-contract'
import type { RouteId } from '../lib/modules'

const MAX_LOGS = 500
const keyOf = (e: LogEntry): string => `${e.ts}|${e.scope}|${e.msg}`

interface AppState {
  route: RouteId
  info: AppInfo | null
  infoError: string | null
  logs: LogEntry[]
  /** Topic ids completed this session. Saved to disk from milestone 5 (SQLite). */
  completedTopics: Record<string, boolean>
  /** Supervised child processes, pushed from the main process whenever one changes. */
  services: ServiceStatus[]
  /** Which Learn topic to show (lets other pages link to a lesson). */
  learnTopicId: string | null
  setRoute: (route: RouteId) => void
  openTopic: (id: string) => void
  setTopicCompleted: (id: string, done: boolean) => void
  /** Loads initial data and subscribes to live logs. Returns an unsubscribe function. */
  init: () => Promise<() => void>
}

export const useAppStore = create<AppState>((set, get) => ({
  route: 'dashboard',
  info: null,
  infoError: null,
  logs: [],
  completedTopics: {},
  services: [],
  learnTopicId: null,

  setRoute: (route) => set({ route }),
  openTopic: (id) => set({ route: 'learn', learnTopicId: id }),

  setTopicCompleted: (id, done) =>
    set((s) => ({ completedTopics: { ...s.completedTopics, [id]: done } })),

  init: async () => {
    // Subscribe FIRST so no line is missed while the history is being fetched.
    const off = window.synclab.onLog((entry) => {
      set((s) => ({ logs: [...s.logs, entry].slice(-MAX_LOGS) }))
    })
    const offServices = window.synclab.onServices((services) => set({ services }))
    try {
      const [info, recent, services] = await Promise.all([
        window.synclab.getAppInfo(),
        window.synclab.getRecentLogs(200),
        window.synclab.listServices()
      ])
      const seen = new Set(get().logs.map(keyOf))
      const merged = [...recent.filter((e) => !seen.has(keyOf(e))), ...get().logs]
      set({ info, services, logs: merged.slice(-MAX_LOGS), infoError: null })
    } catch (err) {
      set({ infoError: err instanceof Error ? err.message : String(err) })
    }
    return () => {
      off()
      offServices()
    }
  }
}))
