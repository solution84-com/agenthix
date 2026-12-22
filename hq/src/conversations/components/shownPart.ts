import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { splitShownParts, type ShownPart } from '../../shared/conversations/shownParts'

/** The part a card opened, read from the reply as it stands now: still streaming, or in the record. */
export function shownPartOf(
  opened: { key: string; index: number },
  stream: { turnId: string; text: string } | null,
  messages: ConversationMessageView[],
): ShownPart | null {
  const record = messages.find((m) => m.turnId === opened.key || m.id === opened.key)
  const text = stream?.turnId === opened.key ? stream.text : record?.kind === 'TEXT' ? record.body.text : ''
  const parts = splitShownParts(text).flatMap((s) => (s.kind === 'shown' ? [s.part] : []))
  return parts[opened.index] ?? null
}
