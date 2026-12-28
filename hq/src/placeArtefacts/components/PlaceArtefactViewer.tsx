import { useEffect } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { getPlaceArtefact, useQuery } from 'wasp/client/operations'
import { ReadFailure, isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { Badge, MoreMenu, type BarMenu } from '../../artefacts/components/ArtefactBar'
import { ArtefactBody } from '../../artefacts/components/ArtefactBody'
import { downloadsWhole } from '../../artefacts/components/ArtefactMenu'
import { BAR_BUTTON, BAR_HEADER, PHONE_BACK, PHONE_HEADER } from '../../artefacts/components/viewBarParts'
import { useArtefactOpen, useReopenOnChange } from '../../artefacts/hooks/useArtefactOpen'
import { useUpdated } from '../../artefacts/hooks/useUpdated'
import { pressFailureWords } from '../../shared/failureWords'
import type { ViewerTarget } from '../../storage/pages/viewer/viewerAddress'
import { askPlace, usePlaceArtefactActions } from '../hooks/usePlaceArtefactActions'
import { useFocusKept } from '../hooks/useFocusKept'
import type { OneArtefact } from '../operations'
import { byWords, PLACE_REFRESH_MS, STATUS_DELETE_HINT, STATUS_DELETED_WORDS } from '../words'

/** This bar has fewer actions than a conversation's, so the title takes the room there is. */
const TITLE = 'min-w-0 shrink truncate text-h3 font-medium text-text-primary'

type Target = Extract<ViewerTarget, { kind: 'placeArtefact' }>

/**
 * A project's own artefact, or a status update, full screen: the same view as a conversation's artefact, less what a
 * conversation gives it (Chat, Comments, the pager). It says who last wrote it, and follows a new version as it comes.
 */
export function PlaceArtefactViewer({ target, phone, onClose, onShow }: {
  target: Target
  phone: boolean
  onClose: () => void
  onShow: (target: Target) => void
}) {
  const query = useQuery(getPlaceArtefact, { artefactId: target.id }, { refetchInterval: PLACE_REFRESH_MS })
  const view = query.data as OneArtefact | undefined
  const read = useBackgroundRead(query, { what: 'The artefact' })
  const actions = usePlaceArtefactActions()
  const opened = useArtefactOpen(view ?? null, target.file, askPlace)
  const updated = useUpdated(view?.updatedAt ?? null)

  const kept = useFocusKept<HTMLHeadingElement>()
  const { reopen } = opened
  useReopenOnChange(view?.state, reopen)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) return
      onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const back = target.file ? { label: 'Back to the artefact', on: () => onShow({ kind: 'placeArtefact', id: target.id, from: target.from }) } : { label: 'Close', on: onClose }

  if (!view) {
    return (
      <div className="flex h-full flex-col">
        <div className={BAR_HEADER}>
          <button type="button" onClick={onClose} className={BAR_BUTTON}><X size={16} aria-hidden className="text-text-secondary" /><span>Close</span></button>
        </div>
        {query.error && !query.data
          ? isFinal(query.error)
            ? <ReadFailure what="The artefact" final={`${pressFailureWords(query.error)}. It may be gone, or you can't see it.`} />
            : read.nudge
          : <p role="status" className="px-4 py-6 text-small text-text-muted">Opening…</p>}
      </div>
    )
  }

  const live = view.state === 'shown'
  const menu: BarMenu = {
    files: live ? view.files : [],
    onOpenFile: file => onShow({ kind: 'placeArtefact', id: view.id, file, from: target.from }),
    download: !live ? undefined
      : target.file ? { hint: target.file, onDownload: () => actions.download(view, target.file) }
        : downloadsWhole(view) ? { hint: view.entry, onDownload: () => actions.download(view) } : undefined,
    onDelete: live && view.mayChange ? () => actions.remove(view) : undefined,
    deleteHint: view.isStatus ? STATUS_DELETE_HINT : undefined,
  }
  const title = target.file ? target.file.split('/').pop() ?? target.file : view.title
  // Out of date, it says so where it said when it was updated, so nothing in the bar moves.
  const facts = read.nudge ? <div className="shrink-0 whitespace-nowrap">{read.nudge}</div> : live && (
    <span className="min-w-0 truncate text-small text-text-muted">{target.file ? `in ${view.title}` : `${updated} ${byWords(view.writtenBy)}`}</span>
  )

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="place-artefact-view" {...kept.area}>
      {phone ? (
        <header className={PHONE_HEADER}>
          <div className="flex items-center gap-1">
            <button type="button" aria-label={target.file ? back.label : 'Back'} onClick={back.on} className={PHONE_BACK}><ChevronLeft size={16} aria-hidden /><span>Back</span></button>
            <span className="flex-1" />
            {live && <MoreMenu title={view.title} menu={menu} phone />}
          </div>
          <h1 ref={kept.heading} tabIndex={-1} className="break-words px-2 outline-none text-h3 font-medium text-text-primary">{title}</h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 pt-1"><Badge view={view} file={target.file} />{facts}</div>
        </header>
      ) : (
        <header className={BAR_HEADER}>
          <button type="button" onClick={back.on} className={BAR_BUTTON}>
            {target.file ? <ChevronLeft size={16} aria-hidden className="text-text-secondary" /> : <X size={16} aria-hidden className="text-text-secondary" />}
            <span>{back.label}</span>
          </button>
          <h1 ref={kept.heading} tabIndex={-1} className={`${TITLE} outline-none`} title={title}>{title}</h1>
          <Badge view={view} file={target.file} />
          {facts}
          <span className="flex-1" />
          {live && <MoreMenu title={view.title} menu={menu} phone={false} />}
        </header>
      )}
      <div className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${phone ? 'px-1 py-1' : 'px-2 py-2'}`}>
        <ArtefactBody
          view={view} shownView={opened.shownView} redraw={opened.redraw} answer={opened.answer} error={opened.error} path={target.file ?? view.entry}
          onReopen={reopen} onRestore={view.mayChange ? () => actions.restore(view) : undefined}
          deletedWords={view.isStatus ? STATUS_DELETED_WORDS : undefined}
        />
      </div>
      {actions.dialogs}
    </div>
  )
}
