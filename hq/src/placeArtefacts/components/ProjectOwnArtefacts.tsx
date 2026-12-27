import { useState } from 'react'
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react'
import { useBackgroundRead, type BackgroundQuery } from '@agenthix/ui/attention'
import { Button, EmptyState, FOCUS_RING, FOCUS_RING_INSET, ROW_ITEM } from '@agenthix/ui/primitives'
import { agoWords, deletedWords, kindWords } from '../../artefacts/artefactWords'
import { ArtefactKindIcon } from '../../artefacts/components/ArtefactCard'
import { useFileViewer } from '../../storage/pages/viewer/useFileViewer'
import { usePlaceArtefactActions } from '../hooks/usePlaceArtefactActions'
import { useFocusKept } from '../hooks/useFocusKept'
import type { PlaceArtefacts } from '../operations'
import { byWords } from '../words'

const HEADING = 'mt-5 text-small font-medium text-text-primary'

/** The artefacts a project keeps as its own, last updated first, then those deleted in the last 30 days. */
export function ProjectOwnArtefacts({ query }: { query: BackgroundQuery & { data?: unknown } }) {
  const read = useBackgroundRead(query, { what: "The project's artefacts" })
  const data = query.data as PlaceArtefacts | undefined
  const { open } = useFileViewer()
  const actions = usePlaceArtefactActions()
  const kept = useFocusKept<HTMLHeadingElement>()
  const [showDeleted, setShowDeleted] = useState(false)

  if (!data) {
    return (
      <section aria-labelledby="own-artefacts">
        <h3 id="own-artefacts" className={HEADING}>Kept by the project</h3>
        {read.failedWithoutData ? read.nudge : <p className="py-3 text-small text-text-muted">Loading…</p>}
      </section>
    )
  }
  return (
    <section aria-labelledby="own-artefacts" {...kept.area}>
      <div className="mt-5 flex h-5 items-center gap-3">
        <h3 ref={kept.heading} tabIndex={-1} id="own-artefacts" className="text-small font-medium text-text-primary outline-none">Kept by the project</h3>
        <div className="ml-auto shrink-0 whitespace-nowrap max-sm:[&_[data-read-at]]:hidden">{read.nudge}</div>
      </div>
      <p className="mt-0.5 text-small text-text-muted">Everyone who works in the project sees these. They stay when a conversation is deleted.</p>
      {data.artefacts.length === 0 ? (
        <div className="mt-2">
          <EmptyState variant="inline" title="None yet." hint={data.mayChange ? 'Use “Copy to…” on an artefact in a conversation, or let a tool publish here through a connection that may write pages.' : undefined} />
        </div>
      ) : (
        <ul aria-labelledby="own-artefacts" className="mt-1 space-y-0.5">
          {data.artefacts.map(a => (
            <li key={a.id} className="flex items-center gap-1">
              <button type="button" aria-label={`Open ${a.title}`} onClick={() => open({ kind: 'placeArtefact', id: a.id, from: { kind: 'page' } })}
                className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-left ${ROW_ITEM} ${FOCUS_RING_INSET}`}>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-text-secondary"><ArtefactKindIcon kind={a.kind} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-small font-medium text-text-primary">{a.title}</span>
                  <span className="block break-words text-micro text-text-muted">{kindWords(a.kind)} · updated {agoWords(a.updatedAt)} {byWords(a.writtenBy)}</span>
                </span>
              </button>
              {data.mayChange && (
                <button type="button" aria-label={`Delete ${a.title}`} title="Delete" onClick={() => actions.remove(a)}
                  className={`flex size-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover hover:text-text-primary max-lg:size-11 ${FOCUS_RING}`}>
                  <Trash2 size={15} aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {data.recentlyDeleted.length > 0 && (
        <div className="mt-2">
          <button type="button" aria-expanded={showDeleted} onClick={() => setShowDeleted(!showDeleted)}
            className={`flex w-full items-center gap-1.5 rounded-lg px-3 py-1.5 text-small font-medium text-text-secondary hover:bg-surface-hover max-sm:min-h-11 ${FOCUS_RING_INSET}`}>
            {showDeleted ? <ChevronDown size={14} aria-hidden className="text-text-muted" /> : <ChevronRight size={14} aria-hidden className="text-text-muted" />}
            Recently deleted · {data.recentlyDeleted.length}
          </button>
          {showDeleted && (
            <ul aria-label="Recently deleted">
              {data.recentlyDeleted.map(a => (
                <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-border-strong text-text-muted"><ArtefactKindIcon kind={a.kind} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-small text-text-secondary">{a.title}</span>
                    <span className="block text-micro text-text-muted">{deletedWords(a)}</span>
                  </span>
                  {data.mayChange && <Button type="button" variant="secondary" size="sm" className="max-sm:min-h-11" aria-label={`Restore ${a.title}`} onClick={() => actions.restore(a)}>Restore</Button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {actions.dialogs}
    </section>
  )
}
