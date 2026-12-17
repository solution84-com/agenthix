import { useEffect, useRef } from 'react'
import type { DockDraft } from './DockContext'
import { useDock } from './DockContext'
import { DockHeader } from './DockHeader'
import { DockNewConversation } from './DockNewConversation'
import { CANCEL_BUTTON } from './dockStyles'
import type { PlaceRef } from './startPlace'

const placeKey = (place: PlaceRef) => (place.kind === 'space' ? 'space' : `project:${place.key}`)

/** A draft asked for anew (another place, agent or task) starts a fresh box; switching views never does. */
export const draftKey = (draft: DockDraft) => `${placeKey(draft.place)}:${draft.agentId ?? ''}:${draft.task?.taskId ?? ''}`

/**
 * The New view (polish round 1, f5): *New conversation* with Discard, then *With* and *Where* filled in and the box. The
 * draft waits while another view shows (a dot on New); sending makes it the conversation in Chat, Discard ends it.
 */
export function NewInDock({ draft, inSight, onMenu }: { draft: DockDraft; inSight: boolean; onMenu: () => void }) {
  const dock = useDock()
  const area = useRef<HTMLDivElement>(null)
  const seen = useRef(draft.asked)
  // Asking again (New, Talk, or Talk to an agent) puts the caret back in its box; the first ask is focused by the box
  // itself once its agents are known.
  useEffect(() => {
    if (seen.current === draft.asked || !inSight) return
    seen.current = draft.asked
    area.current?.querySelector('textarea')?.focus()
  }, [draft.asked, inSight])
  if (!dock) return null
  return (
    <div ref={area} data-testid="dock-draft" className="flex min-h-0 flex-1 flex-col">
      <DockHeader
        dock={dock}
        onMenu={onMenu}
        title={<h2 className="truncate text-body font-medium text-text-primary">New conversation</h2>}
        actions={<button type="button" onClick={draft.discard} className={CANCEL_BUTTON}>Discard</button>}
      />
      <DockNewConversation here={draft.place} agentId={draft.agentId} task={draft.task} onStarted={draft.started} />
    </div>
  )
}
