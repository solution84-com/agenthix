import { ConversationMenu, type PanelPlacement } from './ConversationMenu'

/** What sits at the end of the conversation's header: its ⋯ menu, which holds everything else, Delete included. */
export function ConversationHeaderTools({ artefacts, photosAndFiles, onMembers, onChangeHome, canDelete, onDelete, canRename = false, onRename, canSummarise = false, summarising = false, onSummarise, keep, onToggleKeep, runsHref, onArchive, panel }: {
  /** "Artefacts · n". */
  artefacts?: { count: number; onOpen: () => void }
  /** "Photos and files · n". */
  photosAndFiles?: { count: number; onOpen: () => void }
  /** Members, where the conversation has members of its own. */
  onMembers?: () => void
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
  /** Over the page / back beside it, where the conversation is in the chat panel. */
  panel?: PanelPlacement
}) {
  const renames = canRename ? onRename : undefined
  const summarises = canSummarise ? onSummarise : undefined
  if (!artefacts && !photosAndFiles && !onMembers && !onChangeHome && !renames && !summarises && !onToggleKeep && !runsHref && !canDelete && !panel) return null
  return (
    <div className="flex shrink-0 items-center" data-testid="conversation-header-tools">
      <ConversationMenu
        busy={summarising}
        artefacts={artefacts}
        photosAndFiles={photosAndFiles}
        onMembers={onMembers}
        onRename={renames}
        onChangeHome={onChangeHome}
        onSummarise={summarises}
        keep={keep}
        onToggleKeep={onToggleKeep}
        runsHref={runsHref}
        onArchive={canDelete ? onArchive : undefined}
        onDelete={canDelete ? onDelete : undefined}
        panel={panel}
      />
    </div>
  )
}
