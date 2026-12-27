import { useMemo } from 'react'
import type { FileKind } from '@agenthix/core'
import { FileFrame, withMarkdown, type RendererComments } from '@agenthix/ui/files'
import { Nudge, ReadFailure } from '@agenthix/ui/attention'
import { renderMarkdownIn } from '../../shared/components/MarkdownMessage'
import type { FramedArtefact } from '../rows'
import type { ArtefactOpenAnswer } from '../tickets'
import { frameAnswerOf, MISSING_WORDS, REMOVED_WORDS } from '../artefactWords'
import { notReadyWords } from '../opening'

/**
 * The frame's own header and facts line are left out here: the view's bar carries the title, where it was made and when
 * it changed, and its actions (artefacts spec section 6). The renderer and every state the frame words stay its own.
 */
const BARE_FRAME = '[&_[data-testid=file-frame-header]]:hidden [&_[data-testid=file-frame-band]]:hidden'

/**
 * What the artefact's view draws below its bar: the artefact through the renderer for its kind (a page through the
 * platform's wrapper, as `PageFrame` frames it), or, in place of it, why it can't be: deleted (with Restore for someone
 * who may), removed under the retention policy, its files missing, or HQ's relay not answering, with Try again.
 */
export function ArtefactBody({ view, shownView, redraw, answer, error, path, onReopen, onRestore, deletedWords = 'Deleted. It stays in Recently deleted for 30 days from when it was deleted.', commentsFor }: {
  view: FramedArtefact
  /** The record as it was when `answer` was asked for. */
  shownView: FramedArtefact | undefined
  /** The page stays open and is handed the files that changed (useArtefactOpen). */
  redraw?: { openedAt: string | null; changed: readonly string[] }
  answer: ArtefactOpenAnswer | undefined
  error: Error | undefined
  path: string
  onReopen: () => void
  /** Present for someone who may restore it. */
  onRestore?: () => void
  /** What a deleted one says, where it is not listed in Recently deleted. */
  deletedWords?: string
  /** Comments mode for the renderer of a file of this kind (comments spec section 4). */
  commentsFor?: (kind: FileKind | undefined) => RendererComments | undefined
}) {
  const registry = useMemo(() => withMarkdown(renderMarkdownIn(undefined)), [])
  const what = view.title
  if (!answer) {
    if (error) return <ReadFailure what={what} error={error} retry={onReopen} />
    return <p role="status" className="px-4 py-6 text-small text-text-muted">Opening…</p>
  }
  if (answer.state !== 'ready' && answer.state !== 'no-files-address') {
    if (answer.state === 'no-relay') return <ReadFailure what={what} retry={onReopen} because={notReadyWords('no-relay')} />
    const words = answer.state === 'deleted' ? deletedWords
      : answer.state === 'removed' ? `${REMOVED_WORDS}.`
        : answer.state === 'missing' ? `${MISSING_WORDS}.` : notReadyWords(answer.state)
    return (
      <div className="px-4 py-6" data-testid="artefact-not-shown">
        <Nudge place="content" title={words} action={answer.state === 'deleted' && onRestore ? { label: 'Restore', onClick: onRestore } : undefined} />
      </div>
    )
  }
  // The frame draws a new version afresh, so a page that stays keeps the version it was opened with.
  const frame = frameAnswerOf({ ...(shownView ?? view), ...(redraw && { updatedAt: redraw.openedAt }) }, answer)
  return (
    <div className={`flex h-full min-h-0 min-w-0 flex-1 flex-col ${BARE_FRAME}`} data-testid="artefact-body">
      <FileFrame
        answer={frame} name={path.split('/').pop() ?? path} registry={registry} onReopen={onReopen} changedFiles={redraw?.changed}
        comments={commentsFor?.(frame && (frame.state === 'ready' || frame.state === 'no-files-address') ? frame.facts.kind : undefined)}
      />
    </div>
  )
}
