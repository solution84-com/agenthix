import { Maximize2, Minimize2 } from 'lucide-react'
import { DISABLED, FOCUS_RING } from '@agenthix/ui/primitives'
import { ConversationMenu, type PanelPlacement } from './ConversationMenu'

/** What sits at the end of the conversation's header: ⤢ in the chat panel, then its ⋯ menu, which holds everything else, Delete included. */
export function ConversationHeaderTools({ artefacts, photosAndFiles, onMembers, membersCount, onChangeHome, canDelete, onDelete, canRename = false, onRename, canSummarise = false, summarising = false, onSummarise, keep, onToggleKeep, runsHref, onArchive, panel }: {
  /** "Artefacts · n". */
  artefacts?: { count: number; onOpen: () => void }
  /** "Photos and files · n". */
  photosAndFiles?: { count: number; onOpen: () => void }
  /** Members, where the conversation has members of its own. */
  onMembers?: () => void
  /** Who is in it, the viewer included, where it is known: Members' count. */
  membersCount?: number
  /** Change home, for an admin who may change it. */
  onChangeHome?: () => void
  canDelete: boolean
  onDelete: () => void
  /** Whether the viewer may give it a name of their own: whoever may write in it. */
  canRename?: boolean
  onRename?: () => void
  /** Whether the viewer may fold the older messages into a summary now: they can write in an open conversation. */
  canSummarise?: boolean
  summarising?: boolean
  onSummarise?: () => void
  /** The menu's archive and runs entries (archive lane): whether it is kept out of archiving, its toggle, and where its runs are. */
  keep?: boolean
  onToggleKeep?: () => void
  runsHref?: string
  /** Archiving by hand, for the one who opened it. */
  onArchive?: () => void
  /** ⤢ maximise / ⤡ back beside the page, where the conversation is in the chat panel. */
  panel?: PanelPlacement
}) {
  const renames = canRename ? onRename : undefined
  const summarises = canSummarise ? onSummarise : undefined
  if (!artefacts && !photosAndFiles && !onMembers && !onChangeHome && !renames && !summarises && !onToggleKeep && !runsHref && !canDelete && !panel) return null
  return (
    <div className="flex shrink-0 items-center gap-0.5" data-testid="conversation-header-tools">
      {panel && <MaximiseButton panel={panel} />}
      <ConversationMenu
        busy={summarising}
        artefacts={artefacts}
        photosAndFiles={photosAndFiles}
        onMembers={onMembers}
        membersCount={membersCount}
        onRename={renames}
        onChangeHome={onChangeHome}
        onSummarise={summarises}
        keep={keep}
        onToggleKeep={onToggleKeep}
        runsHref={runsHref}
        onArchive={canDelete ? onArchive : undefined}
        onDelete={canDelete ? onDelete : undefined}
      />
    </div>
  )
}

/** ⤢ makes the conversation the content area; ⤡ puts it back beside the page (polish round 1, G4). */
function MaximiseButton({ panel }: { panel: PanelPlacement }) {
  const label = panel.over ? 'Back beside the page' : 'Maximise'
  const refused = !panel.over && panel.refused
  return (
    <button
      type="button"
      aria-label={label}
      title={refused || label}
      disabled={!!refused}
      onClick={panel.onToggle}
      className={`inline-flex items-center rounded-lg p-1 text-text-muted not-disabled:hover:bg-surface-hover not-disabled:hover:text-text-primary not-disabled:active:bg-surface-pressed ${DISABLED} ${FOCUS_RING}`}
    >
      {panel.over ? <Minimize2 size={16} aria-hidden /> : <Maximize2 size={16} aria-hidden />}
    </button>
  )
}
