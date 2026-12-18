/**
 * The artefact tools' hq side (artefacts spec section 4): each call is the calling run's, found from its capability
 * (caller.ts), held to the scope rules (scope.ts) on every call, and then hq asks the run's site. The record is
 * written only by hq; published files only by hq, from bytes it received and checked.
 */
import { randomBytes } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { prisma } from 'wasp/server'
import {
  ARTEFACT_TITLE_MAX, artefactCopyFolderName, artefactKindOf, chooseFileKind, copyInPathProblem, isConversationItemPath, makeArtefactId,
  type ArtefactFile, type ArtefactToolResult,
} from '@agenthix/core'
import { ControlPlaneError, type CallerContext } from '../server/controlplane/types'
import { callingWorker, type CallingWorker } from './caller'
import { requireRunPersonWorks } from '../server/controlplane/runStanding'
import { agentMayCopy, isShareSnapshot, workerReaches, workerWrites } from './scope'
import { conversationContentStore, filesOf, readPublished } from './content'
import { collectOnSite, isUnknownMethod, placeOnSite } from './siteArtefacts'
import { publishArtefact, PublishRefused } from './publish'
import { emitArtefactChange, findArtefact, type ArtefactRow } from './rows'
import { placeRefusalWords } from './words'
import { noteShown } from '../comments/baseline'

const hex8 = () => randomBytes(4).toString('hex')

type Args = { runId?: string; id?: unknown; title?: unknown; entry?: unknown; to?: unknown }

const notFound = (tool: string) =>
  new ControlPlaneError('not_found', `${tool}: no artefact by that id in this conversation that you can reach. Nothing was changed.`)

async function reached(worker: CallingWorker, id: unknown, tool: string, write: boolean): Promise<ArtefactRow> {
  const row = await findArtefact(id)
  if (!row || !workerReaches(worker, row)) throw notFound(tool)
  // A Share snapshot is reached, so it is named: a person shared it, and only a person changes or deletes it.
  if (write && isShareSnapshot(row)) {
    throw new ControlPlaneError('forbidden', `${tool}: a person shared that artefact, and only people change or delete it. Copy it, or make a new one. Nothing was changed.`)
  }
  if (write && !workerWrites(worker, row)) throw notFound(tool)
  if (row.deletedAt || row.removedAt) throw new ControlPlaneError('invalid', `${tool}: that artefact is deleted; a person can restore it. Nothing was changed.`)
  return row
}

/** The calling worker of a tool that writes: its person must still work in the run's project, at each call. */
async function writingWorker(ctx: CallerContext, runId: unknown, tool: string): Promise<CallingWorker> {
  const worker = await callingWorker(ctx, runId, tool)
  if (ctx.kind === 'run') await requireRunPersonWorks(ctx, tool)
  return worker
}

async function siteAsk<T>(tool: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (err) {
    if (err instanceof ControlPlaneError) throw err
    if (isUnknownMethod(err)) throw new ControlPlaneError('unavailable', `${tool}: this run's site must be upgraded before it can hold artefacts. Nothing was changed.`)
    throw new ControlPlaneError('unavailable', `${tool}: this run's site is not answering. Nothing was changed.`)
  }
}

export async function artefactNewOp(ctx: CallerContext, args: Args): Promise<ArtefactToolResult['artefact_new']> {
  const tool = 'artefact_new'
  const worker = await writingWorker(ctx, args?.runId, tool)
  const title = typeof args.title === 'string' ? args.title.trim() : ''
  if (!title || title.length > ARTEFACT_TITLE_MAX) throw new ControlPlaneError('invalid', `${tool} needs a title of at most ${ARTEFACT_TITLE_MAX} characters. Nothing was made.`)
  const entry = typeof args.entry === 'string' ? args.entry.trim() : ''
  if (copyInPathProblem(entry) || !isConversationItemPath(entry)) {
    throw new ControlPlaneError('invalid', `${tool} needs the file it opens on as a plain path inside it, such as index.html. Nothing was made.`)
  }
  const kind = artefactKindOf(chooseFileKind(entry, true, { entry: true }).kind)
  const id = makeArtefactId(new Date(), hex8())
  await prisma.conversationArtefact.create({
    data: {
      id, conversationId: worker.conversationId, channelId: worker.channelId, sourcePlaces: [worker.place], title, kind,
      entry, madeByAgentId: worker.agentId, madeInPlace: worker.place, madeForUserId: worker.person,
    },
  })
  // The working folder is made on the run's site; if it cannot be, no record is left that points at nothing.
  try {
    const placed = await siteAsk(tool, () => placeOnSite(worker.siteId, {
      artefactId: id, into: { kind: 'working', runId: worker.runId, sessionId: worker.sessionId },
    }, []))
    if (!placed.ok) throw new ControlPlaneError('unavailable', `${tool}: ${placeRefusalWords(placed)} Nothing was made.`)
    return { id, kind, entry, folder: placed.folder }
  } catch (err) {
    await prisma.conversationArtefact.delete({ where: { id } }).catch(() => {})
    throw err
  }
}

export async function artefactOpenOp(ctx: CallerContext, args: Args): Promise<ArtefactToolResult['artefact_open']> {
  const tool = 'artefact_open'
  const worker = await callingWorker(ctx, args?.runId, tool)
  const row = await reached(worker, args.id, tool, false)
  const files = row.contentId ? await readPublished(conversationContentStore, row.conversationId, row.contentId, filesOf(row.files)) : []
  if (!files) throw new ControlPlaneError('unavailable', `${tool}: this artefact's files are missing from HQ's store. Nothing was changed.`)
  const placed = await siteAsk(tool, () => placeOnSite(worker.siteId, {
    artefactId: row.id, into: { kind: 'working', runId: worker.runId, sessionId: worker.sessionId },
  }, files))
  if (!placed.ok) throw new ControlPlaneError('invalid', `${tool}: ${placeRefusalWords(placed)} Nothing was changed.`)
  return { id: row.id, folder: placed.folder, files: files.length }
}

export async function artefactShowOp(ctx: CallerContext, args: Args): Promise<ArtefactToolResult['artefact_show']> {
  const tool = 'artefact_show'
  const worker = await writingWorker(ctx, args?.runId, tool)
  const row = await reached(worker, args.id, tool, true)
  const at = new Date()
  try {
    const result = await publishArtefact({ ...row, files: filesOf(row.files) }, {
      collect: known => siteAsk(tool, () => collectOnSite(worker.siteId, { runId: worker.runId, sessionId: worker.sessionId, artefactId: row.id, known })),
      store: conversationContentStore,
      randomHex: hex8,
      commit: (next, from) => commitPublish(row, worker, next, from, at),
    })
    emitArtefactChange(row.conversationId, row.id, result.first ? 'shown' : 'updated', at)
    // A comment on it may then be moved by this run's reply (comments spec, the agent's side, section 3).
    noteShown(worker.runId, row.id)
    return result
  } catch (err) {
    if (err instanceof PublishRefused) throw new ControlPlaneError(err.code === 'refused' ? 'invalid' : err.code, `${tool}: ${err.message}`)
    throw err
  }
}

/** The one write that makes a publish what people see; false when another publish moved the record meanwhile. */
async function commitPublish(row: ArtefactRow, worker: CallingWorker, next: { contentId: string; files: ArtefactFile[] }, from: string | null, at: Date): Promise<boolean> {
  return prisma.$transaction(async tx => {
    let first: Prisma.ConversationArtefactUpdateManyMutationInput = {}
    if (from === null) {
      // The card sits after the part's last message at the moment it is first shown.
      const seq = row.channelId
        ? (await tx.conversationChannel.findUnique({ where: { id: row.channelId }, select: { lastSeq: true } }))?.lastSeq
        : (await tx.conversation.findUnique({ where: { id: row.conversationId }, select: { lastSeq: true } }))?.lastSeq
      first = { shownAfterSeq: seq ?? 0, firstShownAt: at }
    }
    const sourcePlaces = [...new Set([...row.sourcePlaces, worker.place])]
    const done = await tx.conversationArtefact.updateMany({
      where: { id: row.id, contentId: from, deletedAt: null, removedAt: null },
      data: { ...first, contentId: next.contentId, files: next.files as unknown as Prisma.InputJsonValue, publishedAt: at, sourcePlaces },
    })
    return done.count === 1
  })
}

export async function artefactListOp(ctx: CallerContext, args: Args): Promise<ArtefactToolResult['artefact_list']> {
  const worker = await callingWorker(ctx, args?.runId, 'artefact_list')
  const rows = await prisma.conversationArtefact.findMany({
    where: { conversationId: worker.conversationId, deletedAt: null, removedAt: null },
    select: { id: true, conversationId: true, channelId: true, sourcePlaces: true, title: true, kind: true, entry: true, publishedAt: true },
    orderBy: { createdAt: 'asc' },
  })
  return {
    artefacts: rows.filter(r => workerReaches(worker, r))
      .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
      .map(r => ({ id: r.id, title: r.title, kind: r.kind as ArtefactToolResult['artefact_new']['kind'], entry: r.entry, updatedAt: r.publishedAt?.toISOString() ?? null })),
  }
}

export async function artefactCopyOp(ctx: CallerContext, args: Args): Promise<ArtefactToolResult['artefact_copy']> {
  const tool = 'artefact_copy'
  const worker = await writingWorker(ctx, args?.runId, tool)
  const to = typeof args.to === 'string' ? args.to.trim().replace(/\/+$/, '') : ''
  if (!to || copyInPathProblem(to)) {
    throw new ControlPlaneError('invalid', `${tool} needs \`to\`, a folder inside this place such as files/designs, with no .. and not absolute. Nothing was copied.`)
  }
  if (!worker.writes) throw new ControlPlaneError('forbidden', `${tool}: this run only reads its place's files. Nothing was copied.`)
  const row = await reached(worker, args.id, tool, false)
  if (!agentMayCopy(worker, row)) {
    throw new ControlPlaneError('forbidden', `${tool}: this came from another place; copy it there, or a person can share it first. Nothing was copied.`)
  }
  if (!row.contentId) throw new ControlPlaneError('invalid', `${tool}: this artefact has not been published yet. Nothing was copied.`)
  const files = await readPublished(conversationContentStore, row.conversationId, row.contentId, filesOf(row.files))
  if (!files) throw new ControlPlaneError('unavailable', `${tool}: this artefact's files are missing from HQ's store. Nothing was copied.`)
  const placed = await siteAsk(tool, () => placeOnSite(worker.siteId, {
    artefactId: row.id, into: { kind: 'folder', ownerType: worker.ownerType, ownerId: worker.ownerId, to, inFolderNamed: artefactCopyFolderName(row.title) },
  }, files))
  if (!placed.ok) throw new ControlPlaneError('invalid', `${tool}: ${placeRefusalWords(placed)} Nothing was copied.`)
  return { id: row.id, to, folder: placed.folder, files: placed.files }
}

export async function artefactDeleteOp(ctx: CallerContext, args: Args): Promise<ArtefactToolResult['artefact_delete']> {
  const tool = 'artefact_delete'
  const worker = await writingWorker(ctx, args?.runId, tool)
  const row = await reached(worker, args.id, tool, true)
  const at = new Date()
  await prisma.conversationArtefact.updateMany({ where: { id: row.id, deletedAt: null }, data: { deletedAt: at, deletedById: null } })
  emitArtefactChange(row.conversationId, row.id, 'deleted', at)
  return { id: row.id, deleted: true }
}

export const ARTEFACT_TOOL_OPERATIONS = {
  artefact_new: artefactNewOp,
  artefact_open: artefactOpenOp,
  artefact_show: artefactShowOp,
  artefact_list: artefactListOp,
  artefact_copy: artefactCopyOp,
  artefact_delete: artefactDeleteOp,
} as const
