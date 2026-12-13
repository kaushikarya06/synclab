import type { SyncLabApi } from '@shared/ipc-contract'

declare global {
  interface Window {
    /** Exposed by the preload script. This is the ONLY door to the main process. */
    synclab: SyncLabApi
  }
}

export {}
