import { useState, type ReactNode } from 'react'
import { Archive, ArrowLeftRight, Check, CircleHelp, CircleX, CornerDownRight, MessageSquare, MessageSquareReply, Pencil, Play, Plus, Square, ThumbsDown, ThumbsUp, UserRound } from 'lucide-react'
import type { ActivityIcon, ActivityLine } from './taskActivityWords'
import { whenText } from './taskRunLines'
import { EmptyState } from '../primitives/EmptyState'
import { FOCUS_RING } from '../primitives/controlStyles'

const ICON: Record<ActivityIcon, ReactNode> = {
  created: <Plus size={13} aria-hidden />,
  edited: <Pencil size={13} aria-hidden />,
  moved: <ArrowLeftRight size={13} aria-hidden />,
  assigned: <UserRound size={13} aria-hidden />,
  started: <Play size={13} aria-hidden />,
  finished: <Check size={13} aria-hidden className="text-success" />,
  failed: <CircleX size={13} aria-hidden className="text-danger" />,
  stopped: <Square size={12} aria-hidden />,
  steered: <CornerDownRight size={13} aria-hidden />,
  approved: <ThumbsUp size={13} aria-hidden />,
  denied: <ThumbsDown size={13} aria-hidden />,
  comment: <MessageSquare size={13} aria-hidden />,
  archived: <Archive size={13} aria-hidden />,
  asked: <CircleHelp size={13} aria-hidden />,
  answered: <MessageSquareReply size={13} aria-hidden />,
}

export interface TaskActivityListProps {
  lines: ActivityLine[]
  /** Opens the line's tab: Runs at its run, Comments at its comment. */
  onOpen?: (opens: NonNullable<ActivityLine['opens']>) => void
  /** Draws a line's question under it, once it is opened. */
  renderQuestion?: (questionId: string, close: () => void) => ReactNode
  /** Older lines exist: *Show earlier activity*. */
  onMore?: () => void
  loading?: boolean
  now?: Date
  /** What an empty list and the line under it say, where it isn't a task's. */
  emptyText?: string
  footnote?: string
}

/** A task's activity (T0, the Activity tab): newest first, one line each; a run's or a comment's line opens its tab. */
export function TaskActivityList({
  lines, onOpen, renderQuestion, onMore, loading, now = new Date(), emptyText = 'Nothing has happened to this task yet.',
  footnote = "Newest first. Everything that happened to the task; a run's steps are in Runs, a comment's words in Comments.",
}: TaskActivityListProps) {
  const [shown, setShown] = useState<string | null>(null)
  if (loading && lines.length === 0) return <p className="text-small text-text-muted">Loading…</p>
  if (lines.length === 0) return <EmptyState variant="inline" title={emptyText} />
  return (
    <div className="space-y-2">
      <ol aria-label="Activity" className="space-y-0.5">
        {lines.map(l => (
          <li key={l.id} data-testid="activity-line" className="py-1 text-small text-text-secondary">
            <div className="flex items-start gap-2">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center text-text-muted">{ICON[l.icon]}</span>
            {/* Its button stays whole at the end of a line cut short. */}
            <span className="min-w-0 flex-1 break-words lg:flex">
              <span className="min-w-0 lg:truncate">{l.text}</span>
              {l.questionId && renderQuestion && (
                <span className="lg:shrink-0 lg:whitespace-pre">
                  {' · '}
                  <button type="button" aria-expanded={shown === l.id} onClick={() => setShown(was => (was === l.id ? null : l.id))} className={`text-link hover:underline ${FOCUS_RING}`}>
                    {shown === l.id ? 'Hide the question' : 'See the question'}
                  </button>
                </span>
              )}
              {l.opens && onOpen && (
                <span className="lg:shrink-0 lg:whitespace-pre">
                  {' · '}
                  <button type="button" onClick={() => onOpen(l.opens!)} className={`text-link hover:underline ${FOCUS_RING}`}>
                    {l.opens.tab === 'runs' ? 'See in Runs' : 'See in Comments'}
                  </button>
                </span>
              )}
            </span>
            <span className="shrink-0 text-micro leading-5 text-text-muted">{whenText(l.at, now)}</span>
            </div>
            {l.questionId && shown === l.id && renderQuestion?.(l.questionId, () => setShown(null))}
          </li>
        ))}
      </ol>
      {onMore && (
        <button type="button" onClick={onMore} disabled={loading} className="text-small text-text-secondary not-disabled:hover:text-text-primary disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none">
          {loading ? 'Loading…' : 'Show earlier activity'}
        </button>
      )}
      <p className="text-micro text-text-muted">{footnote}</p>
    </div>
  )
}
