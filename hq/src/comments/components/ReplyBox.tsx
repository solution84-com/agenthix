import { useEffect, useState } from 'react'
import { Info, Send } from 'lucide-react'
import { getCommentSendWhere, useQuery } from 'wasp/client/operations'
import { COMMENT_CAPS, type CommentSendWhere, type CommentView } from '@agenthix/core'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD, PlainSelect } from '@agenthix/ui/primitives'
import { replyChoices, replyGoesWords } from '../commentWords'
import type { FormResult } from '../hooks/useCommentActions'
import { SMALL_BUTTON } from './commentBits'
import { MentionButton, type CommentMention } from './CommentMention'

/**
 * Under an open thread (the reference's 03 C): the reply box, saying where a reply goes, Mention and Resolve. A comment sent to
 * a conversation the person can read has its reply go there, as a message carrying the comment ("goes to Launch plan");
 * sent to several, the box asks which, the latest first; with none, the reply "stays on the comment". A reply that did
 * not post says so here with Retry, and keeps the words.
 */
export function ReplyBox({ comment, phone, mention, onReply, onResolve }: {
  comment: CommentView
  phone: boolean
  mention?: CommentMention
  onReply: (says: string, conversationId: string | null) => Promise<FormResult>
  onResolve: () => void
}) {
  const choices = replyChoices(comment)
  const [to, setTo] = useState<string | null>(choices[0]?.id ?? null)
  const [words, setWords] = useState('')
  const [failed, setFailed] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (to && !choices.some(c => c.id === to)) setTo(choices[0]?.id ?? null)
    if (!to && choices[0]) setTo(choices[0].id)
  }, [choices, to])

  const send = async () => {
    const says = words.trim()
    if (!says || saving) return
    setSaving(true)
    setFailed(null)
    const result = await onReply(says, to)
    setSaving(false)
    if (result.ok) setWords('')
    else setFailed(result.words)
  }
  // Fitted again when sent (rule 5): the box says when a reply goes into a place's channel rather than where it was sent.
  const { data: where } = useQuery(getCommentSendWhere, { conversationId: to ?? '', replyTo: comment.id }, { enabled: !!to })
  const fitted = where as CommentSendWhere | undefined
  const title = choices.find(c => c.id === to)?.title ?? 'its conversation'
  const goes = to ? replyGoesWords(title, fitted) : 'stays on the comment'

  return (
    <div className="mt-3" data-testid="reply-box">
      <textarea
        aria-label="Reply"
        placeholder="Reply…"
        value={words}
        maxLength={COMMENT_CAPS.words}
        onChange={e => setWords(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send() } }}
        rows={2}
        className={`block w-full resize-none rounded-lg px-3 py-2 text-small ${FIELD}`}
      />
      {choices.length > 1 ? (
        <label className="flex items-center gap-1 pt-1.5 text-micro text-text-muted">
          <Send size={12} aria-hidden /><span>goes to</span>
          <PlainSelect aria-label="Which conversation the reply goes to" value={to ?? ''} onChange={e => setTo(e.target.value)} className="text-micro">
            {choices.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
          </PlainSelect>
          {fitted?.kind === 'place' && <span>, in the {fitted.name} channel</span>}
          {fitted?.kind === 'private' && <span>, only to you</span>}
        </label>
      ) : (
        <p className="flex items-center gap-1 pt-1.5 text-micro text-text-muted"><Send size={12} aria-hidden /><span>{goes}</span></p>
      )}
      {fitted?.kind === 'refused' && !failed && (
        <p className="flex items-start gap-1 pt-1.5 text-micro text-text-muted">
          <Info size={13} aria-hidden className="mt-px shrink-0" /><span>{fitted.why}</span>
        </p>
      )}
      {failed && (
        <p role="status" className="flex items-start gap-1 pt-1.5 text-micro text-text-primary">
          <Info size={13} aria-hidden className="mt-px shrink-0" /><span>Not sent. {failed ? `${failed} ` : ''}Your words are kept.</span>
        </p>
      )}
      <div className="mt-2 flex items-center gap-1.5">
        <MentionButton comment={comment} mention={mention} phone={phone} />
        {comment.mayPost && <button type="button" onClick={onResolve} className={`${SMALL_BUTTON(phone)} ${BUTTON_SECONDARY}`}>Resolve</button>}
        <span className="flex-1" />
        <button type="button" disabled={!words.trim() || saving} onClick={() => void send()} className={`${SMALL_BUTTON(phone)} ${BUTTON_PRIMARY} disabled:cursor-not-allowed disabled:opacity-40`}>
          {saving ? 'Sending…' : failed ? 'Retry' : 'Reply'}
        </button>
      </div>
    </div>
  )
}
