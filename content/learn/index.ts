import type { Topic } from '../types'
import { electronProcesses } from './topics/electron-processes'
import { processSupervision } from './topics/process-supervision'
import { serializationFraming } from './topics/serialization-framing'
import { tcpSockets } from './topics/tcp-sockets'

/** Every topic, in teaching order. New milestones append here. */
export const topics: Topic[] = [electronProcesses, processSupervision, serializationFraming, tcpSockets]
