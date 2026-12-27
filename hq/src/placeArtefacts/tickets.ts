/**
 * Opening a place's artefact (adr-0201's ticket, for a record that is no conversation's): the same folder or one-file
 * ticket, signed only while the record names exactly that set. Who may see it is checked before (access.ts).
 */
import { prisma } from 'wasp/server'
import type { ConversationFileRef, TicketPurpose } from '@agenthix/core'
import { conversationTicketDeps } from '../relays/conversationTickets'
import { openArtefactDeps, openArtefactFor, type ArtefactOpenAnswer, type OpenArtefactDeps } from '../artefacts/tickets'
import { filesOf } from '../artefacts/content'
import { holderOf, holdersRecorded, ownerOfHolder, ownerOfRow } from './holder'
import { ownerWhere, type PlaceArtefactRow } from './rows'

export async function isLivePlaceArtefactRef(ref: ConversationFileRef): Promise<boolean> {
  const owner = ownerOfHolder(ref.conversation)
  if (!owner || ref.kind !== 'artefact') return false
  const row = await prisma.placeArtefact.findFirst({
    where: { ...ownerWhere(owner), contentId: ref.item, deletedAt: null, removedAt: null }, select: { files: true },
  })
  if (!row) return false
  return ref.path === undefined || filesOf(row.files).some(f => f.path === ref.path)
}

export const openPlaceArtefactDeps = (): OpenArtefactDeps => ({
  ...openArtefactDeps(),
  ticketDeps: {
    ...conversationTicketDeps(isLivePlaceArtefactRef),
    conversationExists: async folder => (await holdersRecorded([folder])).has(folder),
  },
})

export function openPlaceArtefactFor(
  row: PlaceArtefactRow, userId: string, req: { path?: string; purpose: TicketPurpose }, deps: OpenArtefactDeps = openPlaceArtefactDeps(),
): Promise<ArtefactOpenAnswer> {
  return openArtefactFor({ ...row, conversationId: holderOf(ownerOfRow(row)) }, userId, req, deps)
}
