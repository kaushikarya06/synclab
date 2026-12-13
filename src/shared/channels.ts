/**
 * IPC channel names.
 *
 * IPC ("inter-process communication") is how the sandboxed renderer asks the
 * main process to do things. Every channel the app allows is listed here, in
 * one place, so you can audit the whole surface of the app at a glance.
 *
 * This file contains only plain strings (no libraries) because the preload
 * script imports it, and the preload script must stay tiny.
 */
export const CHANNELS = {
  /** renderer -> main (request/response) */
  appGetInfo: 'app:get-info',
  appOpenExternal: 'app:open-external',
  logGetRecent: 'log:get-recent',
  systemGetSnapshot: 'system:get-snapshot',
  serviceList: 'service:list',
  serviceAction: 'service:action',
  networkInterfaces: 'network:interfaces',
  networkDnsLookup: 'network:dns-lookup',
  networkPortCheck: 'network:port-check',
  socketState: 'sockets:state',
  socketAction: 'sockets:action',
  /** main -> renderer (one-way push) */
  logEntry: 'log:entry',
  serviceStatus: 'service:status',
  socketUpdate: 'sockets:update'
} as const

export type ChannelName = (typeof CHANNELS)[keyof typeof CHANNELS]
