import { useEffect, useRef, useState } from 'react'
import { Crosshair, Info } from 'lucide-react'
import { COMMENT_CAPS, type CommentPart } from '@agenthix/core'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD } from '@agenthix/ui/primitives'
import { partName, partQuote } from '../commentWords'
import type { FormResult } from '../hooks/useCommentActions'
import { SMALL_BUTTON } from './CommentRow'

/**
 * ＋ Add's form (the reference's 03 B, D and F): what the picked part is, its quoted text exactly as it will be posted,
 * the words, and Add, which posts it at once for everyone who sees the file. A part a page proposed is marked, in a plain
 * line, "Picked on the page: ‘…’" with its quoted text exactly as it will be posted (security rule 13): every pick on a
 * page is made inside it, so the mark is a fact, not a warning; nothing is posted without the person's Add. Not saved,
 * it says so here, keeps the words and offers Retry. With no part picked yet it asks for one.
 */
export function AddCommentForm({ picked, fromPage, posted, phone, editing, onAdd, onCancel }: {
  picked: CommentPart | null
  fromPage: boolean
  /** "Posted at once. Everyone who sees this file can read it." */
  posted: string
  phone: boolean
  /** Editing a comment's words in place of adding one. */
  editing?: { says: string }
  onAdd: (says: string) => Promise<FormResult>
  onCancel: () => void
}) {
  const [words, setWords] = useState(editing?.says ?? '')
  const [status, setStatus] = useState<{ kind: 'saving' } | { kind: 'failed'; words: string } | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (picked || editing) field.current?.focus() }, [picked, editing])

  const add = async () => {
    const says = words.trim()
    if (!says || !(picked || editing) || status?.kind === 'saving') return
    setStatus({ kind: 'saving' })
    const result = await onAdd(says)
    setStatus(result.ok ? null : { kind: 'failed', words: result.words })
    if (result.ok) setWords('')
  }
  const quote = picked && partQuote(picked)
  const saving = status?.kind === 'saving'

  return (
    <div className="rounded-xl border border-border bg-card p-3" data-testid="add-comment-form">
      <div className="flex items-center gap-2 pb-1.5">
        <Crosshair size={16} aria-hidden className="text-text-muted" />
        <span className="min-w-0 flex-1 truncate text-small font-medium text-text-primary">
          {editing ? 'Edit the comment' : picked ? partName(picked) : phone ? 'Tap the part this is about' : 'Pick the part this is about'}
        </span>
      </div>
      {fromPage && picked ? (
        <p className="line-clamp-3 whitespace-pre-wrap break-words pb-2 text-micro text-text-muted" data-testid="picked-in-page">
          {quote ? <>Picked on the page: ‘<span data-testid="picked-quote">{quote}</span>’.</> : `Picked on the page: ${partName(picked)}.`}
        </p>
      ) : quote && <p className="line-clamp-3 whitespace-pre-wrap break-words pb-2 text-micro text-text-muted" data-testid="picked-quote">{quote}</p>}
      <textarea
        ref={field}
        aria-label={editing ? 'The comment' : 'What should change'}
        placeholder="Write what should change…"
        value={words}
        maxLength={COMMENT_CAPS.words}
        disabled={!picked && !editing}
        onChange={e => setWords(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void add() } }}
        rows={3}
        className={`block w-full resize-none rounded-lg px-3 py-2 text-body ${FIELD}`}
      />
      {status?.kind === 'failed' && (
        <p role="status" className="flex items-start gap-1 pt-2 text-micro text-text-primary">
          <Info size={13} aria-hidden className="mt-px shrink-0" /><span>Not saved. {status.words ? `${status.words} ` : ''}Your words are kept; try again.</span>
        </p>
      )}
      {saving && <p role="status" className="pt-2 text-micro text-text-muted">Saving…</p>}
      {!editing && <p className="pt-2 text-micro text-text-muted">{posted}</p>}
      <div className="flex items-center justify-end gap-2 pt-2">
        <button type="button" onClick={onCancel} className={`${SMALL_BUTTON(phone)} ${BUTTON_SECONDARY}`}>Cancel</button>
        <button type="button" disabled={!words.trim() || (!picked && !editing) || saving} onClick={() => void add()} className={`${SMALL_BUTTON(phone)} ${BUTTON_PRIMARY} disabled:cursor-not-allowed disabled:opacity-40`}>
          {status?.kind === 'failed' ? 'Retry' : editing ? 'Save' : 'Add'}
        </button>
      </div>
    </div>
  )
}
