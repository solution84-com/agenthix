import { useState, type ReactNode } from 'react'
import { Download, ExternalLink, FolderInput, MoreHorizontal } from 'lucide-react'
import { FOCUS_RING, MENU_ITEM, MenuHeading, OPENS_MENU, PopSheet } from '@agenthix/ui/primitives'
import type { AttachmentTools, ShownAttachment } from './attachmentToolsContext'
import { LIFETIME } from './attachmentWords'

function Item({ icon, label, hint, onClick }: { icon: ReactNode; label: string; hint?: string; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={MENU_ITEM}>
      <span aria-hidden className="mt-0.5 flex shrink-0 text-text-muted">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {hint && <span className="block text-micro text-text-muted">{hint}</span>}
      </span>
    </button>
  )
}

/** "Copy to Storefront…" with one place to offer; "Copy to…" with several, chosen in the dialog. */
export function copyLabel(places: AttachmentTools['places']): { label: string; hint: string } {
  return places.length === 1
    ? { label: `Copy to ${places[0]!.name}…`, hint: `Copies it into ${places[0]!.name}’s Files` }
    : { label: 'Copy to…', hint: "Copies it into a place's Files" }
}

/**
 * A photo or file's ⋯ (attachments spec section 5): Open, Copy to <place>…, Download, and under them that it is deleted
 * with the conversation, since it has no Delete of its own. Copy to… is absent with no place the person may work in.
 * On a phone it is a sheet from the foot of the screen, headed by the file's name.
 */
export function AttachmentMenu({ attachment, tools, onOpen, failures, size = 'md' }: {
  attachment: ShownAttachment
  tools: AttachmentTools
  onOpen?: () => void
  /** Where a failed Download is said: in the thread (handler 9), or in a dialog (handler 1). */
  failures: 'thread' | 'dialog'
  size?: 'sm' | 'md'
}) {
  const [open, setOpen] = useState(false)
  const pick = (action: () => void) => () => { setOpen(false); action() }
  const copy = copyLabel(tools.places)
  const box = size === 'sm' ? 'size-7' : 'size-8'
  return (
    <span className="relative shrink-0">
      <button type="button" aria-label={`More for ${attachment.name}`} title="More" aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`flex ${box} items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover hover:text-text-primary active:bg-surface-pressed ${OPENS_MENU} ${FOCUS_RING} max-lg:size-10`}>
        <MoreHorizontal size={16} aria-hidden />
      </button>
      {open && (
        <PopSheet label={attachment.name} onClose={() => setOpen(false)} width="sm:w-60">
          <div className="sm:hidden"><MenuHeading label={attachment.name} /></div>
          {onOpen && <Item icon={<ExternalLink size={14} />} label="Open" onClick={pick(onOpen)} />}
          {tools.places.length > 0 && <Item icon={<FolderInput size={14} />} label={copy.label} hint={copy.hint} onClick={pick(() => tools.copy(attachment))} />}
          <Item icon={<Download size={14} />} label="Download" onClick={pick(() => tools.download(attachment, failures))} />
          <p className="mt-1 border-t border-border-subtle px-3 pb-1 pt-2 text-micro text-text-muted">{LIFETIME}</p>
        </PopSheet>
      )}
    </span>
  )
}
