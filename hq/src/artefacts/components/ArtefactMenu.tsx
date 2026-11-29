import { useState, type ReactNode } from 'react'
import { Download, ExternalLink, FolderInput, MoreHorizontal, Share, Trash2 } from 'lucide-react'
import { FOCUS_RING, MENU_ITEM, MenuHeading, OPENS_MENU, PopSheet } from '@agenthix/ui/primitives'
import type { ArtefactView } from '../rows'
import { copyItemLabel } from '../copyChoice'
import type { ArtefactActions } from '../hooks/useArtefactActions'
import { mayShare } from '../shareWords'

export function MenuItem({ icon, label, hint, danger, separator, onClick }: {
  icon: ReactNode
  label: string
  hint?: string
  danger?: boolean
  separator?: boolean
  onClick: () => void
}) {
  return (
    <>
      {separator && <div role="separator" className="my-1 border-t border-border-subtle" />}
      <button type="button" role="menuitem" onClick={onClick} className={`${MENU_ITEM} ${danger ? 'text-danger!' : ''}`}>
        <span aria-hidden className={`mt-0.5 flex shrink-0 ${danger ? '' : 'text-text-muted'}`}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block">{label}</span>
          {hint && <span className="block text-micro text-text-muted">{hint}</span>}
        </span>
      </button>
    </>
  )
}

/** Download is one file: an artefact of one file, or one file of a page from *Files (n)*. */
export const downloadsWhole = (view: Pick<ArtefactView, 'files'>) => view.files.length === 1

/**
 * A row's ⋯ in the conversation's artefacts (the reference's 02 B): Open, Copy to <place>…, Share… (an artefact of a
 * place's channel), Download (an artefact of one file) and Delete, kept in Recently deleted for 30 days, for someone who may post in the conversation. On a phone a
 * sheet headed by the artefact's title.
 */
export function ArtefactRowMenu({ view, actions, mayChange, onOpen }: {
  view: ArtefactView
  actions: ArtefactActions
  mayChange: boolean
  onOpen: () => void
}) {
  const [open, setOpen] = useState(false)
  const pick = (action: () => void) => () => { setOpen(false); action() }
  const choice = actions.copyChoice(view)
  return (
    <span className="relative shrink-0">
      <button type="button" aria-label={`More for ${view.title}`} title="More" aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`flex size-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover hover:text-text-primary active:bg-surface-pressed ${OPENS_MENU} ${FOCUS_RING} max-lg:size-10`}>
        <MoreHorizontal size={16} aria-hidden />
      </button>
      {open && (
        <PopSheet label={view.title} onClose={() => setOpen(false)} width="sm:w-60">
          <div className="sm:hidden"><MenuHeading label={view.title} /></div>
          <MenuItem icon={<ExternalLink size={14} />} label="Open" onClick={pick(onOpen)} />
          <MenuItem icon={<FolderInput size={14} />} label={copyItemLabel(choice)} hint={'refused' in choice ? "Can't be copied: see why" : undefined} onClick={pick(() => actions.copy(view))} />
          {mayShare(view) && <MenuItem icon={<Share size={14} />} label="Share…" hint="Into the main conversation, every file" onClick={pick(() => actions.share(view))} />}
          {downloadsWhole(view) && <MenuItem icon={<Download size={14} />} label="Download" onClick={pick(() => actions.download(view))} />}
          {mayChange && (
            <MenuItem icon={<Trash2 size={14} />} label="Delete" hint="Kept in Recently deleted for 30 days" danger separator onClick={pick(() => actions.remove(view))} />
          )}
        </PopSheet>
      )}
    </span>
  )
}
