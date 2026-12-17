import { useEffect, useRef, useState } from 'react'
import { Archive, ArrowRightLeft, Diamond, Image as ImageIcon, ListChecks, MoreHorizontal, Pencil, Pin, Sparkles, Trash2, Users } from 'lucide-react'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { MenuGroups, MenuRow } from './MenuRows'

/** The chat panel's placement, offered as the header's ⤢ where the conversation is in the panel (not on a phone, where it is full screen). */
export interface PanelPlacement {
  /** The panel is over the page now. */
  over: boolean
  /** Why it can't go over the page right now, or null. */
  refused: string | null
  onToggle: () => void
}

/**
 * The conversation's menu, in the shape both panel menus share (polish round 1, g2-menus m1): what you can look at
 * (Artefacts, Photos and files, Runs, Members), what you can change (Rename, Change home, Summarise now, Keep it), and
 * putting it away (Archive, Delete… in red), a line between the groups. Counts sit at the right; only Summarise now and
 * Keep it carry a short line. Runs has no count: nothing the thread already reads holds it.
 */
export function ConversationMenu({ busy, artefacts, photosAndFiles, onMembers, membersCount, onRename, onChangeHome, onSummarise, keep, onToggleKeep, runsHref, onArchive, onDelete }: {
  busy: boolean
  /** The conversation's artefacts: how many, and opening their list. */
  artefacts?: { count: number; onOpen: () => void }
  /** The conversation's photos and files: how many, and opening their list. */
  photosAndFiles?: { count: number; onOpen: () => void }
  /** Members, where the conversation has members of its own (not a task's). */
  onMembers?: () => void
  /** Who is in it, the viewer included, where it is known. */
  membersCount?: number
  onRename?: () => void
  /** Change home, for an admin of a conversation whose home can change. */
  onChangeHome?: () => void
  onSummarise?: () => void
  /** Present where the viewer may choose whether idle archiving may take this conversation. */
  keep?: boolean
  onToggleKeep?: () => void
  runsHref?: string
  onArchive?: () => void
  onDelete?: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key) }
  }, [open])
  const pick = (action: () => void) => () => { setOpen(false); action() }
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Conversation menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`inline-flex items-center rounded-lg p-1 text-text-muted hover:text-text-primary hover:bg-surface-hover active:bg-surface-pressed ${FOCUS_RING} max-lg:min-h-10 max-lg:min-w-10 max-lg:justify-center`}
      >
        <MoreHorizontal size={16} aria-hidden />
      </button>
      {open && (
        <div role="menu" aria-label="Conversation menu" className="absolute right-0 z-20 mt-1 min-w-64 rounded-xl border border-border bg-popover p-1 shadow-pop">
          <MenuGroups groups={[
            [
              artefacts && <MenuRow key="a" icon={<Diamond size={14} />} label="Artefacts" end={artefacts.count} onClick={pick(artefacts.onOpen)} />,
              photosAndFiles && <MenuRow key="p" icon={<ImageIcon size={14} />} label="Photos and files" end={photosAndFiles.count} onClick={pick(photosAndFiles.onOpen)} />,
              runsHref && <MenuRow key="r" icon={<ListChecks size={14} />} label="Runs" href={runsHref} onClick={() => setOpen(false)} />,
              onMembers && <MenuRow key="m" icon={<Users size={14} />} label="Members" end={membersCount} onClick={pick(onMembers)} />,
            ],
            [
              onRename && <MenuRow key="n" icon={<Pencil size={14} />} label="Rename" onClick={pick(onRename)} />,
              onChangeHome && <MenuRow key="h" icon={<ArrowRightLeft size={14} />} label="Change home" onClick={pick(onChangeHome)} />,
              onSummarise && <MenuRow key="s" icon={<Sparkles size={14} />} label={busy ? 'Summarising…' : 'Summarise now'} line="Folds the older messages into a summary" disabled={busy} onClick={pick(onSummarise)} />,
              onToggleKeep && <MenuRow key="k" role="menuitemcheckbox" checked={!!keep} icon={<Pin size={14} />} label="Keep it" line="Never archived when idle" onClick={pick(onToggleKeep)} />,
            ],
            [
              onArchive && <MenuRow key="x" icon={<Archive size={14} />} label="Archive" onClick={pick(onArchive)} />,
              onDelete && <MenuRow key="d" danger icon={<Trash2 size={14} />} label="Delete…" onClick={pick(onDelete)} />,
            ],
          ]} />
        </div>
      )}
    </div>
  )
}
