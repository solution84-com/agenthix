/**
 * Copy to… and `attachment_copy`, wired (copying.ts, agentCopy.ts).
 */
import { HttpError, prisma } from 'wasp/server'
import {
  ATTACHMENT_COPY_TOOL, LocationFileError, type AttachmentCopyResult, type LocationRef, type LocationUploadFileResult,
} from '@agenthix/core'
import { assertLocationAccess } from '../../storage/locationAccess'
import { SiteUnreachableError } from '../../storage/workspaceStore'
import { readConversationFile } from '../../storage/conversationStore'
import { uploadFileOnSite } from '../../storage/placeUpload'
import { runOfCapability } from '../../server/controlplane/capabilityRun'
import type { CallerContext } from '../../server/controlplane/types'
import { requireRunPersonWorks } from '../../server/controlplane/runStanding'
import { requireConversationReader } from '../readingRule'
import { parsePlace } from '../sourcePlaces'
import { attachmentCopyWith, type AgentCopyDeps } from './agentCopy'
import { copyAttachment, folderProblem, type CopyDeps } from './copying'
import { seenAttachment } from './reading'
import { linkDeps } from './operations'

const NOTHING = 'Nothing was copied.'

async function placeName(place: string): Promise<string> {
  const parsed = parsePlace(place)
  if (parsed?.kind === 'project') {
    return (await prisma.project.findUnique({ where: { id: parsed.id }, select: { name: true } }))?.name ?? 'another project'
  }
  return 'a personal space'
}

/** The site's refusal, or its absence, in words a person can act on. */
async function written(loc: LocationRef, folder: string, name: string, bytes: Buffer): Promise<LocationUploadFileResult> {
  try {
    return await uploadFileOnSite(loc, folder, name, bytes)
  } catch (err) {
    if (err instanceof SiteUnreachableError) throw new HttpError(503, `${err.message} ${NOTHING}`)
    if (err instanceof LocationFileError) {
      const why = err.code === 'refused' || err.code === 'not_a_directory'
        ? 'Something in that folder\'s path is not a plain folder, so HQ left it alone.'
        : err.code === 'not_found' ? "The place's files aren't on its Execution Site." : "The place's Execution Site couldn't write it."
      throw new HttpError(409, `${why} ${NOTHING}`)
    }
    throw err
  }
}

export const copyDeps: CopyDeps = {
  bytes: async row => {
    const bytes = await readConversationFile({ conversationId: row.conversationId, kind: 'attachment', itemId: row.id }, row.name)
    return bytes ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length) : null
  },
  mayWork: (loc, userId) => assertLocationAccess(loc, userId, 'work'),
  write: written,
  placeName,
}

export type CopyAttachmentToArgs = {
  conversationId: string; attachmentId: string
  to: { ownerType: 'project' | 'user'; ownerId: string; workspaceId?: string | null; taskId?: string | null }
  folder: string
}

type Ctx = { user?: { id: string } | null }

/** Copy to…: a person's act, under their name, into a folder they picked. */
export const copyAttachmentTo = async (args: CopyAttachmentToArgs, context: Ctx): Promise<{ name: string; path: string }> => {
  if (!context.user) throw new HttpError(401)
  const row = await seenAttachment(args?.conversationId, args?.attachmentId, context.user.id, linkDeps)
  const to = args?.to
  if (!to || (to.ownerType !== 'project' && to.ownerType !== 'user') || typeof to.ownerId !== 'string' || to.ownerId === '') {
    throw new HttpError(400, `Pick a place to copy it into. ${NOTHING}`)
  }
  const folder = typeof args.folder === 'string' ? args.folder.replace(/\/$/, '') : ''
  if (folderProblem(folder)) throw new HttpError(400, `That folder can't be used. ${NOTHING}`)
  const loc: LocationRef = { ownerType: to.ownerType, ownerId: to.ownerId, workspaceId: to.workspaceId ?? null, taskId: to.taskId ?? null }
  return copyAttachment(row, { loc, folder }, context.user.id, copyDeps)
}

export const agentCopyDeps: AgentCopyDeps = {
  ...copyDeps,
  async worker(ctx, runId) {
    if (!runId || !(await runOfCapability(ctx.claims, runId))) return null
    const session = await prisma.agentSession.findUnique({
      where: { id: ctx.claims.sessionId },
      select: { conversationId: true, primaryOwnerType: true, primaryOwnerId: true, userId: true },
    })
    if (!session?.conversationId || !session.primaryOwnerType || !session.primaryOwnerId) return null
    return { conversationId: session.conversationId, place: { ownerType: session.primaryOwnerType, ownerId: session.primaryOwnerId }, person: session.userId }
  },
  row: (conversationId, id) => prisma.conversationAttachment.findFirst({ where: { id, conversationId } }),
  reads: (conversationId, userId) => requireConversationReader(conversationId, userId).then(() => true, () => false),
}

export async function attachmentCopyOp(ctx: CallerContext, args: { id?: unknown; to?: unknown; runId?: string }): Promise<AttachmentCopyResult> {
  if (ctx.kind === 'run') await requireRunPersonWorks(ctx, ATTACHMENT_COPY_TOOL)
  return attachmentCopyWith(ctx, args, agentCopyDeps)
}
