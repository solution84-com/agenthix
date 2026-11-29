/**
 * What a conversation's photos and files offer beyond opening (attachments spec sections 5 and 7): the places Copy to…
 * may copy into, Copy to… itself, and Download. Outside a conversation a photo or file only opens (the context is
 * null). Provided once per conversation by `AttachmentToolsProvider`, read by the message's photos and
 * files and the Photos and files list.
 */
import { createContext, useContext } from 'react'

/** A place a photo or file can be copied into: the person may work there. */
export type CopyPlace = { ownerType: 'project' | 'user'; ownerId: string; name: string }

export type ShownAttachment = { id: string; name: string }

export type AttachmentTools = {
  conversationId: string
  /** The places Copy to… offers, the conversation's own first; empty when there is none, and the item is absent. */
  places: CopyPlace[]
  /** Opens Copy to…: a press inside its own dialog, so a failed copy is said there (handler 1). */
  copy: (attachment: ShownAttachment) => void
  download: (attachment: ShownAttachment, failures: 'thread' | 'dialog') => void
}

export const AttachmentToolsContext = createContext<AttachmentTools | null>(null)

export function useAttachmentTools(): AttachmentTools | null {
  return useContext(AttachmentToolsContext)
}
