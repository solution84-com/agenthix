/**
 * A project's own artefacts and the status updates, for a person's connection (adr-0090) and an agent's run: list,
 * read, publish and replace, never delete. A connection reaches what its person does, in the projects it is limited to
 * (toolCaller.ts); a run its own place alone. A project a caller can't see and one that isn't there are answered alike.
 */
import { prisma } from 'wasp/server'
import { looksLikeText } from '@agenthix/core'
import { ControlPlaneError, type CallerContext } from '../server/controlplane/types'
import { asControlPlane } from '../server/controlplane/asControlPlane'
import { callingWorker } from '../artefacts/caller'
import { contentItem, conversationContentStore, filesOf, readPublished } from '../artefacts/content'
import { PublishRefused } from '../artefacts/publish'
import { findArtefact } from '../artefacts/rows'
import { agentMayCopy, workerReaches } from '../artefacts/scope'
import { removeUpload } from './clearing'
import { holderOf, ownerOfRow, type ArtefactOwner } from './holder'
import { publishToPlace, type PublishedFile } from './publish'
import { artefactCaller, connectionOf, requirePlace, throughConnection, type ArtefactCaller } from './toolCaller'
import { filesOfUpload, startUpload } from './uploads'
import { findPlaceArtefact, findStatusUpdate, lastUpdatedFirst, PLACE_ARTEFACT_SELECT, viewsOf, type PlaceArtefactRow } from './rows'

/** The most text one answer carries; the rest is asked for from where it stopped. */
export const READ_CHARS = 100_000

async function answerOf(row: PlaceArtefactRow, userId: string) {
  const [view] = await viewsOf([row], userId)
  const { id, title, kind, entry, writtenBy, updatedAt, version, files } = view!
  return { id, title, kind, entry, version, updatedAt, writtenBy, files }
}

async function textOf(row: PlaceArtefactRow, file: string | undefined, from: number) {
  const path = file ?? row.entry
  if (!filesOf(row.files).some(f => f.path === path)) throw new ControlPlaneError('not_found', `It has no file ${path}.`)
  const bytes = await conversationContentStore.read(contentItem(holderOf(ownerOfRow(row)), row.contentId), path)
  if (!bytes) throw new ControlPlaneError('unavailable', `${path} can't be read just now. If it was published a moment ago, read it again.`)
  if (!looksLikeText(bytes)) return { file: path, text: null, note: 'Not a text file, so its content is not given here.' }
  const all = Buffer.from(bytes).toString('utf8')
  const end = Math.min(all.length, from + READ_CHARS)
  return { file: path, text: all.slice(from, end), ...(end < all.length ? { next: end, length: all.length } : {}) }
}

type FromRun = { runId?: string }
type ReadArgs = FromRun & { file?: string; from?: number }

export async function listArtefactsOp(ctx: CallerContext, args: FromRun & { projectId?: string }) {
  const caller = await artefactCaller(ctx, 'list_artefacts', args.runId, 'read')
  const owner = await requirePlace(caller, 'list_artefacts', args.projectId, 'read', 'artefacts')
  const rows = await prisma.placeArtefact.findMany({
    where: { projectId: owner.id, statusOf: null, deletedAt: null }, orderBy: lastUpdatedFirst, select: PLACE_ARTEFACT_SELECT,
  })
  const views = await viewsOf(rows, caller.userId)
  return { artefacts: views.map(v => ({ id: v.id, title: v.title, kind: v.kind, version: v.version, updatedAt: v.updatedAt, writtenBy: v.writtenBy, files: v.files.length })) }
}

export async function readArtefactOp(ctx: CallerContext, args: ReadArgs & { id: string }) {
  const caller = await artefactCaller(ctx, 'read_artefact', args.runId, 'read')
  const row = await findPlaceArtefact(args.id)
  if (!row || row.deletedAt || (await caller.standing(ownerOfRow(row))) === 'none') {
    throw new ControlPlaneError('not_found', `read_artefact: no artefact by that id that this ${caller.grant ? 'connection' : 'run'} can see.`)
  }
  return { ...(await answerOf(row, caller.userId)), ...(await textOf(row, args.file, args.from ?? 0)) }
}

export async function readStatusOp(ctx: CallerContext, args: ReadArgs & { projectId?: string }) {
  const caller = await artefactCaller(ctx, 'read_status', args.runId, 'read')
  const row = await findStatusUpdate(await requirePlace(caller, 'read_status', args.projectId, 'read', 'status'))
  if (!row || row.deletedAt) return { status: null, note: 'There is no status update yet. write_status writes the first, with no version.' }
  return { status: { ...(await answerOf(row, caller.userId)), ...(await textOf(row, args.file, args.from ?? 0)) } }
}

type WriteArgs = FromRun & {
  version?: string; title?: string; entry?: string
  files?: { path: string; text: string }[]
  remove?: string[]
  replaceAll?: boolean
  /** A connection's: the files of an upload it made. */
  uploadId?: string
  /** A run's: the files of an artefact it has shown in its conversation. */
  shownArtefactId?: string
}
type Sent = { files: PublishedFile[]; replaceAll?: boolean; title?: string; entry?: string; upload?: Parameters<typeof removeUpload>[0] }

/** The files of an artefact the run's conversation shows, held to the rule for any copy an agent makes (artefacts/scope.ts). */
async function filesShown(ctx: CallerContext, tool: string, args: WriteArgs): Promise<Sent> {
  const worker = await callingWorker(ctx, args.runId, tool)
  const row = await findArtefact(args.shownArtefactId)
  if (!row || !workerReaches(worker, row) || row.deletedAt || row.removedAt || !row.contentId) {
    throw new ControlPlaneError('not_found', `${tool}: no artefact by that id shown in this conversation that you can reach. Nothing was published.`)
  }
  if (!agentMayCopy(worker, row)) throw new ControlPlaneError('forbidden', `${tool}: this came from another place, so it can't be kept in this one. Nothing was published.`)
  const files = await readPublished(conversationContentStore, row.conversationId, row.contentId, filesOf(row.files))
  if (!files) throw new ControlPlaneError('unavailable', `${tool}: this artefact's files are missing from HQ's store. Nothing was published.`)
  // A copy is the whole of what was shown.
  return { files, replaceAll: true, title: row.title, entry: row.entry }
}

async function filesSent(ctx: CallerContext, caller: ArtefactCaller, tool: string, owner: ArtefactOwner, args: WriteArgs): Promise<Sent> {
  const other = caller.grant ? args.uploadId : args.shownArtefactId
  if (args.files === undefined && other === undefined && args.remove?.length) return { files: [] }
  if ((args.files === undefined) === (other === undefined)) {
    throw new ControlPlaneError('invalid', `${tool}: give either files or ${caller.grant ? 'an uploadId' : 'a shownArtefactId'}, or only the files to remove. Nothing was published.`)
  }
  if (args.files) return { files: args.files.map(f => ({ path: f.path, bytes: new Uint8Array(Buffer.from(f.text, 'utf8')) })) }
  if (!caller.grant) return filesShown(ctx, tool, args)
  const sent = await filesOfUpload(args.uploadId ?? '', owner, caller.grant)
  if (!sent) throw new ControlPlaneError('not_found', `${tool}: no upload by that id that this connection started for this place. Nothing was published.`)
  return sent
}

async function publishFor(ctx: CallerContext, tool: string, args: WriteArgs & { projectId?: string }, target: { id: string } | 'status' | undefined) {
  const caller = await artefactCaller(ctx, tool, args.runId, 'write')
  const owner = await requirePlace(caller, tool, args.projectId, 'write', target === 'status' ? 'status' : 'artefacts')
  const sent = await filesSent(ctx, caller, tool, owner, args)
  // A new one takes the name of the artefact it is copied from; one published again keeps its own.
  const title = args.title ?? (target === undefined ? sent.title : undefined)
  try {
    const row = await publishToPlace({
      owner, target, files: sent.files, remove: args.remove, replaceAll: sent.replaceAll ?? args.replaceAll,
      version: args.version, title, entry: args.entry ?? sent.entry, by: caller.by,
    })
    if (sent.upload) await removeUpload(sent.upload)
    return await answerOf(row, caller.userId)
  } catch (err) {
    if (err instanceof PublishRefused) throw new ControlPlaneError(err.code === 'refused' ? 'invalid' : err.code, `${tool}: ${err.message}`)
    throw err
  }
}

export const publishArtefactOp = (ctx: CallerContext, args: WriteArgs & { projectId?: string; id?: string }) =>
  publishFor(ctx, 'publish_artefact', args, args.id === undefined ? undefined : { id: args.id })

export const writeStatusOp = (ctx: CallerContext, args: WriteArgs & { projectId?: string }) => publishFor(ctx, 'write_status', args, 'status')

export async function startArtefactUploadOp(ctx: CallerContext, args: { projectId?: string }) {
  const tool = 'start_artefact_upload'
  const grant = connectionOf(ctx, tool)
  const owner = await requirePlace(throughConnection(grant), tool, args.projectId, 'write', args.projectId === undefined ? 'status' : 'artefacts')
  const { uploadId, address, token, until } = await asControlPlane(() => startUpload(owner, grant))
  return {
    uploadId, address, token, until,
    example: `curl --fail-with-body --data-binary @index.html -H "Authorization: Bearer ${token}" "${address}?path=index.html"`,
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- registry boundary: tool args are caller-shaped, each op narrows its own
export const PLACE_ARTEFACT_TOOL_OPERATIONS: Record<string, (ctx: CallerContext, args: any) => Promise<unknown>> = {
  list_artefacts: listArtefactsOp,
  read_artefact: readArtefactOp,
  publish_artefact: publishArtefactOp,
  read_status: readStatusOp,
  write_status: writeStatusOp,
  start_artefact_upload: startArtefactUploadOp,
}
