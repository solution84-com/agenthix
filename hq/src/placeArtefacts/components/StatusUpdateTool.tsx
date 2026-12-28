import { useState } from 'react'
import { Maximize2 } from 'lucide-react'
import { getStatusUpdate, useQuery } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { Button } from '@agenthix/ui/primitives'
import { MoreMenu } from '../../artefacts/components/ArtefactBar'
import { ArtefactBody } from '../../artefacts/components/ArtefactBody'
import { downloadsWhole } from '../../artefacts/components/ArtefactMenu'
import { useArtefactOpen, useReopenOnChange } from '../../artefacts/hooks/useArtefactOpen'
import { useUpdated } from '../../artefacts/hooks/useUpdated'
import { useDockWidth } from '../../dock/useDockWidth'
import { HeadingLine, HeadingLineSlot } from '../../shared/layouts/HeadingLine'
import type { PlaceRef } from '../../projects/placeAddresses'
import { useFileViewer } from '../../storage/pages/viewer/useFileViewer'
import { askPlace, usePlaceArtefactActions } from '../hooks/usePlaceArtefactActions'
import { useFocusKept } from '../hooks/useFocusKept'
import type { getStatusUpdate as readStatus } from '../operations'
import { byWords, PLACE_REFRESH_MS, STATUS_DELETE_HINT, STATUS_DELETED_WORDS } from '../words'
import { StatusRoutine } from './StatusRoutine'

/**
 * A place's status update: the one page an agent writes and designs, drawn here as it was published, with who updated it
 * and when. A project's is for everyone who works in it; with no project it is the person's own, across their projects.
 * Under its name is the routine that writes it (StatusRoutine.tsx).
 */
export function StatusUpdateTool({ projectId, place, agentsSection }: {
  projectId?: string
  place: PlaceRef
  /** The section of this place's menu that has its agents. */
  agentsSection: string
}) {
  const query = useQuery(getStatusUpdate, projectId ? { projectId } : {}, { refetchInterval: PLACE_REFRESH_MS })
  const read = useBackgroundRead(query, { what: 'The status update' })
  const data = query.data as Awaited<ReturnType<typeof readStatus>> | undefined
  const status = data?.status ?? null
  const actions = usePlaceArtefactActions()
  const { open } = useFileViewer()
  const opened = useArtefactOpen(status, undefined, askPlace)
  const updated = useUpdated(status?.updatedAt ?? null)
  const phone = useDockWidth() === 'narrow'
  const kept = useFocusKept<HTMLHeadingElement>()
  const [line, setLine] = useState<HTMLElement | null>(null)
  const { reopen } = opened
  useReopenOnChange(status?.state, reopen)

  const live = status?.state === 'shown'
  const full = (file?: string) => { if (status) open({ kind: 'placeArtefact', id: status.id, ...(file ? { file } : {}), from: { kind: 'page' } }) }
  const forWhom = projectId ? 'For everyone who works in this project' : 'Across your projects. Only you see it'
  return (
    <HeadingLineSlot.Provider value={line}>
      <div className="flex min-h-0 flex-1 flex-col bg-surface-1" data-testid="status-update" {...kept.area}>
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-border-subtle px-4 py-3">
          <div className="flex min-w-0 items-center gap-3 max-sm:col-span-2">
            <h2 ref={kept.heading} tabIndex={-1} className="shrink-0 text-h2 font-medium text-text-primary outline-none">Status update</h2>
            {/* "Not up to date", for the page or for who writes it: beside the name, so nothing moves when it comes. */}
            <div ref={setLine} className="ml-auto flex h-5 shrink-0 items-center whitespace-nowrap empty:hidden max-sm:[&_[data-read-at]]:hidden" />
          </div>
          <p className="col-start-1 break-words text-small text-text-muted">
            {live ? `${updated} ${byWords(status.writtenBy)}. ${projectId ? forWhom : 'Only you see it'}` : forWhom}
          </p>
          {live && (
            <div className="col-start-2 flex items-center gap-2 max-sm:row-start-2 sm:row-span-2 sm:row-start-1">
              <Button type="button" variant="secondary" size="sm" className="max-sm:min-h-11" onClick={() => full()}><Maximize2 size={14} aria-hidden />Full screen</Button>
              <MoreMenu
                title="Status update" phone={phone}
                menu={{
                  files: status.files, onOpenFile: full,
                  download: downloadsWhole(status) ? { hint: status.entry, onDownload: () => actions.download(status) } : undefined,
                  onDelete: data?.mayChange ? () => actions.remove(status) : undefined, deleteHint: STATUS_DELETE_HINT,
                }}
              />
            </div>
          )}
        </header>
        {!data && (read.failedWithoutData ? read.nudge : <p role="status" className="px-4 py-6 text-small text-text-muted">Loading…</p>)}
        {data && <HeadingLine>{read.nudge}</HeadingLine>}
        {data && <StatusRoutine projectId={projectId} place={place} agentsSection={agentsSection} written={status !== null} pageLate={read.stale} />}
        {status && (
          <div className="flex min-h-[420px] min-w-0 flex-1 flex-col overflow-hidden">
            <ArtefactBody
              view={status} shownView={opened.shownView} redraw={opened.redraw} answer={opened.answer} error={opened.error} path={status.entry}
              onReopen={reopen} onRestore={data?.mayChange ? () => actions.restore(status) : undefined}
              deletedWords={STATUS_DELETED_WORDS}
            />
          </div>
        )}
        {actions.dialogs}
      </div>
    </HeadingLineSlot.Provider>
  )
}
