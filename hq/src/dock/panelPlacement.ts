import type { PanelPlacement } from '../conversations/components/ConversationMenu'
import { useDock } from './DockContext'

/**
 * The conversation header's ⤢ (polish round 1, G4): where the conversation is in the chat panel, it maximises it as the
 * content area, and ⤡ puts it back beside the page. Undefined elsewhere (a page with no panel, and a phone, where the
 * panel is already the whole screen).
 */
export function usePanelPlacement(): PanelPlacement | undefined {
  const dock = useDock()
  if (!dock || dock.width === 'narrow') return undefined
  const over = dock.position === 'expanded'
  return {
    over,
    refused: null,
    onToggle: over ? dock.restore : dock.maximise,
  }
}
