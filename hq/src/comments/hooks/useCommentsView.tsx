import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { COMMENT_CAPS, commentFileKey, type CommentPart, type CommentTarget, type CommentView, type FileKind } from '@agenthix/core'
import { rendererTakesComments, type RendererComments } from '@agenthix/ui/files'
import { numbersOf, partName } from '../commentWords'
import { useTrayState, type CommentTray } from '../commentTray'
import { CommentsSource, LiveCommentsPanel } from '../components/LiveCommentsPanel'
import { LivePinCard } from '../components/PinCard'
import type { CommentsTab } from '../components/CommentsPanel'
import type { CommentMention } from '../components/CommentMention'
import type { FileCommentsResult } from '../reading'

/** The full-screen view's one right panel (comments spec section 6): Comments or Chat, never both, or closed. */
export type PanelMode = 'chat' | 'comments' | null

export type CommentsInView = {
  /** What is open takes comments: the bar shows *Comments · n*. */
  available: boolean
  count: number
  mode: PanelMode
  setMode: (mode: PanelMode) => void
  toggleComments: () => void
  /**
   * For the renderer of a file of this kind, while Comments mode is on. `drawnFingerprint`: the file as it was drawn;
   * when the comments' read says the file is another now, no pin is drawn on what is shown, and nothing is picked.
   */
  frameFor: (kind: FileKind | undefined, drawnFingerprint?: string) => RendererComments | undefined
  /**
   * The panel to draw while Comments mode is on, for what is open (its kind once known); `onShowNew` opens the file
   * again when what is drawn is older than its comments.
   */
  panelFor: (kind: FileKind | undefined, drawnFingerprint?: string, onShowNew?: () => void) => ReactNode
  /** Reads the comments for the bar's count and the pins; drawn anywhere in the view, it draws nothing. */
  source: ReactNode
  tray: CommentTray
  /** Escape, before the view's own: closes the pin's card, the Add form, or the thread (letting go of its comment), then the panel. True when it took the key. */
  escape: () => boolean
}

/**
 * The drawn file is older than the comments' view of it: an agent (or anyone) changed it after it was opened. Only
 * when both fingerprints are known and differ; an artefact's drawn file has none, so it is never said there.
 */
export function drawnIsOlder(data: FileCommentsResult | undefined, drawnFingerprint: string | undefined): boolean {
  return !!drawnFingerprint && data?.file.state === 'ready' && !!data.file.fingerprint && data.file.fingerprint !== drawnFingerprint
}

export type Adding = { part: CommentPart | null; fromPage: boolean } | null

/** The panel's state, owned by the view so it outlasts switching to Chat and back. */
export type PanelState = {
  tab: CommentsTab
  thread: string | null
  selected: string | null
  adding: Adding
  editing: string | null
  lost: readonly string[]
  /** The pin whose card is open: its comments, beside the pin, or on a phone in the sheet. */
  card: readonly string[] | null
}

/**
 * Everything Comments mode adds to the full-screen view (comments spec sections 4 to 6, *Screens*): the comments on
 * what is open, the panel with its list, thread and Add form, the pins handed to the renderer, Mention putting a
 * comment in the pinned chat's box (Comments stays open, so several go in one message), and a comment opened from a chip or a link. For anything that takes no comments,
 * the view is as it would be without them, and nothing of comments is read.
 */
export function useCommentsView({ file, phone, initialMode, initialComment }: {
  file: CommentTarget | null
  phone: boolean
  initialMode: PanelMode
  initialComment?: string
}): CommentsInView {
  const available = !!file
  const [mode, setModeState] = useState<PanelMode>(initialMode)
  const [state, setState] = useState<PanelState>({
    tab: 'open', thread: initialComment ?? null, selected: initialComment ?? null, adding: null, editing: null, lost: [], card: null,
  })
  const [data, setData] = useState<FileCommentsResult | undefined>(undefined)
  const [asked, setAsked] = useState(0)
  useEffect(() => { if (initialComment && available) setModeState('comments') }, [initialComment, available])

  const patch = useCallback((p: Partial<PanelState>) => setState(s => ({ ...s, ...p })), [])
  const open = useMemo(() => (data?.open ?? []) as CommentView[], [data])
  const resolved = useMemo(() => (data?.resolved ?? []) as CommentView[], [data])
  const numbers = useMemo(() => numbersOf(open, resolved), [open, resolved])

  const fileKey = file ? commentFileKey(file) : null
  /** A chip's comment, opened here when it is on what this view has open; false otherwise (the viewer opens its file). */
  const openComment = useCallback((id: string, on: CommentTarget) => {
    if (!fileKey || commentFileKey(on) !== fileKey) return false
    setModeState('comments')
    patch({ thread: id, selected: id, adding: null, card: null })
    return true
  }, [patch, fileKey])
  const tray = useTrayState(openComment)

  const setMode = useCallback((next: PanelMode) => {
    setModeState(next)
    // Opening Comments reads them again: a place's file whose comments were never sent has no events.
    if (next === 'comments') setAsked(n => n + 1)
    else patch({ adding: null, card: null })
  }, [patch])
  const toggleComments = () => setMode(mode === 'comments' ? null : 'comments')
  // Closing the pin's card lets go of its comment too: no outline is left on the file (the owner, 28 Nov).
  const closeCard = useCallback(() => patch({ card: null, selected: null }), [patch])
  const deselect = useCallback(() => setState(s => (s.adding || (!s.selected && !s.card) ? s : { ...s, selected: null, card: null })), [])
  const openThread = useCallback((id: string) => patch({ card: null, thread: id, selected: id, tab: 'open' }), [patch])

  // A comment opened by a link may be resolved: its thread is under Resolved.
  useEffect(() => {
    if (state.thread && resolved.some(c => c.id === state.thread)) patch({ tab: 'resolved' })
  }, [state.thread, resolved, patch])

  const mentioned = useMemo(() => new Set(tray.comments.map(c => c.id)), [tray.comments])
  const mention: CommentMention = {
    has: id => mentioned.has(id),
    full: tray.comments.length >= COMMENT_CAPS.perMessage,
    onMention: c => tray.add({ id: c.id, n: numbers.get(c.id) ?? 0, name: partName(c.part, 32) }),
  }

  const frameFor = (kind: FileKind | undefined, drawnFingerprint?: string): RendererComments | undefined => (available && mode === 'comments' && rendererTakesComments(kind) ? {
    // Drawn on content older than the comments' view of it, a pin would sit where the file is now, on the old text. A
    // part an agent said it removed has no pin, so nothing else in the file takes it.
    pins: drawnIsOlder(data, drawnFingerprint) ? [] : open.filter(c => c.fileState !== 'missing' && !c.removed).map(c => ({ id: c.id, n: numbers.get(c.id) ?? 0, part: c.part, fileState: c.fileState, words: c.says })),
    selected: state.selected,
    picking: !!state.adding && !drawnIsOlder(data, drawnFingerprint),
    picked: state.adding?.part ?? null,
    onPick: (part, from) => patch({ adding: { part, fromPage: from === 'page' } }),
    // The pin opens its card and chooses its comment (wide beside the pin, on a phone in the sheet); pressed again, the
    // card closes and the comment is chosen no more.
    onPinPress: ids => patch(state.card && state.card[0] === ids[0]
      ? { card: null, selected: null }
      : { selected: ids[0] ?? null, tab: 'open', thread: null, card: ids }),
    onDeselect: deselect,
    onLost: lost => patch({ lost }),
    card: file && state.card && !state.adding && !phone ? {
      ids: state.card,
      node: <LivePinCard file={file} ids={state.card} numbers={numbers} selected={state.selected} onClose={closeCard} mention={mention} onOpenThread={openThread} />,
    } : null,
  } : undefined)

  const escape = () => {
    if (mode !== 'comments') return false
    if (state.card) { closeCard(); return true }
    if (state.adding || state.editing) { patch({ adding: null, editing: null }); return true }
    if (state.thread) { patch({ thread: null, selected: null }); return true }
    if (state.selected) { patch({ selected: null }); return true }
    setMode(null)
    return true
  }

  const panelFor = (kind: FileKind | undefined, drawnFingerprint?: string, onShowNew?: () => void) => (available && file && mode === 'comments' ? (
    <LiveCommentsPanel
      file={file} phone={phone} asked={asked} numbers={numbers} state={state} patch={patch}
      takesPicks={rendererTakesComments(kind)} drawnFingerprint={drawnFingerprint}
      older={drawnIsOlder(data, drawnFingerprint)}
      onShowNew={onShowNew && (() => { patch({ adding: null, lost: [] }); onShowNew(); setAsked(n => n + 1) })}
      onClose={() => setMode(null)} mention={mention}
      onDeselect={deselect} onCloseCard={closeCard} onOpenThread={openThread}
    />
  ) : null)

  const source = available && file ? <CommentsSource file={file} onData={setData} /> : null

  return { available, count: open.length, mode, setMode, toggleComments, frameFor, panelFor, source, tray, escape }
}
