/**
 * `shareConversationFile`, kept for clients before 1.4 (the mobile app's contract): the file is kept as an attachment
 * of the conversation in hq's conversation store (attachments/addingDeps.ts), no longer in the place's files.
 * @deprecated since 1.4; stops working in 3.0. The message box streams to `ATTACHMENT_UPLOAD_PATH` instead.
 */
import { HttpError } from 'wasp/server'
import type { ShareConversationFileArgs, ShareConversationFileResult } from '@agenthix/core'
import { shareAsAttachment } from '../attachments/addingDeps'

type Ctx = { user?: { id: string } | null }

export const shareConversationFile = async (args: ShareConversationFileArgs, context: Ctx): Promise<ShareConversationFileResult> => {
  if (!context.user) throw new HttpError(401)
  return shareAsAttachment(args, context.user.id)
}
