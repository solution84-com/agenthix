/**
 * `attachment_copy(id, to)` on hq's data path (attachments spec section 6; security rules 6 and 8): for a worker's
 * run only. Everything it acts on comes from the run's verified capability and hq's records — the conversation, the
 * place and the person are the worker session's — never from an argument. An attachment the worker may not reach (of
 * another conversation, of another place's channel, unsent, cleared) is answered exactly as one that does not exist.
 */
import { HttpError } from 'wasp/server'
import type { ConversationAttachment, WorkspaceOwnerType } from '@prisma/client'
import { ATTACHMENT_COPY_TOOL, type AttachmentCopyResult } from '@agenthix/core'
import { ControlPlaneError, type CallerContext, type ControlPlaneErrorCode } from '../../server/controlplane/types'
import { UNKNOWN_ATTACHMENT, copyAttachment, destinationOf, placeOfLocation, type CopyDeps } from './copying'

export type Worker = { conversationId: string; place: { ownerType: WorkspaceOwnerType; ownerId: string }; person: string }

export interface AgentCopyDeps extends CopyDeps {
  /** The calling run's worker session, when it is one of this capability's runs and serves a conversation. */
  worker(ctx: Extract<CallerContext, { kind: 'run' }>, runId: string | undefined): Promise<Worker | null>
  row(conversationId: string, id: string): Promise<ConversationAttachment | null>
  /** Whether the person still reads the conversation. */
  reads(conversationId: string, userId: string): Promise<boolean>
}

const CODE: Record<number, ControlPlaneErrorCode> = { 400: 'invalid', 403: 'forbidden', 404: 'not_found', 409: 'conflict' }

const unknown = () => new ControlPlaneError('not_found', UNKNOWN_ATTACHMENT)

export async function attachmentCopyWith(
  ctx: CallerContext, args: { id?: unknown; to?: unknown; runId?: string }, deps: AgentCopyDeps,
): Promise<AttachmentCopyResult> {
  if (ctx.kind !== 'run') throw new ControlPlaneError('forbidden', `${ATTACHMENT_COPY_TOOL} is for an agent's run in a place`)
  const worker = await deps.worker(ctx, args.runId)
  if (!worker) throw new ControlPlaneError('forbidden', `${ATTACHMENT_COPY_TOOL} is for work a conversation handed to you`)
  const dest = destinationOf(worker.place, args.to)
  if (!dest) {
    throw new ControlPlaneError('invalid', 'to must be a folder of your place, relative to its root: files/…, tasks/<task id>/… or workspaces/<workspace id>/…, with no .. and not absolute. Nothing was copied.')
  }
  const own = placeOfLocation(worker.place)
  const row = typeof args.id === 'string' ? await deps.row(worker.conversationId, args.id) : null
  const reachable = row && row.messageId !== null && !row.deletedAt && !row.removedAt
    && (row.sourcePlace === null || row.sourcePlace === own)
  if (!reachable || !(await deps.reads(worker.conversationId, worker.person))) throw unknown()
  try {
    const written = await copyAttachment(row, dest, worker.person, deps)
    const to = typeof args.to === 'string' ? args.to.replace(/\/$/, '') : ''
    return { copied: true, name: written.name, path: `${to}/${written.name}` }
  } catch (err) {
    if (err instanceof HttpError) throw new ControlPlaneError(CODE[err.statusCode] ?? 'invalid', err.message)
    throw err
  }
}
