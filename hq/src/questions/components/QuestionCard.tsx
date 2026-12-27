import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ChevronDown, ExternalLink } from 'lucide-react'
import { answerQuestion, dismissQuestion, getQuestion, questionNotForMe, reopenMyQuestion } from 'wasp/client/operations'
import { isFinal, ShowAttention } from '@agenthix/ui/attention'
import { Button, FOCUS_RING, FOCUS_RING_INSET, StatePill, Textarea, type PillTone } from '@agenthix/ui/primitives'
import { keepFocus } from '../../shared/keepFocus'
import { pressFailureAnd, tryAgain } from '../../shared/failureWords'
import { MarkdownMessage } from '../../shared/components/MarkdownMessage'
import { whenText } from '../../shared/components/RunsPanel/panelTime'
import { draftIn, setCommentDraft, useCommentDraft } from '../../projects/commentDraft'
import type { QuestionView } from '../operations'
import { ANSWER_MAX, labelsOf } from '../questionArgs'
import { answerWords, blocksWords, outcomeWords, questionFacts, takesWords, tooLongWords, type BadgeWords } from '../questionWords'

const LINK = `inline-flex items-center gap-1 rounded text-small text-link hover:underline max-sm:min-h-11 ${FOCUS_RING}`

/**
 * One question, answered where it is seen (Q3): its line opens it, and it holds why it was asked, its options and room
 * for the person's own words. Settled, it says what came of it, with Undo while that can be taken back. For anyone but
 * the person it is for, and in a closed project, it only says. What is written and not sent is kept while they look
 * elsewhere (`commentDraft.ts`), and an answer taken back is in the box again, to change.
 */
export function QuestionCard({ q, open, onToggle, onChanged, onActing, showProject = true }: {
  q: QuestionView
  open: boolean
  onToggle: () => void
  /** The question as an act left it. `refused`: somebody else changed it first, so it stays open here with what was written. */
  onChanged: (q: QuestionView, refused?: boolean) => void
  /** It is about to be acted on: a list that would drop it once it is settled keeps it, so that this card is there to say why one was refused. */
  onActing?: (q: QuestionView) => void
  showProject?: boolean
}) {
  const id = useId()
  const [optionBox, textBox] = [`question-option:${q.id}`, `question:${q.id}`]
  const [optionsKept, setOptions] = useCommentDraft(optionBox)
  const kept = optionsKept.split(',')
  const chosen = q.options.filter(o => kept.includes(o.id)).map(o => o.id)
  const [text, setText] = useCommentDraft(textBox)
  const [busy, setBusy] = useState(false)
  const [actedHere, setActedHere] = useState(false)
  const [failed, setFailed] = useState<{ title: string; words: string; retry?: () => void } | null>(null)
  const line = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const waiting = q.state === 'OPEN'
  const canAnswer = waiting && q.forMe && !q.closed
  const tooLong = text.trim().length - ANSWER_MAX
  const facts = questionFacts(q, { project: showProject }), blocks = blocksWords(q), takes = takesWords(q)

  // Settled elsewhere while they wrote: the box had the focus and is gone, the question's own line stays.
  const couldAnswer = useRef(canAnswer)
  useEffect(() => {
    if (couldAnswer.current && !canAnswer && open && document.activeElement === document.body) line.current?.focus({ preventScroll: true })
    couldAnswer.current = canAnswer
  }, [canAnswer, open])

  async function act(title: string, work: () => Promise<QuestionView>, done?: () => void) {
    if (busy) return
    setBusy(true)
    setFailed(null)
    setActedHere(true)
    onActing?.(q)
    try {
      onChanged(await work())
      done?.()
      // The pressed button goes with the form it was in; the question's own line stays. Unless they went on to something else meanwhile.
      if (document.activeElement === document.body || card.current?.contains(document.activeElement)) {
        line.current?.focus()
        keepFocus(line.current)
      }
    } catch (err) {
      setFailed({ title, words: pressFailureAnd(err), ...tryAgain(err, () => void act(title, work, done)) })
      // Refused because it is no longer as it is shown, such as in a project closed meanwhile.
      if (isFinal(err)) void getQuestion({ questionId: q.id }).then(now => { if (now) onChanged(now as QuestionView, true) }, () => {})
    } finally {
      setBusy(false)
    }
  }
  function closeFailed() {
    setFailed(null)
    // What was pressed may be gone by now: the question's own line stays.
    requestAnimationFrame(() => { if (document.activeElement === document.body) line.current?.focus() })
  }
  const answer = (e: FormEvent) => {
    e.preventDefault()
    void act('Your answer was not sent', () => answerQuestion({ questionId: q.id, optionIds: chosen, text: text.trim() || null }), () => { setText(''); setOptions('') })
  }
  const undo = () => act('It was not undone', () => reopenMyQuestion({ questionId: q.id }), () => {
    // Back as it was given, unless they have written something since.
    if (q.answer && !draftIn(textBox) && !draftIn(optionBox)) {
      setCommentDraft(textBox, q.answer.text ?? '')
      setCommentDraft(optionBox, q.answer.optionIds.join(','))
    }
    if (!open) onToggle()
  })

  return (
    <div ref={card}>
      <h3>
        <button ref={line} type="button" aria-expanded={open} aria-controls={id} onClick={onToggle}
          className={`flex min-h-11 w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface-2 ${FOCUS_RING_INSET}`}>
          <span className="min-w-0 flex-1">
            <span className={`block break-words text-body font-medium ${waiting ? 'text-text-primary' : 'text-text-secondary'}`}>{q.title}</span>
            {waiting && (blocks || takes || facts) && (
              <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-text-muted">
                {blocks && <Badge words={blocks} tone="warning" />}
                {takes && <Badge words={takes} tone="neutral" />}
                {facts && <span className="min-w-0 break-words">{facts}</span>}
              </span>
            )}
          </span>
          <ChevronDown size={16} aria-hidden className={`mt-1 shrink-0 text-text-muted ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      <div role="status" className="px-4 empty:hidden">
        {(!waiting || !q.forMe) && (
          <p className="pb-3 text-small text-text-secondary break-words whitespace-pre-wrap">{outcomeWords(q)}</p>
        )}
      </div>
      {q.mayUndo && (
        <div className="px-4 pb-3">
          <Button type="button" variant="secondary" size="sm" className="max-sm:min-h-11" aria-busy={busy}
            aria-label={`Undo: ${q.title}`} onClick={() => void undo()}>Undo</Button>
        </div>
      )}
      {actedHere && !waiting && !q.mayUndo && !q.closed && q.state !== 'CLOSED' && q.state !== 'WITHDRAWN' && (
        <p className="px-4 pb-3 text-small text-text-muted">Its agent has read this already, so it can’t be undone.</p>
      )}
      {open && (
        <div id={id} className="space-y-4 px-4 pt-1.5 pb-4">
          <MarkdownMessage content={q.why} className="max-w-[68ch] break-words text-body text-text-primary" />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-text-muted">
            <span className="break-words">Asked by {q.askedBy}, {whenText(q.createdAt)}</span>
            {q.task && showProject && <Link to={q.task.url} className={LINK}>{q.task.key} {q.task.title}</Link>}
            {q.askedAt && (
              <a href={q.askedAt} target="_blank" rel="noopener noreferrer" className={LINK}>
                Open where this was asked<ExternalLink size={13} aria-hidden />
              </a>
            )}
          </div>
          {waiting && q.closed && <p className="text-small text-text-secondary">{q.project.name} is closed, so this can’t be answered until one of its admins reopens it.</p>}
          {canAnswer && (
            <form onSubmit={answer} className="space-y-3">
              {q.options.length > 0 && <Options q={q} name={`${id}-option`} chosen={chosen} onChoose={ids => setOptions(ids.join(','))} disabled={busy} />}
              <div>
                <label htmlFor={`${id}-text`} className="mb-1 block text-small text-text-secondary">
                  {q.options.length === 0 ? 'Your answer' : chosen.length > 0 ? 'Add a note, if you like' : 'Or answer in your own words'}
                </label>
                <Textarea id={`${id}-text`} rows={3} value={text} onChange={e => setText(e.target.value)} aria-invalid={tooLong > 0} aria-describedby={`${id}-secret ${id}-long`} />
                <p id={`${id}-long`} role="status" className="mt-1 text-small text-danger empty:hidden">{tooLong > 0 ? tooLongWords(tooLong, ANSWER_MAX) : ''}</p>
                <p id={`${id}-secret`} className="mt-1 text-small text-text-muted">Don’t paste a password or a key here. Everyone who works in {q.project.name} can read your answer.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" className="max-sm:min-h-11" aria-busy={busy} disabled={(chosen.length === 0 && !text.trim()) || tooLong > 0}>{busy ? 'Sending…' : 'Answer'}</Button>
                <Button type="button" variant="secondary" className="max-sm:min-h-11" aria-busy={busy}
                  onClick={() => void act('It was not dismissed', () => dismissQuestion({ questionId: q.id }))}>Dismiss</Button>
                <Button type="button" variant="secondary" className="max-sm:min-h-11" aria-busy={busy} title="It is for someone else: the agent can ask them"
                  onClick={() => void act('It was not sent back', () => questionNotForMe({ questionId: q.id }))}>Not me</Button>
              </div>
            </form>
          )}
          {!canAnswer && (text.trim() || chosen.length > 0) && (
            <div className="text-small text-text-secondary">
              <p className="font-medium">You had written, and it was not sent:</p>
              <p className="whitespace-pre-wrap break-words">{answerWords({ optionIds: chosen, options: labelsOf(q.options, chosen), text: text.trim() })}</p>
            </div>
          )}
        </div>
      )}
      <ShowAttention kind="alert" title={failed?.title ?? ''} text={failed?.words} retry={failed?.retry} onClose={closeFailed} />
    </div>
  )
}

/** Short for the eye, in full for a screen reader. The spaces keep it apart from its neighbours in the button's name. */
function Badge({ words, tone }: { words: BadgeWords; tone: PillTone }) {
  return <StatePill tone={tone} className="relative"><span aria-hidden>{words.shown}</span><span className="sr-only"> {words.said}. </span></StatePill>
}

/** One answer, so one card: its options are rows in it, and the circle or the box says whether one or any may be chosen. */
function Options({ q, name, chosen, onChoose, disabled }: { q: QuestionView; name: string; chosen: readonly string[]; onChoose: (ids: string[]) => void; disabled: boolean }) {
  const rows = useRef<HTMLDivElement>(null)
  const change = (id: string, on: boolean) => onChoose(!q.several ? [id] : on ? [...chosen, id] : chosen.filter(c => c !== id))
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-1 text-small text-text-secondary"><span className="sr-only">{q.title}</span>{' '}{q.several ? 'Choose any that apply' : 'Choose one'}</legend>
      <div ref={rows} className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {q.options.map(o => (
          <label key={o.id} className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-surface-2 has-[:checked]:bg-surface-2">
            <input type={q.several ? 'checkbox' : 'radio'} name={name} value={o.id} checked={chosen.includes(o.id)} onChange={e => change(o.id, e.target.checked)} className="mt-1 size-4 shrink-0 accent-accent" />
            <span className="min-w-0">
              <span className="block break-words text-body text-text-primary">
                {o.label}{' '}{q.recommendedIds.includes(o.id) && <span className="ml-1 text-small font-medium text-link">Recommended</span>}
              </span>
              {o.detail && <span className="mt-0.5 block break-words text-small text-text-secondary">{o.detail}</span>}
            </span>
          </label>
        ))}
      </div>
      {!q.several && chosen.length > 0 && <button type="button" onClick={() => { onChoose([]); rows.current?.querySelector('input')?.focus() }} className={`mt-1 rounded text-small text-link hover:underline max-sm:min-h-11 ${FOCUS_RING}`}>Choose none of these</button>}
    </fieldset>
  )
}
