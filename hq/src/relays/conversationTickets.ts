/**
 * A ticket for a conversation's file or one item's folder (adr-0200, storage spec section 4), served by hq's relay
 * from hq's conversation store. The ticket carries the key for exactly what it names, sealed with a key derived from
 * `HQ_RELAY_SECRET`, which only hq-server and hq's relay hold, so the browser the link passes through reads none of
 * it (core's `sealed-files`).
 *
 * **The record is the truth** (security rule 7): no ticket without the conversation's row, and without the item's
 * live record, which the caller's `isLive` checks. Nothing in the product signs one yet: the artefact and attachment
 * records that give `isLive` come with their features. Who may read the file is decided before this is called, from
 * the record, as for the conversation's messages.
 */
import { prisma } from 'wasp/server'
import type { ConversationFileRef, TicketPurpose } from '@agenthix/core'
import { sealTicketKey } from '@agenthix/core/sealed-files'
import { ticketScopeOf, type ConversationItem, type TicketScope } from '../storage/conversationStore'
import { issueFileTicket } from './fileTickets'
import { hqRelaySecret } from './hqRelay'
import type { SignedRelayToken } from './relayTokens'

export type ConversationTicketRequest = { ref: ConversationFileRef; person: string; purpose: TicketPurpose }

export type ConversationTicketDeps = {
  /** Whether the item has a live record: not deleted, not in Recently deleted, not removed by retention. */
  isLive(ref: ConversationFileRef): Promise<boolean>
  conversationExists(conversationId: string): Promise<boolean>
  /** hq's own relay, the only one that serves this space; null when it is not in service. */
  hqRelayId(): Promise<string | null>
  secret(): string | null
  scope(item: ConversationItem, filePath?: string): Promise<TicketScope | null>
  issue: typeof issueFileTicket
}

export class ConversationTicketRefused extends Error {
  constructor(readonly reason: 'no-record' | 'not-found' | 'no-relay') {
    super(reason === 'no-relay' ? "HQ's relay is not in service, so this file can't be opened." : 'This file is not there.')
  }
}

export const conversationTicketDeps = (isLive: ConversationTicketDeps['isLive']): ConversationTicketDeps => ({
  isLive,
  conversationExists: async id => (await prisma.conversation.count({ where: { id } })) > 0,
  hqRelayId: async () => (await prisma.relay.findFirst({ where: { isHq: true, state: 'ON' }, select: { id: true } }))?.id ?? null,
  secret: () => hqRelaySecret(),
  scope: ticketScopeOf,
  issue: issueFileTicket,
})

export async function issueConversationFileTicket(req: ConversationTicketRequest, deps: ConversationTicketDeps): Promise<SignedRelayToken> {
  const { ref } = req
  if (!(await deps.conversationExists(ref.conversation)) || !(await deps.isLive(ref))) throw new ConversationTicketRefused('no-record')
  const relay = await deps.hqRelayId()
  const secret = deps.secret()
  if (!relay || !secret) throw new ConversationTicketRefused('no-relay')
  const scope = await deps.scope({ conversationId: ref.conversation, kind: ref.kind, itemId: ref.item }, ref.path)
  if (!scope) throw new ConversationTicketRefused('not-found')
  const named = { conversation: ref.conversation, kind: ref.kind, item: ref.item, ...(ref.path ? { path: ref.path } : {}) }
  const key = await sealTicketKey(secret, scope.key, { ...named, relay, person: req.person, version: scope.version })
  scope.key.fill(0)
  return deps.issue({
    space: 'conversation', ...named, key, purpose: req.purpose, version: scope.version, person: req.person, relay,
  })
}
