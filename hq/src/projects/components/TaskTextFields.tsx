import { useEffect, useState } from 'react'
import { Pencil } from 'lucide-react'
import { BUTTON_GHOST, Button, MarkdownBox, FOCUS_RING, FIELD, FOCUS_RING_INSET } from '@agenthix/ui/primitives'
import { MarkdownMessage, type MarkdownEmbedContext } from '../../shared/components/MarkdownMessage'
import { useAttention } from '../../shared/components/AttentionDialog'
import { Nudge } from '@agenthix/ui/attention'
import { pressFailureAnd, tryAgain } from '../../shared/failureWords'
import { useKeepWords } from '../../shared/keptWords/KeptWords'

const EDIT_LINK = `inline-flex items-center gap-1 rounded max-sm:min-h-11 text-small text-text-muted hover:text-text-primary ${FOCUS_RING}`

/**
 * What is being written stays the writer's until it is saved or cancelled: someone else's change, of the words or of who
 * may write them, never takes it away (`cutOff` then says they may no longer).
 */
function useTextSave(value: string, onSave: (v: string) => Promise<void>, what: string, readOnly: boolean) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)
  const attention = useAttention()
  const written = editing && draft.trim() !== value.trim()
  useKeepWords(what, what, written ? draft : null)
  useEffect(() => { if (readOnly && !written) setEditing(false) }, [readOnly, written])
  // A refresh of the task must not overwrite what is being typed.
  useEffect(() => { if (!editing) setDraft(value) }, [value, editing])

  const save = async (text: string): Promise<void> => {
    if (text.trim() === value) { setEditing(false); return }
    setSaving(true)
    try {
      await onSave(text.trim())
      setEditing(false)
    } catch (e) {
      attention.show({
        title: `${what} wasn’t changed`,
        text: pressFailureAnd(e, 'Could not save.'),
        ...tryAgain(e, () => void save(text)),
      })
    } finally {
      setSaving(false)
    }
  }
  const start = () => { setDraft(value); setEditing(true) }
  const cancel = () => { setDraft(value); setEditing(false) }
  const cutOff = readOnly && written && <Nudge place="meta">You can’t change this any more. What you wrote stays here until you cancel.</Nudge>
  return { editing: editing && (!readOnly || written), draft, setDraft, saving, save, start, cancel, cutOff, dialog: attention.dialog }
}

/** The title, edited in place (T0): a save that works shows nothing; one that fails opens the centred dialog. */
export function TaskTitleField({ value, onSave, readOnly, what = 'title' }: { value: string; onSave: (v: string) => Promise<void>; readOnly?: boolean; /** What it is called: a milestone has a name. */ what?: 'title' | 'name' }) {
  const t = useTextSave(value, onSave, `The ${what}`, !!readOnly)
  const label = what === 'name' ? 'Name' : 'Title'
  if (readOnly && !t.editing) return <h1 className="text-h2 font-medium text-text-primary">{value}</h1>
  if (!t.editing) {
    return (
      <h1 className="text-h2 font-medium text-text-primary">
        <button type="button" onClick={t.start} className={`w-full text-left rounded-lg ${BUTTON_GHOST} text-text-primary`} aria-label={`${label}: ${value}. Edit`}>
          {value}
        </button>
        {t.dialog}
      </h1>
    )
  }
  return (
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); void t.save(t.draft) }}>
      <input
        autoFocus aria-label={label} value={t.draft} onChange={e => t.setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') t.cancel() }}
        className={`w-full rounded-lg px-3 py-2 text-h2 font-medium ${FIELD}`}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={t.cancel}>Cancel</Button>
        <Button type="submit" variant="secondary" size="sm" disabled={t.saving || !t.draft.trim()}>Save</Button>
      </div>
      {t.cutOff}
      {t.dialog}
    </form>
  )
}

/**
 * The description (T0): Markdown shown formatted; Edit, or a click on it, opens the editor in place with Write and
 * Preview. Ask <agent> to help sends the draft to the task's conversation, where the agent can write it.
 */
export function TaskDescriptionField({ value, onSave, readOnly, embed, help }: {
  value: string
  onSave: (v: string) => Promise<void>
  readOnly?: boolean
  embed?: MarkdownEmbedContext
  /** Ask <agent> to help; its button is greyed with `refusal` when the person may not talk about the task. */
  help?: { label: string; refusal: string | null; ask: (draft: string) => Promise<void> }
}) {
  const t = useTextSave(value, onSave, 'The description', !!readOnly)
  // Who may not change it reads nothing where there is nothing (tasks.md T5a).
  const text = value
    ? <MarkdownMessage content={value} className="text-body leading-relaxed text-text-primary" embed={embed} />
    : readOnly ? null : <p className="text-body italic text-text-muted">Add a description…</p>
  if (readOnly && !t.editing) return text
  if (!t.editing) {
    return (
      <div className="group relative">
        <div role="button" tabIndex={0} aria-label="Description. Edit" onClick={t.start}
          onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); t.start() } }}
          className={`cursor-text rounded-lg py-1 hover:bg-surface-hover active:bg-surface-pressed ${FOCUS_RING_INSET}`}
        >
          {text}
        </div>
        <button type="button" onClick={t.start} className={`${EDIT_LINK} mt-1`}><Pencil size={12} aria-hidden />Edit</button>
        {t.dialog}
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <MarkdownBox
        value={t.draft} onChange={t.setDraft} label="Description" placeholder="Add a description…" autoFocus
        renderPreview={text => <MarkdownMessage content={text} className="text-body leading-relaxed" embed={embed} />}
        footer={<>
          {help && (
            <Button
              type="button" variant="secondary" size="sm" disabled={!!help.refusal} title={help.refusal ?? undefined}
              onClick={() => { void help.ask(t.draft).then(() => t.cancel(), () => undefined) }}
            >
              ✦ {help.label}
            </Button>
          )}
          <span className="text-micro text-text-muted">Markdown</span>
          <span className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={t.cancel}>Cancel</Button>
            <Button type="button" variant="secondary" size="sm" disabled={t.saving} onClick={() => void t.save(t.draft)}>Save</Button>
          </span>
        </>}
      />
      {t.cutOff}
      {t.dialog}
    </div>
  )
}
