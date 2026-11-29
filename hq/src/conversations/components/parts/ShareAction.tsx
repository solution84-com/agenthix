import { useState } from 'react'
import { Share } from 'lucide-react'
import { BUTTON_GHOST, FOCUS_RING } from '@agenthix/ui/primitives'
import { useInPart } from './PartBlock'
import { ShareDialog } from './ShareDialog'
import { useParts } from './useConversationParts'

/**
 * *Share…* under a message in a block (spec section 5, *Share*): it opens the preview. Only in a block, so never for
 * the main conversation's messages, and gone with the block when the viewer loses that part.
 */
export function ShareAction({ messageId }: { messageId: string }) {
  const part = useInPart()
  const parts = useParts()
  const [open, setOpen] = useState(false)
  if (!part || !parts) return null
  return <>
    <button type="button" onClick={() => setOpen(true)}
      className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-small text-text-secondary hover:text-text-primary max-lg:h-11 ${BUTTON_GHOST} ${FOCUS_RING}`}>
      <Share size={14} aria-hidden />Share…
    </button>
    {open && (
      <ShareDialog conversationId={parts.conversationId} messageId={messageId}
        source={parts.sourceOf(messageId) ?? { who: '', at: '' }} onClose={() => setOpen(false)} />
    )}
  </>
}
