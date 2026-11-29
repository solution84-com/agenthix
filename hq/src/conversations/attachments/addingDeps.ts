/**
 * Adding an attachment, wired (adding.ts): the streamed route the message box uses (`ATTACHMENT_UPLOAD_PATH`), and
 * the deprecated `shareConversationFile`, which a client before 1.4 still sends a data URL to. Both keep the file in
 * hq's conversation store, never in the place's files.
 */
import type { Request, Response } from 'express'
import { HttpError } from 'wasp/server'
import {
  SHARED_FILE_MAX_BYTES, type AttachmentView, type ShareConversationFileArgs, type ShareConversationFileResult,
} from '@agenthix/core'
import { removeConversationItems, writeConversationFile } from '../../storage/conversationStore'
import { requireConversationSpeaker } from '../readingRule'
import { answerUpload, queryText } from '../../server/files/uploadRoutes'
import { NOTHING_ADDED, TOO_LARGE, addAttachmentWith, randomIdPart, type AddAttachmentDeps } from './adding'
import { recordAttachment, requireChannelReader, unsentCount } from './records'

export const addAttachmentDeps: AddAttachmentDeps = {
  requireSpeaker: async (conversationId, userId) => { await requireConversationSpeaker(conversationId, userId) },
  requireChannelReader,
  unsentCount,
  write: async (item, name, bytes) => { await writeConversationFile(item, name, bytes) },
  remove: async item => { await removeConversationItems([item], []) },
  record: recordAttachment,
  now: () => new Date(),
  random: randomIdPart,
}

type ApiContext = { user?: { id: string } | null }

/** `POST ATTACHMENT_UPLOAD_PATH?conversationId=…&name=…[&channel=…]`, the file as the body. */
export async function uploadAttachmentApi(req: Request, res: Response, context: ApiContext): Promise<void> {
  await answerUpload(req, res, context.user?.id, { cap: SHARED_FILE_MAX_BYTES, tooLarge: TOO_LARGE, nothing: NOTHING_ADDED },
    (bytes, userId) => addAttachmentWith({
      conversationId: queryText(req, 'conversationId'), channel: queryText(req, 'channel'), name: queryText(req, 'name'), bytes,
    }, userId, addAttachmentDeps))
}

const MAX_DATA_URL_CHARS = Math.ceil(SHARED_FILE_MAX_BYTES / 3) * 4 + 200

function bytesOf(dataUrl: unknown): Buffer {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_DATA_URL_CHARS) throw new HttpError(400, TOO_LARGE)
  const match = /^data:[^,;]*(?:;[^,;]*)*;base64,([A-Za-z0-9+/]*={0,2})$/.exec(dataUrl)
  if (!match) throw new HttpError(400, `HQ couldn't read the file that was sent. Add it again. ${NOTHING_ADDED}`)
  return Buffer.from(match[1], 'base64')
}

/**
 * `shareConversationFile`, for a client before 1.4: the file as a data URL, kept as an attachment of the conversation.
 * The answer is the earlier shape; the message that follows names it by this name in `shared` (admission.ts).
 */
export async function shareAsAttachment(args: ShareConversationFileArgs, userId: string, deps: AddAttachmentDeps = addAttachmentDeps): Promise<ShareConversationFileResult> {
  const view: AttachmentView = await addAttachmentWith({ conversationId: args?.conversationId, name: args?.name, bytes: bytesOf(args?.dataUrl) }, userId, deps)
  return { name: view.name, kind: view.kind, mime: view.type, size: view.size }
}
