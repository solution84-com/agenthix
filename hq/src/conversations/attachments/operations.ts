/** The attachments' Wasp operations, wired (reading.ts). */
import { HttpError, prisma } from 'wasp/server'
import type {
  AttachmentView, FileOpenAnswer, GetAttachmentLinkArgs, GetAttachmentLinkResult, GetConversationAttachmentsArgs,
} from '@agenthix/core'
import { requireConversationReader } from '../readingRule'
import { conversationTicketDeps, issueConversationFileTicket } from '../../relays/conversationTickets'
import { connectedHqRelay } from '../../server/files/uploadLinkDeps'
import { attachmentIsLive, attachmentLinkWith, conversationAttachmentsWith, openAttachmentWith, type LinkDeps } from './reading'
import { hqMachineName } from '../../sites/defaultSite'
import { displayRelayName } from '../../shared/siteName'
import { attachmentRowsOf, mayReadPlaceValue } from './records'

type Ctx = { user?: { id: string } | null }

/** Core declares some of these shapes as interfaces, which Wasp's serializable check does not accept. */
type Plain<T> = T extends object ? { [K in keyof T]: Plain<T[K]> } : T

export const linkDeps: LinkDeps = {
  requireReader: async (conversationId, userId) => { await requireConversationReader(conversationId, userId) },
  rows: attachmentRowsOf,
  mayReadPlace: mayReadPlaceValue,
  hqRelay: connectedHqRelay,
  sign: (ref, person, download, relayId) => {
    const deps = conversationTicketDeps(async r => attachmentIsLive(await prisma.conversationAttachment.findFirst({
      where: { id: r.item, conversationId: r.conversation }, select: { messageId: true, deletedAt: true, removedAt: true },
    })))
    // The relay whose address the link names, and only while it is also the one in service.
    const inService = deps.hqRelayId
    return issueConversationFileTicket(
      { ref, person, purpose: download ? 'download' : 'preview' },
      { ...deps, hqRelayId: async () => ((await inService()) === relayId ? relayId : null) },
    )
  },
}

export const getConversationAttachments = async (args: GetConversationAttachmentsArgs, context: Ctx): Promise<AttachmentView[]> => {
  if (!context.user) throw new HttpError(401)
  return conversationAttachmentsWith(args, context.user.id, linkDeps)
}

export const getAttachmentLink = async (args: GetAttachmentLinkArgs, context: Ctx): Promise<GetAttachmentLinkResult> => {
  if (!context.user) throw new HttpError(401)
  return attachmentLinkWith(args, context.user.id, linkDeps)
}

/** Opening an attachment in the file viewer, as `openFile` opens a place's file. An action: it signs tickets. */
export const openConversationAttachment = async (args: { conversationId: string; attachmentId: string }, context: Ctx): Promise<Plain<FileOpenAnswer>> => {
  if (!context.user) throw new HttpError(401)
  return openAttachmentWith(args, context.user.id, { ...linkDeps, hqRelayName: () => displayRelayName({ name: hqMachineName(), isHq: true }) })
}
