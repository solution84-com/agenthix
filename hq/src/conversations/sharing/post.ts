/**
 * The one way a share is written (sharing/operations.ts for a channel's message; memory/memoryNote.ts for *Use it
 * here*): the person's own message of the main conversation, under their name, with no source place, carrying only
 * the words and where they came from. It is **not a request**: the words are an agent's or a memory's, and must not
 * act on the person's authority (an `@handle` in them is no mention). It is written taken, as a people-only
 * conversation's messages are (members/leadTurns.ts), so no turn answers it; every later turn reads it.
 *
 * The caller holds the conversation's row lock and has checked the person may speak; a repeat of the client id is the
 * message already written.
 */
import type { Prisma } from '@prisma/client'
import type { SharedFrom } from '@agenthix/core'
import { appendMessageIn } from '../store/messages'

/** `artefactId`: the snapshot an artefact's share made (artefactOperations.ts); its `text` is the artefact's title. */
export type SharePost = { conversationId: string; userId: string; clientMessageId: string; text: string; from: SharedFrom; artefactId?: string }

export function postShareIn(tx: Prisma.TransactionClient, post: SharePost): ReturnType<typeof appendMessageIn> {
  return appendMessageIn(tx, {
    conversationId: post.conversationId,
    role: 'PERSON',
    kind: 'TEXT',
    body: { text: post.text, sharedFrom: post.from, ...(post.artefactId ? { sharedArtefact: post.artefactId } : {}) },
    authorId: post.userId,
    clientMessageId: post.clientMessageId,
    queueState: 'TAKEN',
    channelId: null,
  })
}
