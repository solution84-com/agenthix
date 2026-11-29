import { Diamond, File, FileCode, FileText, Image as ImageIcon, LayoutTemplate, Table, Workflow, type LucideIcon } from 'lucide-react'
import type { ArtefactKind } from '@agenthix/core'
import { CARD_CLICKABLE } from '@agenthix/ui/primitives'
import type { ArtefactView } from '../rows'
import { cardLine, MISSING_WORDS, REMOVED_WORDS } from '../artefactWords'

const KIND_ICONS: Record<ArtefactKind, LucideIcon> = {
  page: LayoutTemplate, diagram: Workflow, document: FileText, code: FileCode, data: Table, image: ImageIcon, pdf: FileText,
  other: File,
}

/** The icon the card, the lists and the view's badge draw for a kind. */
export function ArtefactKindIcon({ kind, size = 16, className = '' }: { kind: ArtefactKind; size?: number; className?: string }) {
  const Icon = KIND_ICONS[kind] ?? File
  return <Icon size={size} aria-hidden className={className} />
}

/** The category's own mark, ✦ in the references: what says "Artefact" beside a kind. */
export const ArtefactMark = Diamond

/**
 * The artefact card in the conversation (artefacts spec section 6, *Screens*): its kind's icon, the title, "Page · 3 files
 * · updated just now", and Open, or Showing with the selected fill while it is open in its view. A published record
 * whose files are missing says so; one cleared under the retention setting says that, and neither opens.
 */
export function ArtefactCard({ view, showing, missing = false, onOpen }: {
  view: ArtefactView
  showing: boolean
  missing?: boolean
  onOpen: () => void
}) {
  const removed = view.state === 'removed'
  const opens = !removed && !missing
  const line = removed ? REMOVED_WORDS : missing ? MISSING_WORDS : cardLine(view)
  const look = showing ? 'border-border bg-selected' : opens ? `bg-card ${CARD_CLICKABLE}` : 'border-border-subtle bg-card'
  return (
    <button
      type="button"
      data-testid="artefact-card"
      aria-label={`${view.title}, ${line}${showing ? ', showing' : ''}`}
      disabled={!opens}
      onClick={onOpen}
      className={`flex w-full max-w-sm items-center gap-3 rounded-xl border px-3 py-2.5 text-left max-lg:min-h-12 ${look}`}
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-secondary ${opens ? 'bg-surface-2' : 'border border-dashed border-border-strong'}`}>
        <ArtefactKindIcon kind={view.kind} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-small font-medium text-text-primary">{view.title}</span>
        <span className="block truncate text-micro text-text-muted">{line}</span>
      </span>
      {opens && <span className="shrink-0 text-small font-medium text-text-primary">{showing ? 'Showing' : 'Open'}</span>}
    </button>
  )
}
