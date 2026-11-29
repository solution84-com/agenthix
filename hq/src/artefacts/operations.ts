/**
 * A person's artefact operations (artefacts spec sections 5 to 8), each deciding who may act from the record
 * (access.ts): the conversation's list and Recently deleted, a project's list of the
 * artefacts of conversations homed there, opening one (a ticket), deleting and restoring, and Copy to….
 */
import { HttpError, prisma } from 'wasp/server'
import { artefactCopyFolderName, copyInPathProblem, type TicketPurpose } from '@agenthix/core'
import { requireConversationReader } from '../conversations/readingRule'
import { projectStanding } from '../projects/membership'
import { personPlace, projectPlace } from '../conversations/sourcePlaces'
import { resolveStorageSite } from '../storage/storageSite'
import { artefactFor, artefactToChange, seesPart } from './access'
import { maySeeRecord, viewerFilter } from '../conversations/members/reading'
import { ARTEFACT_SELECT, byLastUpdated, emitArtefactChange, viewOf, type ArtefactView } from './rows'
import { openArtefactFor, type ArtefactOpenAnswer } from './tickets'
import { personMayCopyInto } from './scope'
import { conversationContentStore, filesOf, readPublished } from './content'
import { isUnknownMethod, placeOnSite } from './siteArtefacts'
import { placeRefusalWords } from './words'

type Ctx = { user?: { id: string } | null }

function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

export type ConversationArtefacts = { artefacts: ArtefactView[]; recentlyDeleted: ArtefactView[] }

/** The conversation's artefacts the person may see: shown ones last updated first, and Recently deleted apart. */
export const getConversationArtefacts = async (args: { conversationId: string }, context: Ctx): Promise<ConversationArtefacts> => {
  const userId = userOf(context)
  const ref = await requireConversationReader(args?.conversationId, userId)
  const rows = await prisma.conversationArtefact.findMany({ where: { conversationId: ref.id }, select: ARTEFACT_SELECT })
  const shown = await viewerFilter(ref.id, userId)
  const parts = new Map<string | null, boolean>()
  const views: ArtefactView[] = []
  for (const row of rows) {
    if (!parts.has(row.channelId)) parts.set(row.channelId, (await seesPart(row, userId)) !== null)
    if (parts.get(row.channelId) && row.contentId && shown.sees(row)) views.push(viewOf(row))
  }
  return {
    artefacts: views.filter(v => v.state === 'shown' || v.state === 'removed').sort(byLastUpdated),
    recentlyDeleted: views.filter(v => v.state === 'deleted').sort(byLastUpdated),
  }
}

/** One artefact, for its card and its full-screen view; 404 to anyone who may not see it. */
export const getArtefact = async (args: { artefactId: string }, context: Ctx): Promise<ArtefactView & { mayChange: boolean }> => {
  const { row, mayPost } = await artefactFor(args?.artefactId, userOf(context))
  if (!row.contentId) throw new HttpError(404, 'Artefact not found')
  return { ...viewOf(row), mayChange: mayPost }
}

export type ProjectArtefact = ArtefactView & { conversationTitle: string | null; taskId: string | null }

/**
 * A project's Artefacts tool (adr-0201; artefacts spec section 6): the artefacts of the conversations homed in the
 * project, its tasks' conversations included, that the person can read, each naming its conversation.
 */
export const getProjectArtefacts = async (args: { projectId: string }, context: Ctx): Promise<{ artefacts: ProjectArtefact[] }> => {
  const userId = userOf(context)
  if (typeof args?.projectId !== 'string' || (await projectStanding(args.projectId, userId)) === 'none') throw new HttpError(404, 'Project not found')
  const rows = await prisma.conversationArtefact.findMany({
    where: { deletedAt: null, contentId: { not: null }, conversation: { projectId: args.projectId, home: { in: ['PROJECT', 'TASK'] } } },
    select: { ...ARTEFACT_SELECT, conversation: { select: { title: true, taskId: true } } },
  })
  const seen = new Map<string, boolean>()
  const out: ProjectArtefact[] = []
  for (const { conversation, ...row } of rows) {
    const key = `${row.conversationId}/${row.channelId ?? ''}`
    if (!seen.has(key)) seen.set(key, (await seesPart(row, userId)) !== null)
    if (seen.get(key) && (await maySeeRecord(row.conversationId, row, userId))) out.push({ ...viewOf(row), conversationTitle: conversation.title, taskId: conversation.taskId })
  }
  return { artefacts: out.sort(byLastUpdated) }
}

export type OpenArtefactArgs = { artefactId: string; path?: string; purpose?: TicketPurpose }

/** A ticket for the artefact (opened on its entry), or for one of its files (a download, or *Files (n)*). */
export const openArtefact = async (args: OpenArtefactArgs, context: Ctx): Promise<ArtefactOpenAnswer> => {
  const userId = userOf(context)
  const { row } = await artefactFor(args?.artefactId, userId)
  const purpose: TicketPurpose = args.purpose === 'download' ? 'download' : 'preview'
  const path = typeof args.path === 'string' ? args.path : undefined
  return openArtefactFor(row, userId, { path, purpose })
}

export const deleteArtefact = async (args: { artefactId: string }, context: Ctx): Promise<void> => {
  const userId = userOf(context)
  const row = await artefactToChange(args?.artefactId, userId)
  if (row.deletedAt || row.removedAt) return
  const at = new Date()
  await prisma.conversationArtefact.updateMany({ where: { id: row.id, deletedAt: null }, data: { deletedAt: at, deletedById: userId } })
  emitArtefactChange(row.conversationId, row.id, 'deleted', at)
}

export const restoreArtefact = async (args: { artefactId: string }, context: Ctx): Promise<void> => {
  const row = await artefactToChange(args?.artefactId, userOf(context))
  if (!row.deletedAt) return
  if (row.removedAt) throw new HttpError(409, "This artefact's files were removed, so it can't be restored. Nothing was changed.")
  const at = new Date()
  // Only while the daily job has not taken it: a row it is removing stays deleted.
  const done = await prisma.conversationArtefact.updateMany({ where: { id: row.id, deletedAt: { not: null }, removedAt: null }, data: { deletedAt: null, deletedById: null } })
  if (done.count === 1) emitArtefactChange(row.conversationId, row.id, 'restored', at)
}

/** The parts of a place's `container/` a person copies into: its Files, a workspace, a task's folder; never another
 *  member's folder or a branch's copy. */
const PERSON_COPY_ROOTS: ReadonlySet<string> = new Set(['files', 'workspaces', 'tasks'])

export type CopyArtefactArgs = { artefactId: string; place: { type: 'project' | 'user'; id: string }; folder: string }

/**
 * Copy to… (section 8, R3): the artefact's published files into a new folder, named after its title, inside the folder
 * the person chose, as ordinary files, into the artefact's one source place, or, with none, any place the person may
 * write. A taken folder name gets a number; nothing is merged or replaced. Answers the folder made.
 */
export const copyArtefactTo = async (args: CopyArtefactArgs, context: Ctx): Promise<{ folder: string; files: { path: string; as: string }[] }> => {
  const userId = userOf(context)
  const { row } = await artefactFor(args?.artefactId, userId)
  if (row.deletedAt || row.removedAt || !row.contentId) throw new HttpError(409, 'This artefact cannot be copied now. Nothing was copied.')
  const place = args.place
  const folder = typeof args.folder === 'string' ? args.folder.trim().replace(/\/+$/, '') : ''
  if (!folder || copyInPathProblem(folder) || !PERSON_COPY_ROOTS.has(folder.split('/')[0])) {
    throw new HttpError(400, "Choose a folder in the place's Files, a workspace or a task. Nothing was copied.")
  }
  if (!place || (place.type !== 'project' && place.type !== 'user') || typeof place.id !== 'string') throw new HttpError(400, 'Choose a place. Nothing was copied.')
  const mayWrite = place.type === 'user' ? place.id === userId : (await projectStanding(place.id, userId)) === 'works'
  if (!mayWrite) throw new HttpError(403, "You can't add files to that place. Nothing was copied.")
  const target = place.type === 'user' ? personPlace(place.id) : projectPlace(place.id)
  if (!personMayCopyInto(target, row)) {
    throw new HttpError(403, 'This came from another place; copy it there, or share it first. Nothing was copied.')
  }
  const files = await readPublished(conversationContentStore, row.conversationId, row.contentId, filesOf(row.files))
  if (!files) throw new HttpError(409, "This artefact's files are missing. Nothing was copied.")
  const loc = { ownerType: place.type, ownerId: place.id, workspaceId: null, taskId: null } as const
  const siteId = await resolveStorageSite(loc)
  let placed
  try {
    placed = await placeOnSite(siteId, { artefactId: row.id, into: { kind: 'folder', ownerType: place.type, ownerId: place.id, to: folder, inFolderNamed: artefactCopyFolderName(row.title) } }, files)
  } catch (err) {
    if (isUnknownMethod(err)) throw new HttpError(409, "This place's Execution Site must be upgraded first. Nothing was copied.")
    throw err
  }
  if (!placed.ok) throw new HttpError(409, `${placeRefusalWords(placed)} Nothing was copied.`)
  return { folder: placed.folder, files: placed.files }
}
