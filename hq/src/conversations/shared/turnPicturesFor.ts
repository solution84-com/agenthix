/**
 * A turn's pictures, wired to hq's conversation store and to the record (coordinator/turnPictures.ts). Each is read by
 * its attachment's record: this conversation's, of the main conversation (a turn today reads the main conversation
 * only), live and not removed; its bytes are checked again by turnPictures before the model is given them. A
 * comment on an image's area that the messages carried gets a picture cut by its file's site, for the part the turn
 * answers in (`comments/areaPictures.ts`).
 */
import { modelTakesImages, type AiProviderVendor } from '@agenthix/core'
import { prisma } from 'wasp/server'
import type { ResolvedAccess } from '../contract'
import type { TurnConversation } from '../coordinator/claim'
import type { PartFilter } from '../members/parts'
import { commentAreasOf } from '../../comments/areaPictures'
import { turnPictures, type TurnPictures } from '../coordinator/turnPictures'
import { conversationEvents } from '../coordinator/events'
import { markUnseenBy } from '../store/messages'
import { modelLabel } from '../../routing/modelKeys'
import { readConversationFile } from '../../storage/conversationStore'
import { Logger } from '../../server/utils/logger'

const logger = new Logger('ConversationPictures')

export type AttachmentBytesDeps = {
  row(conversationId: string, id: string): Promise<{ name: string; sourcePlace: string | null; messageId: string | null; deletedAt: Date | null; removedAt: Date | null } | null>
  read(conversationId: string, id: string, name: string): Promise<Uint8Array | null>
}

const storeDeps: AttachmentBytesDeps = {
  row: (conversationId, id) => prisma.conversationAttachment.findFirst({
    where: { id, conversationId }, select: { name: true, sourcePlace: true, messageId: true, deletedAt: true, removedAt: true },
  }),
  read: (conversationId, id, name) => readConversationFile({ conversationId, kind: 'attachment', itemId: id }, name),
}

/** A main-conversation turn's picture: only a sent, live attachment of this conversation with no source place. */
export async function attachmentBytes(conversationId: string, id: string | undefined, deps: AttachmentBytesDeps = storeDeps): Promise<Uint8Array> {
  if (!id) throw new Error('the message names no attachment')
  const row = await deps.row(conversationId, id)
  if (!row || row.messageId === null || row.sourcePlace !== null || row.deletedAt || row.removedAt) throw new Error('no live attachment')
  const bytes = await deps.read(conversationId, id, row.name)
  if (!bytes) throw new Error("the attachment's file is not in the store")
  return bytes
}

export function picturesFor(conversation: TurnConversation, access: ResolvedAccess, inputIds: readonly string[], part?: PartFilter): TurnPictures {
  return turnPictures({
    takes: modelTakesImages(access.provider, access.model),
    modelLabel: modelLabel(access.provider as AiProviderVendor, access.model),
    inputIds,
    source: {
      read: (_name, attachmentId) => attachmentBytes(conversation.id, attachmentId),
      commentAreas: () => commentAreasOf(conversation.id, inputIds, part),
      async unseen(ids, label) {
        for (const id of ids) {
          const view = await markUnseenBy(id, label)
          if (view) conversationEvents.message(conversation.id, view)
        }
      },
      log: line => logger.warn(line),
    },
  })
}
