/**
 * Secure IPC registration.
 *
 * Every handler goes through the same three gates:
 *   1. WHO is asking?   The sender must be our own UI (checked by URL).
 *   2. WHAT did they send?   The payload must match the schema in the contract.
 *   3. WHAT do we answer?   The reply is validated too, so a bug cannot leak extra data.
 *
 * This file does not import Electron, so it can be tested directly.
 */
import type { z } from 'zod'
import { ipcContract, type RequestChannel } from '@shared/ipc-contract'
import type { Logger } from './logger'

export interface IpcEventLike {
  senderFrame?: { url: string } | null
}

export interface IpcMainLike {
  handle(channel: string, listener: (event: IpcEventLike, ...args: unknown[]) => unknown): void
}

export interface IpcDeps {
  ipcMain: IpcMainLike
  isTrustedUrl: (url: string | undefined) => boolean
  log: Logger
}

type Req<C extends RequestChannel> = z.infer<(typeof ipcContract)[C]['request']>
type Res<C extends RequestChannel> = z.infer<(typeof ipcContract)[C]['response']>

export function createIpcRegistry(deps: IpcDeps) {
  const { ipcMain, isTrustedUrl, log } = deps

  return {
    handle<C extends RequestChannel>(channel: C, handler: (request: Req<C>) => Res<C> | Promise<Res<C>>): void {
      const contract = ipcContract[channel]
      ipcMain.handle(channel, async (event, payload?: unknown) => {
        const senderUrl = event.senderFrame?.url
        if (!isTrustedUrl(senderUrl)) {
          log.warn('IPC rejected: untrusted sender', { channel, senderUrl })
          throw new Error('Untrusted sender')
        }
        const parsed = contract.request.safeParse(payload)
        if (!parsed.success) {
          log.warn('IPC rejected: invalid payload', { channel, issues: parsed.error.issues.length })
          throw new Error('Invalid request')
        }
        const result = await handler(parsed.data as Req<C>)
        // Parsing the response strips unexpected extra fields and catches handler bugs.
        return contract.response.parse(result)
      })
    }
  }
}
