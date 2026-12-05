import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from 'wasp/client/auth'
import { getArtefact, getConversation, useQuery } from 'wasp/client/operations'
import type { ConversationMessageEvent } from '@agenthix/core'
import { ReadFailure, isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { pressFailureWords } from '../../shared/failureWords'
import type { ConversationView } from '../../shared/conversations/protocol'
import type { ViewerTarget } from '../../storage/pages/viewer/viewerAddress'
import type { ArtefactView } from '../rows'
import { frameAnswerOf, inShownOrder, updatedWords } from '../artefactWords'
import { copyItemLabel } from '../copyChoice'
import { useArtefactEvents } from '../hooks/useArtefactEvents'
import { useArtefactOpen } from '../hooks/useArtefactOpen'
import { useConversationArtefacts } from '../hooks/useConversationArtefacts'
import { useArtefactActions } from '../hooks/useArtefactActions'
import { mayShare } from '../shareWords'
import { ArtefactBar } from './ArtefactBar'
import { ArtefactBody } from './ArtefactBody'
import { downloadsWhole } from './ArtefactMenu'
import { PinnedChat } from './PinnedChat'
import { chatLeftOpen, rememberChat } from './viewBarParts'
import { commentTargetOf } from '../../comments/commentWords'
import { CommentTrayContext } from '../../comments/commentTray'
import { useCommentsView } from '../../comments/hooks/useCommentsView'
import { PinButton } from '../../pins/components/PinButton'
import { useRecordOpen } from '../../navigation/useRecordOpen'

type ArtefactTarget = Extract<ViewerTarget, { kind: 'artefact' }>
type Shown = ArtefactView & { mayChange: boolean }

const kindOfFrame = (a: ReturnType<typeof frameAnswerOf>) => (a.state === 'ready' || a.state === 'no-files-address' ? a.facts.kind : undefined)

/** "Updated just now", kept current while the view is open. */
function useUpdated(iso: string | null): string {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => { setNow(new Date()) }, [iso])
  return updatedWords(iso, now)
}

/**
 * An artefact in a view of its own, full screen (artefacts spec sections 5 and 6, *Screens*; the reference's 01): no app
 * navigation, its bar, and the artefact drawn by its renderer, refreshed when the agent publishes again. Chat opens the
 * chat panel pinned to the artefact's conversation: open to begin with when it was opened from the conversation, as the
 * person left it last; closed from a list. While it is closed, Chat counts the messages written meanwhile.
 */
export function ArtefactViewer({ target, phone, onClose, onShow, onOpenConversation }: {
  target: ArtefactTarget
  phone: boolean
  onClose: (conversationId: string | null) => void
  /** Another artefact of the conversation, or one of its files, in the same view (replacing the address). */
  onShow: (target: ArtefactTarget) => void
  onOpenConversation: (conversationId: string) => void
}) {
  const { data: me } = useAuth()
  const read = useQuery(getArtefact, { artefactId: target.id })
  const view = read.data as Shown | undefined
  const readState = useBackgroundRead(read, { what: 'The artefact' })
  const conversationId = view?.conversationId ?? null
  const { data: conversation } = useQuery(getConversation, { conversationId: conversationId ?? '' }, { enabled: !!conversationId })
  const { data: list } = useConversationArtefacts(conversationId)
  const actions = useArtefactActions(conversationId)
  const [initialMode] = useState(() => (target.from.kind === 'conversation' && chatLeftOpen() ? 'chat' as const : null))
  const comments = useCommentsView({
    file: view && view.state === 'shown' ? commentTargetOf(target, view.entry) : null, phone, initialMode, initialComment: target.comment,
  })
  const { mode, setMode } = comments
  const escapeComments = useRef(comments.escape)
  escapeComments.current = comments.escape
  const [unseen, setUnseen] = useState(0)
  const path = target.file ?? view?.entry
  const opened = useArtefactOpen(view && view.state !== 'draft' ? view : null, target.file)

  const { refetch } = read
  const { reopen } = opened
  const onArtefact = useCallback((e: { artefactId: string }) => {
    if (e.artefactId === target.id) void refetch()
  }, [target.id, refetch])
  const modeNow = useRef(mode)
  modeNow.current = mode
  const onMessage = useCallback((e: ConversationMessageEvent) => {
    if (modeNow.current === 'chat') return
    if (e.message.role === 'PERSON' && e.message.authorId === me?.id) return
    setUnseen(n => n + 1)
  }, [me?.id])
  useArtefactEvents(conversationId, onArtefact, onMessage)
  // A deleted or restored artefact is asked for again: what it is now decides what the view shows.
  // Only a change from one known state to another: the record's first arrival opens it once, through its own ask.
  const state = view?.state
  const known = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!state) return
    const before = known.current
    known.current = state
    if (before && before !== state) reopen()
  }, [state, reopen])

  const toggleChat = () => {
    const next = mode === 'chat' ? null : 'chat'
    setMode(next)
    if (next === 'chat') setUnseen(0)
    rememberChat(next === 'chat')
  }

  // Escape closes the view, unless something open over it takes the key first (a menu, a dialog, the chat's own).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) return
      if (e.target instanceof Element && e.target.closest('[data-testid="pinned-chat"]')) return
      if (escapeComments.current()) return
      onClose(conversationId)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, conversationId])

  const updated = useUpdated(view?.updatedAt ?? null)
  // Opened when its viewer has read it (navigation L13); HQ keeps it only while it is one of the viewer's artefacts.
  useRecordOpen('ARTEFACT', view?.id)

  if (!view) {
    const failure = read.error && !read.data
      ? isFinal(read.error) ? <ReadFailure what="The artefact" final={`${pressFailureWords(read.error)} It may have gone with its conversation, or you can't read it.`} /> : readState.nudge
      : <p role="status" className="px-4 py-6 text-small text-text-muted">Opening…</p>
    return (
      <div className="flex h-full flex-col">
        <div className="flex h-14 shrink-0 items-center border-b border-border-subtle px-4">
          <button type="button" onClick={() => onClose(null)} className="rounded-lg px-3 py-1.5 text-small font-medium text-text-secondary hover:bg-surface-hover">Close</button>
        </div>
        {failure}
      </div>
    )
  }

  const shownInOrder = inShownOrder(list?.artefacts.filter(a => a.state === 'shown') ?? [])
  const at = shownInOrder.findIndex(a => a.id === view.id)
  const pager = at >= 0 && shownInOrder.length > 1 ? {
    at: at + 1, total: shownInOrder.length,
    onStep: (by: -1 | 1) => {
      const next = shownInOrder[at + by]
      if (next) onShow({ kind: 'artefact', id: next.id, from: target.from })
    },
  } : null
  const choice = actions.copyChoice(view)
  const live = view.state === 'shown'
  const copy = live ? { label: copyItemLabel(choice), onCopy: () => actions.copy(view) } : undefined
  const share = live && mayShare(view) ? { onShare: () => actions.share(view) } : undefined
  const download = !live ? undefined
    : target.file ? { hint: target.file, onDownload: () => actions.download(view, target.file) }
      : downloadsWhole(view) ? { hint: view.entry, onDownload: () => actions.download(view) } : undefined

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="artefact-view">
      <ArtefactBar
        view={view}
        file={target.file}
        onBackToArtefact={() => onShow({ kind: 'artefact', id: view.id, from: target.from })}
        conversationTitle={(conversation as ConversationView | undefined)?.title ?? null}
        onOpenConversation={() => onOpenConversation(view.conversationId)}
        updated={live ? updated : ''}
        pager={pager}
        copy={copy}
        share={share}
        chat={{ on: mode === 'chat', count: unseen, onToggle: toggleChat }}
        comments={comments.available ? { on: mode === 'comments', count: comments.count, onToggle: comments.toggleComments } : undefined}
        menu={{
          files: live ? view.files : [],
          onOpenFile: (file) => onShow({ kind: 'artefact', id: view.id, file, from: target.from }),
          download,
          onDelete: live && view.mayChange ? () => actions.remove(view) : undefined,
        }}
        onClose={() => onClose(view.conversationId)}
        phone={phone}
        // Only a shown artefact is one of Your artefacts, so only it can be pinned (L12).
        pin={live ? <PinButton kind="ARTEFACT" itemId={view.id} says={{ pin: `Pin ${view.title}`, unpin: `Unpin ${view.title}` }} /> : undefined}
      />
      <div className="flex min-h-0 flex-1">
        <div className={`relative flex min-w-0 flex-1 flex-col overflow-hidden ${phone ? 'px-1 py-1' : 'px-2 py-2'}`}>
          <ArtefactBody
            view={view} shownView={opened.shownView} answer={opened.answer} error={opened.error} path={path ?? view.entry}
            onReopen={reopen} onRestore={view.mayChange ? () => actions.restore(view) : undefined}
            commentsFor={comments.frameFor}
          />
        </div>
        {comments.source}
        {comments.panelFor(opened.answer && (opened.answer.state === 'ready' || opened.answer.state === 'no-files-address') ? kindOfFrame(frameAnswerOf(opened.shownView ?? view, opened.answer)) : undefined)}
        {mode === 'chat' && (
          <CommentTrayContext.Provider value={comments.tray}>
            <PinnedChat
              conversationId={view.conversationId} conversation={conversation as ConversationView | undefined} phone={phone}
              onClose={toggleChat} onLeft={() => onClose(null)}
            />
          </CommentTrayContext.Provider>
        )}
      </div>
      {actions.dialogs}
    </div>
  )
}
