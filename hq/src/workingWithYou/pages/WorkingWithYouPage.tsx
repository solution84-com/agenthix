import { useId, useRef, useState, type FormEvent } from 'react'
import { getWorkingWithYou, saveWorkingWithYou, useQuery } from 'wasp/client/operations'
import { isFinal, ShowAttention, useBackgroundRead } from '@agenthix/ui/attention'
import { Button, FOCUS_RING, Textarea } from '@agenthix/ui/primitives'
import { pressFailureAnd, tryAgain } from '../../shared/failureWords'
import { draftIn, useCommentDraft } from '../../projects/commentDraft'
import { tooLongWords } from '../../questions/questionWords'
import { SettingsSubpage } from '../../settings/pages/SettingsSubpage'
import { TEXT_MAX } from '../words'

type Text = 'aroundWhen' | 'howToWork'

const changedText = (iso: string) => {
  const d = new Date(iso)
  return `Changed ${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
}

/** Two short texts the person writes for agents, and the exact words agents get (Y1, Y2). */
export function WorkingWithYouPage() {
  const query = useQuery(getWorkingWithYou)
  const read = useBackgroundRead(query, { what: 'Working with you' })
  const data = query.data
  return (
    <SettingsSubpage title="Working with you">
      <div className="space-y-6">
        <div>
          <h1 className="text-h1 font-medium text-text-primary">Working with you</h1>
          <p className="mt-0.5 text-small text-text-secondary">When you’re around, and how to work with you. Change it here, or ask an agent of yours that is connected to Agenthix.</p>
        </div>
        {read.nudge}
        {query.isLoading && <p className="text-body text-text-muted">Loading…</p>}
        {data && (
          <>
            <OneText reread={() => query.refetch()} of="aroundWhen" title="When you’re around" text={data.aroundWhen} changedAt={data.aroundWhenChangedAt}
              hint="Everyone in your organisation sees this, and so do agents." example="Such as: Usually 9 to 7, Monday to Friday. Away until 5 January." />
            <OneText reread={() => query.refetch()} of="howToWork" title="How to work with you" text={data.howToWork} changedAt={data.howToWorkChangedAt}
              hint="Agents are given this whenever they work for you or ask you something. Don’t put anything private here, because an agent could repeat it to others."
              example="Such as: Ask one question at a time, with a recommendation." />
            <section aria-labelledby="told" className="space-y-2">
              <h2 id="told" className="text-body font-medium text-text-primary">What agents are told</h2>
              <p className="whitespace-pre-wrap break-words rounded-xl bg-surface-2 px-4 py-3 text-body text-text-primary">
                {data.told ?? 'Nothing yet. Write either text and its words show here.'}
              </p>
            </section>
          </>
        )}
      </div>
    </SettingsSubpage>
  )
}

function OneText({ of, title, text, changedAt, hint, example, reread }: { of: Text; title: string; text: string | null; changedAt: string | null; hint: string; example: string; reread: () => Promise<unknown> }) {
  const id = useId()
  const [busy, setBusy] = useState(false)
  // What they are writing, kept while they look elsewhere, with the words they wrote it from; empty while it is only shown.
  const [kept, keep] = useCommentDraft(`working-with-you:${of}`)
  const writing = kept ? JSON.parse(kept) as { words: string; from: string } : null
  const draft = writing?.words ?? null
  const write = (words: string, from: string) => keep(JSON.stringify({ words, from }))
  // Saying what they wrote is their own save, whose answer was lost.
  const elsewhere = !busy && writing !== null && writing.from !== (text ?? '') && writing.words.trim() !== (text ?? '')
  const tooLong = (draft?.trim().length ?? 0) - TEXT_MAX
  const [saved, setSaved] = useState(false)
  const [failed, setFailed] = useState<{ words: string; retry?: () => void } | null>(null)
  const change = useRef<HTMLButtonElement>(null)
  const form = useRef<HTMLFormElement>(null)
  // Still being written when the page opened: it doesn't take the focus.
  const [cameBack, setCameBack] = useState(() => draftIn(`working-with-you:${of}`) !== '')

  function close() {
    keep('')
    // The form's buttons go with it: Change, which comes back, has the focus.
    requestAnimationFrame(() => change.current?.focus())
  }
  function closeFailed() {
    setFailed(null)
    // Save is off once it was changed elsewhere, so the dialog had nowhere to give the focus back to.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) form.current?.querySelector<HTMLElement>('[data-elsewhere], textarea')?.focus()
    })
  }
  async function save(words: string, from: string) {
    if (busy) return
    setBusy(true)
    setFailed(null)
    try {
      await saveWorkingWithYou({ [of]: words, from: { [of]: from } })
      setSaved(true)
      close()
    } catch (err) {
      setFailed({ words: pressFailureAnd(err), ...tryAgain(err, () => void save(words, from)) })
      // Changed elsewhere: what it says now shows above what they wrote, and they decide.
      if (isFinal(err)) await reread()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-2">
      <h2 id={`${id}-title`} className="text-body font-medium text-text-primary">{title}</h2>
      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
        <p id={`${id}-hint`} className="text-small text-text-muted">{hint}</p>
        {draft === null ? (
          <>
            {text ? <p className="whitespace-pre-wrap break-words text-body text-text-primary">{text}</p> : <p className="text-body text-text-secondary">Nothing yet. {example}</p>}
            {text && changedAt && <p className="text-small text-text-muted">{changedText(changedAt)}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <Button ref={change} type="button" variant="secondary" className="max-sm:min-h-11" aria-label={`${text ? 'Change' : 'Write'}: ${title}`}
                onClick={() => { setSaved(false); setCameBack(false); write(text ?? '', text ?? '') }}>{text ? 'Change' : 'Write'}</Button>
              <p role="status" className="text-small text-text-secondary">{saved ? 'Saved. Agents are given it the next time they work with you.' : ''}</p>
            </div>
          </>
        ) : (
          <form ref={form} onSubmit={(e: FormEvent) => { e.preventDefault(); void save(draft, writing!.from) }} className="space-y-3">
            {elsewhere && (
              <div role="status" data-elsewhere tabIndex={-1} className={`space-y-2 rounded-lg border border-border p-3 text-small text-text-secondary ${FOCUS_RING}`}>
                <p className="font-medium">It was changed somewhere else while you were writing. {text ? 'It now says:' : 'It is empty now.'}</p>
                {text && <p className="whitespace-pre-wrap break-words">{text}</p>}
                <Button type="button" variant="secondary" size="sm" className="max-sm:min-h-11" disabled={tooLong > 0}
                  onClick={() => { write(draft, text ?? ''); void save(draft, text ?? '') }}>Save mine instead</Button>
              </div>
            )}
            <Textarea autoFocus={!cameBack} rows={5} value={draft} onChange={e => write(e.target.value, writing!.from)} aria-invalid={tooLong > 0} aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint ${id}-left`} />
            <p id={`${id}-left`} className="text-small text-text-muted">{draft.trim().length} of {TEXT_MAX} characters</p>
            <p role="status" className="text-small text-danger empty:hidden">{tooLong > 0 ? tooLongWords(tooLong, TEXT_MAX) : ''}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="max-sm:min-h-11" aria-busy={busy} disabled={elsewhere || tooLong > 0 || draft.trim() === (text ?? '')}>{busy ? 'Saving…' : 'Save'}</Button>
              <Button type="button" variant="secondary" className="max-sm:min-h-11" onClick={close}>Cancel</Button>
            </div>
          </form>
        )}
      </div>
      <ShowAttention kind="alert" title="It was not saved" text={failed?.words} retry={failed?.retry} onClose={closeFailed} />
    </section>
  )
}
