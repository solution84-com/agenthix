import { useEffect, useMemo } from 'react'
import { commentFileKey, type CommentTarget, type CommentView } from '@agenthix/core'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { postedWords, seenByWords } from '../commentWords'
import { useCommentActions } from '../hooks/useCommentActions'
import { namesOf, useCommentPeople } from '../hooks/useCommentPeople'
import { useFileComments } from '../hooks/useFileComments'
import type { PanelState } from '../hooks/useCommentsView'
import type { FileCommentsResult } from '../reading'
import { CommentsBody } from './CommentsBody'
import type { CommentMention } from './CommentMention'
import { CommentsPanel } from './CommentsPanel'
import { LivePinCard } from './PinCard'

/**
 * Reads a file's comments for the view (the bar's count and the pins) and hands them up; draws nothing. Drawn only
 * with the flag on, so no screen asks hq about comments otherwise.
 */
export function CommentsSource({ file, onData }: { file: CommentTarget; onData: (data: FileCommentsResult | undefined) => void }) {
  return <Source key={commentFileKey(file)} file={file} onData={onData} />
}

function Source({ file, onData }: { file: CommentTarget; onData: (data: FileCommentsResult | undefined) => void }) {
  const { data } = useFileComments(file, true)
  useEffect(() => { onData(data) }, [data, onData])
  useEffect(() => () => onData(undefined), [onData])
  return null
}

/**
 * Comments mode's panel with what it reads and does: the comments (the same read as the source's, so one answer
 * serves both), the authors' names, and the person's actions. A first read that failed is the nudge in place of the
 * list (handler 7), retried quietly first; a list already shown stays while a later read fails.
 */
export function LiveCommentsPanel({ file, phone, asked, numbers, state, patch, takesPicks, drawnFingerprint, older, onShowNew, onClose, mention, onDeselect, onCloseCard, onOpenThread }: {
  file: CommentTarget
  phone: boolean
  /** Bumped each time Comments mode is opened: read again. */
  asked: number
  numbers: Map<string, number>
  state: PanelState
  patch: (p: Partial<PanelState>) => void
  takesPicks: boolean
  /** The fingerprint of the file the renderer drew, where its open answer gave one. */
  drawnFingerprint?: string
  /** What is drawn is older than the file the comments are read against: say so, with *Show the new version*. */
  older?: boolean
  onShowNew?: () => void
  onClose: () => void
  mention: CommentMention
  /** Lets go of the chosen comment: a press on an empty part of the list, or on the chosen card. */
  onDeselect: () => void
  onCloseCard: () => void
  onOpenThread: (id: string) => void
}) {
  const { query, data } = useFileComments(file, false)
  const { refetch } = query
  useEffect(() => { if (asked > 0) void refetch() }, [asked, refetch])
  const read = useBackgroundRead(query, { what: 'The comments' })
  const names = useMemo(() => (data ? namesOf([...(data.open as CommentView[]), ...(data.resolved as CommentView[])]) : null), [data])
  // Until the first answer, nothing is looked up: it will most likely carry the names.
  const people = useCommentPeople(data?.seenBy ?? null, !!data, names)
  const actions = useCommentActions(file, refetch)
  return (
    <CommentsPanel seenBy={seenByWords(data?.seenBy ?? null)} phone={phone} onClose={onClose}>
      {/* On a phone a pin's card is the sheet's: the compact card, with Open thread to the whole of it. */}
      {phone && state.card && !state.thread && !state.adding ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">
          <LivePinCard file={file} ids={state.card} numbers={numbers} phone selected={state.selected} onClose={onCloseCard} mention={mention} onOpenThread={onOpenThread} />
        </div>
      ) : <CommentsBody
        data={data} nudge={read.nudge} people={people} numbers={numbers} lost={state.lost} phone={phone}
        tab={state.tab} onTab={tab => patch({ tab, thread: null })}
        thread={state.thread} onThread={id => patch({ thread: id, ...(id ? { selected: id } : {}) })}
        selected={state.selected}
        adding={state.adding} takesPicks={takesPicks && !older}
        older={older ? { onShowNew } : undefined}
        onStartAdding={() => patch({ thread: null, card: null, tab: 'open', adding: state.adding ? null : { part: null, fromPage: false } })}
        onCancelAdding={() => patch({ adding: null })}
        posted={postedWords(data?.seenBy ?? null)}
        editing={state.editing} onEdit={id => patch({ editing: id })}
        actions={actions}
        fingerprint={drawnFingerprint}
        onAdded={() => patch({ adding: null })}
        mention={mention}
        onDeselect={onDeselect}
      />}
      {actions.dialog}
    </CommentsPanel>
  )
}
