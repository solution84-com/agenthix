import { useId, useState, type FormEvent } from 'react'
import { addProjectEvent, getEventDeciders, useQuery } from 'wasp/client/operations'
import { useAuth } from 'wasp/client/auth'
import { ShowAttention, useBackgroundRead } from '@agenthix/ui/attention'
import { Button, FormField, Input, Modal, NativeSelect, Textarea } from '@agenthix/ui/primitives'
import { useCommentDraft } from '../../projects/commentDraft'
import { tooLongWords } from '../../questions/questionWords'
import { randomId } from '../../shared/randomId'
import { pressFailureWords, tryAgain } from '../../shared/failureWords'
import { EVENT_TITLE_MAX, parseEvent, REASON_MAX, WRITTEN_KINDS, type WrittenKind } from '../eventArgs'
import { KIND_LABELS } from '../eventWords'
import type { EventView } from '../store'

type Draft = { id: string; kind: WrittenKind; title: string; reason: string; link: string; /** Empty: whoever adds it, or whoever the corrected decision names. */ decidedById: string }

const fresh = (corrects?: EventView): Draft => ({
  id: randomId(), kind: (corrects?.kind as WrittenKind | undefined) ?? 'DECISION', title: corrects?.title ?? '', reason: corrects?.reason ?? '',
  link: corrects?.link ?? '', decidedById: '',
})

/**
 * Adds an event, or one that replaces another. What is written is kept when the dialog is closed any way but Cancel, and
 * the draft has the event's own id, so a press repeated after a lost answer adds one.
 */
export function EventForm({ projectId, projectName, corrects, onClose, onAdded }: {
  projectId: string
  projectName: string
  corrects?: EventView
  onClose: () => void
  onAdded: (event: EventView) => void
}) {
  const id = useId()
  const { data: me } = useAuth()
  const [kept, keep] = useCommentDraft(`event:${corrects?.id ?? projectId}`)
  const [first] = useState(() => fresh(corrects))
  const draft = kept ? JSON.parse(kept) as Draft : first
  const why = (field: string) => (told?.field === field ? told.words : undefined)
  const set = (part: Partial<Draft>) => { setTold(null); keep(JSON.stringify({ ...draft, ...part })) }
  const [busy, setBusy] = useState(false)
  const [told, setTold] = useState<{ field: string; words: string } | null>(null)
  const [failed, setFailed] = useState<{ words: string; retry?: () => void } | null>(null)
  const deciders = useQuery(getEventDeciders, { projectId })
  const read = useBackgroundRead(deciders, { what: 'The people here' })

  const decision = draft.kind === 'DECISION'
  const over = { title: draft.title.trim().length - EVENT_TITLE_MAX, reason: draft.reason.trim().length - REASON_MAX }
  const wasDecision = corrects?.kind === 'DECISION'
  const others = (deciders.data ?? []).filter(p => p.userId !== me?.id)

  async function add() {
    if (busy) return
    const parsed = parseEvent(draft)
    if ('refusal' in parsed) {
      setTold({ field: parsed.field, words: `${parsed.refusal}.` })
      return document.getElementById(`${id}-${parsed.field}`)?.focus()
    }
    setTold(null)
    setBusy(true)
    setFailed(null)
    try {
      const event = await addProjectEvent({
        id: draft.id, projectId, kind: draft.kind, title: draft.title, reason: draft.reason, link: draft.link,
        ...(decision && draft.decidedById ? { decidedById: draft.decidedById } : {}), ...(corrects ? { replacesId: corrects.id } : {}),
      })
      keep('')
      onAdded(event)
    } catch (err) {
      setFailed({ words: pressFailureWords(err), ...tryAgain(err, () => void add()) })
    } finally {
      setBusy(false)
    }
  }
  const footer = (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" className="max-sm:min-h-11" onClick={() => { keep(''); onClose() }}>Cancel</Button>
        <Button type="submit" form={id} className="max-sm:min-h-11" aria-busy={busy} disabled={over.title > 0 || over.reason > 0}>
          {busy ? 'Adding…' : corrects ? 'Add the correction' : 'Add'}
        </Button>
      </div>
    </div>
  )
  return (
    <Modal open onClose={onClose} title={corrects ? 'Correct this event' : 'Add an event'} closeLabel="Close" bounded fullScreenBelow="sm" footer={footer}>
      <form id={id} noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void add() }} className="space-y-4">
        <p className="text-small text-text-secondary">
          {corrects
            ? 'This adds a new event. The old one stays, and says it was replaced.'
            : 'Something people would look up in three months. It can’t be edited or removed later, only corrected.'}
        </p>
        <FormField label="What it is" htmlFor={`${id}-kind`}>
          <NativeSelect id={`${id}-kind`} value={draft.kind} onChange={e => set({ kind: e.currentTarget.value as WrittenKind })}>
            {WRITTEN_KINDS.map(k => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
          </NativeSelect>
        </FormField>
        <FormField label={decision ? 'What was decided' : 'What happened'} htmlFor={`${id}-title`} error={over.title > 0 ? tooLongWords(over.title, EVENT_TITLE_MAX) : why('title')}>
          <Textarea id={`${id}-title`} rows={2} value={draft.title} aria-invalid={over.title > 0 || !!why('title')} onChange={e => set({ title: e.target.value })} />
        </FormField>
        <FormField label={decision ? 'Why' : 'Why, or what it means (optional)'} htmlFor={`${id}-reason`} error={over.reason > 0 ? tooLongWords(over.reason, REASON_MAX) : why('reason')}>
          <Textarea id={`${id}-reason`} rows={4} value={draft.reason} aria-invalid={over.reason > 0 || !!why('reason')} onChange={e => set({ reason: e.target.value })} />
        </FormField>
        {decision && (others.length > 0 || wasDecision || read.nudge) && (
          <FormField label="Who decided" htmlFor={`${id}-who`}>
            <NativeSelect id={`${id}-who`} value={draft.decidedById} onChange={e => set({ decidedById: e.currentTarget.value })}>
              {wasDecision ? <><option value="">As before: {corrects.decidedBy ?? corrects.by}</option>{me && <option value={me.id}>You</option>}</> : <option value="">You</option>}
              {others.map(p => <option key={p.userId} value={p.userId}>{p.username ?? 'Someone without a name'}</option>)}
            </NativeSelect>
            {read.nudge}
          </FormField>
        )}
        <FormField label={decision ? 'Where it was decided (optional)' : 'A link (optional)'} htmlFor={`${id}-link`} error={why('link')}>
          <Input id={`${id}-link`} type="url" inputMode="url" placeholder="https://" aria-invalid={!!why('link')} value={draft.link} onChange={e => set({ link: e.target.value })} />
        </FormField>
        <p className="text-small text-text-muted">Don’t put a password or a key here. Everyone who works in {projectName} can read it.</p>
      </form>
      <ShowAttention kind="alert" title="It was not added" text={failed?.words} retry={failed?.retry} onClose={() => setFailed(null)} />
    </Modal>
  )
}
