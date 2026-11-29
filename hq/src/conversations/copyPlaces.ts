/**
 * Where *Copy to…* may copy, for one person in one conversation (the unit's rule R3; collaboration, section 5): the
 * projects the conversation is homed in or has worked in that this person may work in now (Member or Admin, never a
 * Viewer), a place it worked in only if they may see some of that work, the home first, then their own space.
 * Someone else's own space is never offered. It replaces the reading of the deprecated `getConversationPlaces` for
 * this. Each item narrows it again by its own source place, and the copy itself checks again; this read only says
 * what to offer.
 */
import { HttpError, prisma } from 'wasp/server'
import type { CopyPlaceOffer, CopyPlacesResult, GetCopyPlacesArgs } from '@agenthix/core'
import { requireConversationReader } from './readingRule'
import { placesAlreadyUsed } from './placesUsed'
import { parsePlace, projectPlace } from './sourcePlaces'
import { workedInFor } from './inbox/projectConversations'
import { mayWorkInProject } from '../projects/membership'

type Ctx = { user?: { id: string } | null }

export interface CopyPlacesDeps {
  used(conversationId: string): Promise<string[]>
  mayWork(projectId: string, userId: string): Promise<boolean>
  /** Whether this person may see a record of the conversation sourced from the place: a place is named only by that. */
  seen(conversationId: string, place: string, userId: string): Promise<boolean>
  /** Project names, by id; a project's own space reads as the person's space and is not one of these. */
  projects(ids: string[]): Promise<Map<string, { name: string; personalSpace: boolean }>>
}

/** The offer from what is known: `home` is the home's project, when it has one. */
export async function copyPlacesFor(
  conversationId: string, home: string | null, userId: string, deps: CopyPlacesDeps = liveDeps,
): Promise<CopyPlaceOffer[]> {
  const ids: string[] = home ? [home] : []
  for (const value of await deps.used(conversationId)) {
    const place = parsePlace(value)
    if (place?.kind === 'project' && !ids.includes(place.id)) ids.push(place.id)
  }
  const named = await deps.projects(ids)
  const offers: CopyPlaceOffer[] = []
  for (const id of ids) {
    const project = named.get(id)
    if (!project || project.personalSpace) continue
    if (!(await deps.mayWork(id, userId))) continue
    // A place the conversation worked in is offered only if the person may see some of that work.
    if (id !== home && !(await deps.seen(conversationId, projectPlace(id), userId))) continue
    offers.push({ ownerType: 'project', ownerId: id, name: project.name })
  }
  offers.push({ ownerType: 'user', ownerId: userId, name: 'Your space' })
  return offers
}

const liveDeps: CopyPlacesDeps = {
  used: placesAlreadyUsed,
  mayWork: mayWorkInProject,
  seen: async (conversationId, place, userId) => (await workedInFor(place, userId)).includes(conversationId),
  async projects(ids) {
    const rows = await prisma.project.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, personalSpace: true } })
    return new Map(rows.map(r => [r.id, { name: r.name, personalSpace: r.personalSpace }]))
  },
}

export const getCopyPlaces = async (args: GetCopyPlacesArgs, context: Ctx): Promise<CopyPlacesResult> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const ref = await requireConversationReader(args?.conversationId, userId)
  const home = ref.home === 'PERSON' ? null : ref.projectId
  return { places: await copyPlacesFor(ref.id, home, userId) }
}
