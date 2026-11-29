import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, X } from 'lucide-react'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { Button, FOCUS_RING, FOCUS_RING_INSET, ROW_ITEM } from '@agenthix/ui/primitives'
import { useFileViewer } from '../../storage/pages/viewer/useFileViewer'
import type { ArtefactView } from '../rows'
import { cardLine, deletedWords, REMOVED_WORDS } from '../artefactWords'
import { copyItemLabel } from '../copyChoice'
import { useConversationArtefacts } from '../hooks/useConversationArtefacts'
import { useArtefactActions, type ArtefactActions } from '../hooks/useArtefactActions'
import { ArtefactCardWithShare } from './ArtefactCardWithShare'
import { ArtefactKindIcon } from './ArtefactCard'
import { ArtefactRowMenu } from './ArtefactMenu'

/**
 * The conversation's artefacts (artefacts spec *Screens*; the reference's 02 A and B), from "Artefacts · n" in its ⋯:
 * last updated first, each with its kind and when it changed, and ⋯; below them *Recently deleted · n*, folded, each
 * row saying when it goes, with Restore. A popover under the header on a wide screen, a sheet on a phone. Opening a row
 * gives the artefact's own view, its chat panel as the person left it (opened from the conversation, section 6).
 */
export function ConversationArtefactsPanel({ conversationId, mayChange, actions, onClose }: {
  conversationId: string
  mayChange: boolean
  actions: ArtefactActions
  onClose: () => void
}) {
  const { query, data } = useConversationArtefacts(conversationId)
  const read = useBackgroundRead(query, { what: "The conversation's artefacts" })
  const { open } = useFileViewer()
  const [deletedOpen, setDeletedOpen] = useState(false)
  const { refetch } = query
  useEffect(() => { void refetch() }, [refetch])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  const openOne = (v: ArtefactView) => { onClose(); open({ kind: 'artefact', id: v.id, from: { kind: 'conversation' } }) }

  let body: ReactNode
  if (!data) body = read.failedWithoutData ? read.nudge : <p className="px-2 py-3 text-small text-text-muted">Loading…</p>
  else {
    const deleted = data.recentlyDeleted
    body = (
      <>
        {read.nudge && <div className="px-2 pb-1">{read.nudge}</div>}
        {data.artefacts.length === 0 ? (
          <p className="px-2 py-3 text-small text-text-muted">Nothing yet. What an agent shows you here, such as a page or a diagram, is listed here.</p>
        ) : (
          <ul aria-label="Artefacts" className="max-h-[50vh] space-y-0.5 overflow-y-auto">
            {data.artefacts.map(v => {
              const opens = v.state !== 'removed'
              return (
                <li key={v.id} className="flex items-center gap-1 rounded-lg">
                  <button type="button" onClick={opens ? () => openOne(v) : undefined} disabled={!opens} aria-label={`Open ${v.title}`}
                    className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left max-sm:py-2.5 ${opens ? ROW_ITEM : ''} ${FOCUS_RING_INSET}`}>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-secondary ${opens ? 'bg-surface-2' : 'border border-dashed border-border-strong'}`}>
                      <ArtefactKindIcon kind={v.kind} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-small font-medium text-text-primary">{v.title}</span>
                      <span className="block truncate text-micro text-text-muted">{opens ? cardLine(v) : REMOVED_WORDS}</span>
                    </span>
                  </button>
                  {opens && <ArtefactRowMenu view={v} actions={actions} mayChange={mayChange} onOpen={() => openOne(v)} />}
                </li>
              )
            })}
          </ul>
        )}
        {deleted.length > 0 && (
          <div className="mt-2 border-t border-border-subtle pt-2">
            <button type="button" aria-expanded={deletedOpen} onClick={() => setDeletedOpen(!deletedOpen)}
              className={`flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-small font-medium text-text-secondary hover:bg-surface-hover max-sm:min-h-11 ${FOCUS_RING_INSET}`}>
              {deletedOpen ? <ChevronDown size={14} aria-hidden className="text-text-muted" /> : <ChevronRight size={14} aria-hidden className="text-text-muted" />}
              Recently deleted · {deleted.length}
            </button>
            {deletedOpen && (
              <ul aria-label="Recently deleted">
                {deleted.map(v => (
                  <li key={v.id} className="flex items-start gap-3 px-2 py-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-border-strong text-text-muted">
                      <ArtefactKindIcon kind={v.kind} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-small text-text-secondary">{v.title}</span>
                      <span className="block text-micro text-text-muted">{deletedWords(v)}</span>
                    </span>
                    {mayChange && <Button type="button" variant="secondary" size="sm" onClick={() => actions.restore(v)}>Restore</Button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </>
    )
  }
  const first = data?.artefacts[0]
  const label = first ? copyItemLabel(actions.copyChoice(first)) : 'Copy to…'
  return (
    <>
      <div className="fixed inset-0 z-30 bg-scrim sm:hidden" onClick={onClose} />
      <section role="dialog" aria-label="Artefacts in this conversation" data-testid="conversation-artefacts"
        className="z-40 border border-border bg-popover shadow-pop max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-xl max-sm:p-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:absolute sm:right-3 sm:top-[60px] sm:w-[372px] sm:max-w-[calc(100%-1.5rem)] sm:rounded-xl sm:p-3">
        <span aria-hidden className="mx-auto mb-1 mt-0.5 block h-1 w-9 rounded-full bg-border sm:hidden" />
        <div className="flex items-center gap-2 px-2 pb-2">
          <h2 className="min-w-0 flex-1 text-small font-medium text-text-primary">Artefacts in this conversation</h2>
          <span className="shrink-0 text-micro text-text-muted">Last updated first</span>
          <button type="button" aria-label="Close" title="Close" onClick={onClose}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover hover:text-text-primary ${FOCUS_RING} max-sm:h-10 max-sm:w-10`}>
            <X size={16} aria-hidden />
          </button>
        </div>
        {body}
        <p className="px-2 pt-2 text-micro text-text-muted">They go with the conversation. {label} makes a lasting copy in Files.</p>
      </section>
    </>
  )
}

/**
 * The conversation's artefacts in its thread: the ⋯ menu's "Artefacts · n", the list it opens, and the cards, each
 * opening the artefact's own view with the chat panel as the person left it.
 */
export function useArtefactsEntry(conversationId: string, mayChange: boolean) {
  const { data } = useConversationArtefacts(conversationId)
  const actions = useArtefactActions(conversationId)
  const [open, setOpen] = useState(false)
  const { target, open: openView } = useFileViewer()
  const showing = target?.kind === 'artefact' ? target.id : null
  return {
    item: { count: data?.artefacts.length ?? 0, onOpen: () => setOpen(true) },
    panel: (
      <>
        {open && <ConversationArtefactsPanel conversationId={conversationId} mayChange={mayChange} actions={actions} onClose={() => setOpen(false)} />}
        {actions.dialogs}
      </>
    ),
    cards: data ? {
      views: data.artefacts,
      render: (views: ArtefactView[]) => views.map(v => (
        <ArtefactCardWithShare key={v.id} view={v} showing={showing === v.id} onShare={() => actions.share(v)}
          onOpen={() => openView({ kind: 'artefact', id: v.id, from: { kind: 'conversation' } })} />
      )),
    } : undefined,
  }
}
