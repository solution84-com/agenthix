/**
 * A person's acts on a project's own artefacts and on the status updates (access.ts decides who): the lists, opening
 * one (a ticket), deleting and restoring, and Copy to… Project artefacts, which leaves the original where it is.
 */
import { HttpError, prisma } from 'wasp/server'
import type { TicketPurpose } from '@agenthix/core'
import { artefactFor } from '../artefacts/access'
import { conversationContentStore, filesOf, readPublished } from '../artefacts/content'
import { PublishRefused } from '../artefacts/publish'
import { personMayCopyInto } from '../artefacts/scope'
import type { ArtefactOpenAnswer } from '../artefacts/tickets'
import { CLOSED_REFUSAL } from '../projects/closedProject'
import { isSpaceProject } from '../projects/personalProject'
import { projectPlace } from '../conversations/sourcePlaces'
import { placeArtefactFor, placeArtefactToChange, standingAt } from './access'
import type { ArtefactOwner } from './holder'
import { publishToPlace } from './publish'
import { findStatusUpdate, lastUpdatedFirst, PLACE_ARTEFACT_SELECT, viewsOf, type PlaceArtefactRow, type PlaceArtefactView } from './rows'
import { openPlaceArtefactFor } from './tickets'

type Ctx = { user?: { id: string } | null }

function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

export type OneArtefact = PlaceArtefactView & { projectId: string | null; isStatus: boolean; mayChange: boolean; hashes: Record<string, string> }

async function oneOf(row: PlaceArtefactRow, userId: string, mayChange: boolean): Promise<OneArtefact> {
  const [view] = await viewsOf([row], userId)
  return { ...(view as PlaceArtefactView), projectId: row.projectId, isStatus: row.statusOf !== null, mayChange, hashes: Object.fromEntries(filesOf(row.files).map(f => [f.path, f.sha256])) }
}

export type PlaceArtefacts = { artefacts: PlaceArtefactView[]; recentlyDeleted: PlaceArtefactView[]; mayChange: boolean }

/** A project's own artefacts, last updated first, and those deleted in the last 30 days. Its status update is apart. */
export const getPlaceArtefacts = async (args: { projectId: string }, context: Ctx): Promise<PlaceArtefacts> => {
  const userId = userOf(context)
  const standing = typeof args?.projectId === 'string' ? await standingAt({ kind: 'project', id: args.projectId }, userId) : 'none'
  if (standing === 'none') throw new HttpError(404, 'Project not found')
  const rows = await prisma.placeArtefact.findMany({
    where: { projectId: args.projectId, statusOf: null, removedAt: null }, orderBy: lastUpdatedFirst, select: PLACE_ARTEFACT_SELECT,
  })
  const views = await viewsOf(rows, userId)
  return { artefacts: views.filter(v => v.state === 'shown'), recentlyDeleted: views.filter(v => v.state === 'deleted'), mayChange: standing === 'works' }
}

export const getPlaceArtefact = async (args: { artefactId: string }, context: Ctx): Promise<OneArtefact> => {
  const userId = userOf(context)
  const { row, mayChange } = await placeArtefactFor(args?.artefactId, userId)
  return oneOf(row, userId, mayChange)
}

/** A project's status update, or, with no project, the person's own; `status` is null until one is written. */
export const getStatusUpdate = async (args: { projectId?: string }, context: Ctx): Promise<{ status: OneArtefact | null; mayChange: boolean }> => {
  const userId = userOf(context)
  const owner: ArtefactOwner = typeof args?.projectId === 'string' ? { kind: 'project', id: args.projectId } : { kind: 'person', id: userId }
  const standing = await standingAt(owner, userId)
  if (standing === 'none') throw new HttpError(404, 'Project not found')
  const mayChange = standing === 'works'
  const row = await findStatusUpdate(owner)
  return { status: row && !row.removedAt ? await oneOf(row, userId, mayChange) : null, mayChange }
}

export const openPlaceArtefact = async (
  args: { artefactId: string; path?: string; purpose?: TicketPurpose }, context: Ctx,
): Promise<ArtefactOpenAnswer> => {
  const userId = userOf(context)
  const { row } = await placeArtefactFor(args?.artefactId, userId)
  return openPlaceArtefactFor(row, userId, {
    path: typeof args.path === 'string' ? args.path : undefined, purpose: args.purpose === 'download' ? 'download' : 'preview',
  })
}

export const deletePlaceArtefact = async (args: { artefactId: string }, context: Ctx): Promise<void> => {
  const userId = userOf(context)
  const row = await placeArtefactToChange(args?.artefactId, userId)
  await prisma.placeArtefact.updateMany({ where: { id: row.id, deletedAt: null }, data: { deletedAt: new Date(), deletedById: userId } })
}

export const restorePlaceArtefact = async (args: { artefactId: string }, context: Ctx): Promise<void> => {
  const row = await placeArtefactToChange(args?.artefactId, userOf(context))
  if (!row.deletedAt) return
  // Only while the daily job has not taken it: one it is removing stays deleted.
  const done = await prisma.placeArtefact.updateMany({ where: { id: row.id, removedAt: null }, data: { deletedAt: null, deletedById: null } })
  if (done.count === 0) throw new HttpError(409, "This artefact's files were removed, so it can't be restored. Nothing was changed.")
}

/**
 * Copy to… Project artefacts: a conversation's artefact as a new one of the project's, for everyone who works in it.
 * Held to the rule for any copy (artefacts/scope.ts): made from a project's work, it goes only into that project.
 */
export const copyArtefactToProject = async (args: { artefactId: string; projectId: string }, context: Ctx): Promise<{ artefactId: string }> => {
  const userId = userOf(context)
  const { row } = await artefactFor(args?.artefactId, userId)
  if (row.deletedAt || row.removedAt || !row.contentId) throw new HttpError(409, 'This artefact cannot be copied now. Nothing was copied.')
  const owner: ArtefactOwner = { kind: 'project', id: typeof args.projectId === 'string' ? args.projectId : '' }
  const standing = owner.id ? await standingAt(owner, userId) : 'none'
  if (standing === 'reads') throw new HttpError(403, `${CLOSED_REFUSAL} Nothing was copied.`)
  if (standing !== 'works') throw new HttpError(403, "You can't add artefacts to that project. Nothing was copied.")
  if (await isSpaceProject(owner.id)) throw new HttpError(400, 'Your space keeps no artefacts of its own. Copy it into Files instead. Nothing was copied.')
  if (!personMayCopyInto(projectPlace(owner.id), row)) {
    throw new HttpError(403, 'This came from another place; copy it there, or share it first. Nothing was copied.')
  }
  const files = await readPublished(conversationContentStore, row.conversationId, row.contentId, filesOf(row.files))
  if (!files) throw new HttpError(409, "This artefact's files are missing. Nothing was copied.")
  try {
    return { artefactId: (await publishToPlace({ owner, by: { userId }, title: row.title, entry: row.entry, files })).id }
  } catch (err) {
    if (err instanceof PublishRefused) throw new HttpError(409, err.message)
    throw err
  }
}
