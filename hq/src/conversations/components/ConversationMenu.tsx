import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Archive, ArrowRightLeft, Check, Diamond, Image as ImageIcon, ListChecks, Maximize2, MoreHorizontal, Pencil, PanelRight, Pin, Sparkles, Trash2, Users } from 'lucide-react'
import { FOCUS_RING, MENU_ITEM } from '@agenthix/ui/primitives'

const ITEM = MENU_ITEM

function Words({ icon, label, line }: { icon: ReactNode; label: string; line?: string }) {
  return (
    <>
      <span aria-hidden className="mt-0.5 flex shrink-0 text-text-muted">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {line && <span className="block text-micro text-text-muted">{line}</span>}
      </span>
    </>
  )
}

/** The chat panel's placement, offered where the conversation is in the panel (not on a phone, where it is full screen). */
export interface PanelPlacement {
  /** The panel is over the page now. */
  over: boolean
  /** Why it can't go over the page right now, or null. */
  refused: string | null
  onToggle: () => void
}

/**
 * The conversation's menu, each entry with its icon: Over the page (Back beside the page while over it), Artefacts · n,
 * Photos and files · n, Members, Rename, Change home (admins), Summarise now, Show its runs, Keep it, Archive and
 * Delete…. Only Summarise now and Keep it carry a short line, since the others say what they do.
 */
export function ConversationMenu({ busy, artefacts, photosAndFiles, onMembers, onRename, onChangeHome, onSummarise, keep, onToggleKeep, runsHref, onArchive, onDelete, panel }: {
  busy: boolean
  /** The conversation's artefacts: how many, and opening their list. */
  artefacts?: { count: number; onOpen: () => void }
  /** The conversation's photos and files: how many, and opening their list. */
  photosAndFiles?: { count: number; onOpen: () => void }
  /** Members, where the conversation has members of its own (not a task's). */
  onMembers?: () => void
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
  panel?: PanelPlacement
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
        <div role="menu" className="absolute right-0 z-20 mt-1 min-w-60 rounded-xl border border-border bg-popover p-1 shadow-pop">
          {panel && (
            <button
              type="button"
              role="menuitem"
              disabled={!panel.over && !!panel.refused}
              title={!panel.over && panel.refused ? panel.refused : undefined}
              onClick={pick(panel.onToggle)}
              className={ITEM}
            >
              <Words icon={panel.over ? <PanelRight size={14} /> : <Maximize2 size={14} />} label={panel.over ? 'Back beside the page' : 'Over the page'} />
            </button>
          )}
          {artefacts && (
            <button type="button" role="menuitem" onClick={pick(artefacts.onOpen)} className={ITEM}>
              <Words icon={<Diamond size={14} />} label={`Artefacts · ${artefacts.count}`} />
            </button>
          )}
          {photosAndFiles && (
            <button type="button" role="menuitem" onClick={pick(photosAndFiles.onOpen)} className={ITEM}>
              <Words icon={<ImageIcon size={14} />} label={`Photos and files · ${photosAndFiles.count}`} />
            </button>
          )}
          {onMembers && (
            <button type="button" role="menuitem" onClick={pick(onMembers)} className={ITEM}>
              <Words icon={<Users size={14} />} label="Members" />
            </button>
          )}
          {onRename && (
            <button type="button" role="menuitem" onClick={pick(onRename)} className={ITEM}>
              <Words icon={<Pencil size={14} />} label="Rename" />
            </button>
          )}
          {onChangeHome && (
            <button type="button" role="menuitem" onClick={pick(onChangeHome)} className={ITEM}>
              <Words icon={<ArrowRightLeft size={14} />} label="Change home" />
            </button>
          )}
          {onSummarise && (
            <button type="button" role="menuitem" disabled={busy} onClick={pick(onSummarise)} className={ITEM}>
              <Words icon={<Sparkles size={14} />} label={busy ? 'Summarising…' : 'Summarise now'} line="Folds the older messages into a short summary" />
            </button>
          )}
          {runsHref && (
            <Link to={runsHref} role="menuitem" onClick={() => setOpen(false)} className={ITEM}>
              <Words icon={<ListChecks size={14} />} label="Show its runs" />
            </Link>
          )}
          {onToggleKeep && (
            <button type="button" role="menuitemcheckbox" aria-checked={!!keep} onClick={pick(onToggleKeep)} className={ITEM}>
              <Words icon={<Pin size={14} />} label="Keep it" line={keep ? 'Kept out of archiving when idle' : 'Keeps it out of archiving when idle'} />
              {keep && <Check size={14} aria-hidden className="mt-0.5 shrink-0 text-text-primary" />}
            </button>
          )}
          {onArchive && (
            <button type="button" role="menuitem" onClick={pick(onArchive)} className={ITEM}>
              <Words icon={<Archive size={14} />} label="Archive" />
            </button>
          )}
          {onDelete && (
            <>
              <div role="separator" className="my-1 border-t border-border-subtle" />
              <button type="button" role="menuitem" onClick={pick(onDelete)} className={`${ITEM} text-danger!`}>
                <Words icon={<Trash2 size={14} />} label="Delete…" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
