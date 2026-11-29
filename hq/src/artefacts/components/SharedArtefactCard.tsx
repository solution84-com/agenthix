import type { ReactNode } from 'react'
import { useFileViewer } from '../../storage/pages/viewer/useFileViewer'
import { useConversationArtefacts } from '../hooks/useConversationArtefacts'
import { deletedWords } from '../artefactWords'
import { ArtefactCard, ArtefactKindIcon } from './ArtefactCard'

/**
 * The snapshot an artefact's Share made, drawn in the share's message (artefacts spec section 9): the ordinary card of
 * an artefact of the main conversation, opening its own view. Deleted, it says so; not among what hq lists for this
 * reader (still being read, or gone), the share's words (`fallback`) are drawn instead.
 */
export function SharedArtefactCard({ conversationId, artefactId, fallback }: { conversationId: string; artefactId: string; fallback: ReactNode }) {
  const { data } = useConversationArtefacts(conversationId)
  const { target, open } = useFileViewer()
  const view = data?.artefacts.find(a => a.id === artefactId)
  if (view) {
    return (
      <ArtefactCard view={view} showing={target?.kind === 'artefact' && target.id === view.id}
        onOpen={() => open({ kind: 'artefact', id: view.id, from: { kind: 'conversation' } })} />
    )
  }
  const deleted = data?.recentlyDeleted.find(a => a.id === artefactId)
  if (!deleted) return <>{fallback}</>
  return (
    <div data-testid="artefact-card" className="flex w-full max-w-sm items-center gap-3 rounded-xl border border-border-subtle bg-card px-3 py-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-border-strong text-text-muted">
        <ArtefactKindIcon kind={deleted.kind} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-small text-text-secondary">{deleted.title}</span>
        <span className="block truncate text-micro text-text-muted">{deletedWords(deleted)}</span>
      </span>
    </div>
  )
}
