/**
 * Work in a boundary on the conversation's standing worker there (workers and results spec, Workers): the
 * start_work tool, and the owner of WORKER operations.
 */
import type { ConversationTool, OperationOwner } from '../../contract'
import { startWorkTool } from './startWork'
import { workerOwner as owner } from './owner'

/**
 * Built when asked, not when this module loads: a tool's module reaches the registry back through the mailbox and the
 * scheduler (mailbox → scheduler → toolAdapter → registry), so in some load orders the tool is not yet defined while
 * this file runs. The task and tool-call lists are built the same way.
 */
export function workerTools(): ConversationTool[] {
  return [startWorkTool]
}
export const workerOwner: OperationOwner = owner
export { registerWorkerRunListener } from './runEvents'
