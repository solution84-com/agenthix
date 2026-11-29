import type { ConversationPartView } from '@agenthix/core'

/**
 * The place a photo or file is added in, for the part the message goes to: hq keeps it there, and refuses a message
 * carrying one added in another part. None for the main conversation. A Private part not yet opened has none to be
 * added in, so hq refuses the file and says so in the tray.
 */
export function uploadPlace(part: ConversationPartView | null, myId: string | null): string | null {
  if (!part || part.kind === 'main') return null
  if (part.kind === 'place') return part.place
  return myId ? `person:${myId}` : null
}
