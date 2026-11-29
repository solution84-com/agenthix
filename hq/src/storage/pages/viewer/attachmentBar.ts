/**
 * What an attachment's full-screen view adds to the file's bar (attachments spec, *Screens*, *The file viewer on an
 * attachment*): who added it and when, and in ⋯ Copy to <place>… and Message <agent>…. Download is the bar's own button
 * (in ⋯ on a phone), and Open is the view itself. Read inside the conversation's `AttachmentToolsProvider`.
 */
import { getConversationAttachments, useQuery } from 'wasp/client/operations'
import type { AttachmentView } from '@agenthix/core'
import type { ConversationView } from '../../../shared/conversations/protocol'
import { useAttachmentTools } from '../../../conversations/components/attachmentToolsContext'
import { copyLabel } from '../../../conversations/components/AttachmentMenu'
import { addedWords } from '../../../conversations/components/PhotosAndFiles'

export type AttachmentBarMenu = {
  onCopy?: { label: string; hint: string; onPick: () => void }
  onMessage?: { label: string; onPick: () => void }
}

export function useAttachmentBar(target: { kind: string; conversationId?: string; id?: string; name?: string }, conversation: ConversationView | undefined, me: string | null, onMessage: () => void): { added?: string; menu: AttachmentBarMenu } {
  const attachment = target.kind === 'attachment' && target.conversationId && target.id ? { conversationId: target.conversationId, id: target.id, name: target.name ?? '' } : null
  const tools = useAttachmentTools()
  // The same read as the conversation's Photos and files: only what this person may see.
  const { data } = useQuery(getConversationAttachments, { conversationId: attachment?.conversationId ?? '' }, { enabled: !!attachment })
  if (!attachment) return { menu: {} }
  const view = (data as AttachmentView[] | undefined)?.find(a => a.id === attachment.id)
  const copy = tools && tools.places.length > 0 ? copyLabel(tools.places) : null
  const agent = conversation?.agent ?? null
  return {
    added: view ? addedWords(view, conversation?.people ?? [], me) : undefined,
    menu: {
      ...(copy && tools ? { onCopy: { ...copy, onPick: () => tools.copy({ id: attachment.id, name: attachment.name }) } } : {}),
      ...(agent ? { onMessage: { label: `Message ${agent.name}…`, onPick: onMessage } } : {}),
    },
  }
}
