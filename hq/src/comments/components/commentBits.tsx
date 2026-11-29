import { useState, type MouseEvent, type ReactNode } from 'react'
import { MoveRight, Send } from 'lucide-react'
import type { CommentReplyView } from '@agenthix/core'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { AuthedAgentAvatar } from '../../shared/components/AuthedAgentAvatar'
import { AuthedPersonAvatar } from '../../people/AuthedPersonAvatar'
import { partName, timeWords } from '../commentWords'
import type { CommentPerson } from '../hooks/useCommentPeople'

export const SMALL_BUTTON = (phone: boolean) => `inline-flex items-center gap-1 rounded-button ${phone ? 'min-h-11 px-3' : 'px-2.5 py-1'} text-micro font-button ${FOCUS_RING}`

/** A comment's number, as on its pin: ink when open, an outline once resolved. */
export function CommentNumber({ n, resolved }: { n: number; resolved?: boolean }) {
  const look = resolved ? 'border border-border-strong text-text-muted' : 'bg-text-primary text-surface-1'
  return <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-micro font-medium leading-none ${look}`}>{n}</span>
}

/** A small outlined mark. Words, never colour alone. */
export function CommentTag({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-strong px-1.5 py-px text-micro font-medium text-text-primary">
      {icon}{children}
    </span>
  )
}

export function AuthorPicture({ person }: { person: CommentPerson }) {
  if (person.kind === 'agent') return <AuthedAgentAvatar name={person.name} avatarUrl={person.avatarUrl} size="sm" />
  return <AuthedPersonAvatar person={{ userId: person.id ?? person.name, name: person.name, avatarUrl: person.avatarUrl }} size="sm" />
}

/** "sent to Launch plan", one line per conversation it went to. */
export function SentLines({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null
  return (
    <>
      {lines.map(line => (
        <p key={line} className="mt-1 flex flex-wrap items-center gap-1.5 text-micro text-text-muted">
          <Send size={12} aria-hidden /><span>{line}</span>
        </p>
      ))}
    </>
  )
}

/**
 * "moved from line 12 · “Standard delivery”": an agent's reply that moved the comment, with the part's old text; or
 * "removed the part · “Standard delivery”" for one that said its change removed it.
 */
export function MovedFrom({ moved }: { moved: NonNullable<CommentReplyView['movedFrom']> }) {
  const where = moved.part.kind === 'lines' || moved.part.kind === 'block' ? `line ${moved.part.lines[0]}` : partName(moved.part, 40)
  const old = partName(moved.part, 60)
  return (
    <p className="mt-1 flex items-start gap-1 text-micro text-text-muted">
      <MoveRight size={12} aria-hidden className="mt-px shrink-0" />
      {moved.removed
        ? <span>removed the part{old ? ` · “${old}”` : ''}</span>
        : <span>moved from {where}{old && old !== where ? ` · “${old}”` : ''}</span>}
    </p>
  )
}

/**
 * One entry of a thread: its author's picture and name, when, the words (or "replied in a conversation"), a move, and
 * for the comment itself each conversation it was sent to.
 */
export function ThreadEntry({ person, at, says, moved, sent = [] }: {
  person: CommentPerson
  at: string
  says: string | null
  moved?: CommentReplyView['movedFrom']
  sent?: string[]
}) {
  return (
    <div className="flex items-start gap-2.5" data-testid="thread-entry">
      <AuthorPicture person={person} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-small font-medium text-text-primary">{person.name}</span>
          <span className="text-micro text-text-muted">{timeWords(at)}</span>
        </div>
        {says === null
          ? <p className="pt-0.5 text-small text-text-secondary">replied in a conversation</p>
          : <p className="whitespace-pre-wrap break-words pt-0.5 text-small text-text-primary">{says}</p>}
        {moved && <MovedFrom moved={moved} />}
        <SentLines lines={sent} />
      </div>
    </div>
  )
}

/**
 * The one state chip of a tile ("Unpinned", from `fileStateWords`): hovering, focusing or pressing it shows why under
 * the tile's first line, so a phone, which has no hover, reads it too.
 */
export function useStateChip(flag: { tag: string; why: string } | null, icon: ReactNode) {
  const [pressed, setPressed] = useState(false)
  const [hover, setHover] = useState(false)
  if (!flag) return { chip: null, words: null }
  const shown = pressed || hover
  const press = (e: MouseEvent) => { e.stopPropagation(); setPressed(!pressed) }
  const chip = (
    <button type="button" aria-expanded={shown} aria-label={`${flag.tag}: why`} onClick={press}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setHover(true)} onBlur={() => setHover(false)}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-2 py-px text-micro text-text-secondary max-lg:min-h-7 ${FOCUS_RING}`}>
      {icon}{flag.tag}
    </button>
  )
  const words = shown ? (
    <p role="note" data-testid="comment-state-words" className="mt-1.5 rounded-lg border border-border-strong bg-surface-1 px-2.5 py-2 text-micro text-text-secondary shadow-card-hover">
      {flag.why}
    </p>
  ) : null
  return { chip, words }
}
