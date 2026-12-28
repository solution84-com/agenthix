/**
 * Opening an artefact (artefacts spec section 5, security rules 1, 6 and 9): hq checks the person may read it, then
 * signs a ticket for hq's relay. A multi-file page, or any artefact opened whole, gets one folder ticket for its
 * published set, under which its own files load (`<files address>/t/<ticket>/<path>`); one file gets a one-file
 * ticket (an artefact of one file that is not a page, and any download). Every ticket is recorded (`FileOpened`), short-lived and bound to the person, and none is
 * signed without a live record naming that exact set: a record deleted, removed or published again since refuses it.
 */
import { prisma } from 'wasp/server'
import {
  CONVERSATION_FILE_SPACE, fileTicketLink, isArtefactKind, needsFilesAddress, type ConversationFileRef, type TicketPurpose,
} from '@agenthix/core'
import { browserAddressOf } from '../relays/relayAddress'
import { isRelayConnected } from '../relays'
import {
  ConversationTicketRefused, conversationTicketDeps, issueConversationFileTicket,
} from '../relays/conversationTickets'
import { frameFactsOf } from './artefactWords'
import { filesOf } from './content'
import type { ArtefactRow } from './rows'

export type ArtefactOpenAnswer =
  /** `link`: the entry (or the one file asked for) under the ticket; for a folder, `base` is the folder's own link. */
  | { state: 'ready'; link: string; base: string | null; path: string; expiresAt: number }
  /**
   * An installation with no files address (a bare network address) cannot draw a page, PDF or diagram: `link` is the
   * file's download, so the screen can say why and offer it.
   */
  | { state: 'no-files-address'; link: string; base: null; path: string; expiresAt: number }
  | { state: 'deleted' }
  | { state: 'removed' }
  /** Made, never published: there is nothing to open yet. */
  | { state: 'draft' }
  /** The record says it was published, and its files are not in the store (the card says so). */
  | { state: 'missing' }
  | { state: 'no-relay' }

/** A record is live for exactly the set it names now: not deleted, not removed, not since published again. */
export async function isLiveArtefactRef(ref: ConversationFileRef): Promise<boolean> {
  if (ref.kind !== 'artefact') return false
  const row = await prisma.conversationArtefact.findFirst({
    where: { conversationId: ref.conversation, contentId: ref.item, deletedAt: null, removedAt: null },
    select: { files: true },
  })
  if (!row) return false
  return ref.path === undefined || filesOf(row.files).some(f => f.path === ref.path)
}

/** What opening needs of a record: a conversation's artefact, or a place's, whose `conversationId` is its folder in the store. */
export type OpenableArtefact = Pick<ArtefactRow, 'conversationId' | 'contentId' | 'kind' | 'entry' | 'files' | 'publishedAt' | 'deletedAt' | 'removedAt'>

export type OpenArtefactDeps = {
  issue: typeof issueConversationFileTicket
  ticketDeps: ReturnType<typeof conversationTicketDeps>
  relayAddress(): Promise<{ origin: string; door: 'files-address' | 'bare-address' } | null>
}

export const openArtefactDeps = (): OpenArtefactDeps => ({
  issue: issueConversationFileTicket,
  ticketDeps: conversationTicketDeps(isLiveArtefactRef),
  async relayAddress() {
    const relay = await prisma.relay.findFirst({ where: { isHq: true, state: 'ON' } })
    if (!relay || !isRelayConnected(relay.id)) return null
    return browserAddressOf(relay)
  },
})

/**
 * The ticket for an artefact the caller has already found the person may see. `path` absent: the whole artefact,
 * opened on its entry. `path` given with `download`: that one file, as a download.
 */
export async function openArtefactFor(
  row: OpenableArtefact, userId: string, req: { path?: string; purpose: TicketPurpose }, deps: OpenArtefactDeps = openArtefactDeps(),
): Promise<ArtefactOpenAnswer> {
  if (row.removedAt) return { state: 'removed' }
  if (row.deletedAt) return { state: 'deleted' }
  if (!row.contentId) return { state: 'draft' }
  const files = filesOf(row.files)
  const path = req.path ?? row.entry
  if (!files.some(f => f.path === path)) return { state: 'missing' }
  const address = await deps.relayAddress()
  if (!address) return { state: 'no-relay' }
  // A page always loads under a folder ticket, which hq's relay serves with the page's policy (pagePolicy.ts).
  const noFilesAddress = req.purpose === 'preview' && address.door === 'bare-address'
    && needsFilesAddress(frameFactsOf({ kind: isArtefactKind(row.kind) ? row.kind : 'other', entry: row.entry, files, updatedAt: row.publishedAt?.toISOString() ?? null }, path).kind)
  const one = noFilesAddress || req.purpose === 'download' || (files.length === 1 && row.kind !== 'page')
  const ref: ConversationFileRef = {
    space: CONVERSATION_FILE_SPACE, conversation: row.conversationId, kind: 'artefact', item: row.contentId,
    ...(one ? { path } : {}),
  }
  try {
    const ticket = await deps.issue({ ref, person: userId, purpose: noFilesAddress ? 'download' : req.purpose }, deps.ticketDeps)
    const base = fileTicketLink(address, ticket.token)
    if (noFilesAddress) return { state: 'no-files-address', link: base, base: null, path, expiresAt: ticket.expiresAt }
    if (one) return { state: 'ready', link: base, base: null, path, expiresAt: ticket.expiresAt }
    return { state: 'ready', link: `${base}/${path.split('/').map(encodeURIComponent).join('/')}`, base, path, expiresAt: ticket.expiresAt }
  } catch (err) {
    if (err instanceof ConversationTicketRefused) {
      if (err.reason === 'no-relay') return { state: 'no-relay' }
      if (err.reason === 'not-found') return { state: 'missing' }
      return { state: 'deleted' }
    }
    throw err
  }
}
