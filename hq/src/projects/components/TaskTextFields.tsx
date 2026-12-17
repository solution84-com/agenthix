import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Pencil } from 'lucide-react'
import { Button, MarkdownBox, submitKeys, FOCUS_RING, TEXT_CARD_BODY, TEXT_CARD_HEAD, TEXT_CARD_HEAD_HIGH } from '@agenthix/ui/primitives'
import { whenText } from '@agenthix/ui/tasks'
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

/**
 * The height and offset of an action at the title's right — ✎ Edit here, the pin beside it — so both are one box tall
 * and centred on the title's first line (26px): 28px, or the 44px touch target on a phone.
 */
export const TITLE_ACTION = 'h-7 -mt-px max-sm:h-11 max-sm:-mt-[9px]'

/** A title being written: one line of words that wraps as it grows; it never holds a line break. */
function TitleBox({ label, value, onChange, onSave, onCancel }: { label: string; value: string; onChange: (v: string) => void; onSave: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
  }, [value])
  return (
    <textarea
      ref={ref} autoFocus rows={1} aria-label={label} value={value}
      onChange={e => onChange(e.target.value.replace(/\r?\n/g, ' '))}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); onSave() }
        if (e.key === 'Escape') onCancel()
      }}
      // The edge sits outside the words, so they stay where they were read.
      className="-mx-[9px] -my-[3px] block min-w-0 flex-1 resize-none overflow-hidden rounded-lg border border-field-focus bg-transparent px-2 py-0.5 text-h2 font-medium text-text-primary shadow-field-focus outline-none"
    />
  )
}

/**
 * The title (T0): words to read, select and copy, with ✎ Edit at their right. Edit writes it in place, in a box with a
 * field's focus edge at the title's size, wrapping onto more lines, with Cancel and Save below it at the right, so the box has the row's whole width; Enter saves and Esc
 * cancels. A save that works shows nothing; one that fails opens the centred dialog.
 */
export function TaskTitleField({ value, onSave, readOnly, what = 'title' }: { value: string; onSave: (v: string) => Promise<void>; readOnly?: boolean; /** What it is called: a milestone has a name. */ what?: 'title' | 'name' }) {
  const t = useTextSave(value, onSave, `The ${what}`, !!readOnly)
  const label = what === 'name' ? 'Name' : 'Title'
  if (readOnly && !t.editing) return <h1 className="text-h2 font-medium text-text-primary">{value}</h1>
  if (!t.editing) {
    return (
      <div className="flex min-w-0 items-start gap-2">
        <h1 className="min-w-0 flex-1 text-h2 font-medium text-text-primary">{value}</h1>
        <Button variant="ghost" size="sm" aria-label={`Edit the ${what}`} onClick={t.start} className={`shrink-0 ${TITLE_ACTION}`}><Pencil size={12} aria-hidden />Edit</Button>
        {t.dialog}
      </div>
    )
  }
  return (
    <form className="space-y-1" onSubmit={e => { e.preventDefault(); void t.save(t.draft) }}>
      <div className="flex min-w-0 items-start gap-2">
        <TitleBox label={label} value={t.draft} onChange={t.setDraft} onSave={() => { if (t.draft.trim() && !t.saving) void t.save(t.draft) }} onCancel={t.cancel} />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="secondary" size="sm" onClick={t.cancel}>Cancel</Button>
        <Button type="submit" variant="secondary" size="sm" disabled={t.saving || !t.draft.trim()}>Save</Button>
      </div>
      {t.cutOff}
      {t.dialog}
    </form>
  )
}

/**
 * Who last wrote the description, and when ("You" for the reader): its last edit in the task's Activity, or, with none
 * there, the task's making, by whoever made it (`written`).
 */
export interface DescriptionEdit { at: string | Date; by: string; how?: 'edited' | 'written' }

/**
 * Trial (owner, 17 Dec): at rest the description is no card: no edge, no fill, no inset, so it sits flush with the
 * title; the edge returns while it is edited, to group the editor with its Cancel and Save.
 */
const AT_REST_FLUSH = 'px-0!'
const AT_REST_BODY = `${TEXT_CARD_BODY} px-0!`

/** The card's header strip: "Description · edited 6 Nov, 07:54 by Ada", with what can be done at its right. */
function DescriptionHead({ edited, children }: { edited?: DescriptionEdit | null; children?: ReactNode }) {
  return (
    <div className={`${TEXT_CARD_HEAD} ${TEXT_CARD_HEAD_HIGH} ${AT_REST_FLUSH}`}>
      <span className="min-w-0">
        <span className="font-medium text-text-primary">Description</span>
        {edited && <> · {edited.how ?? 'edited'} <time dateTime={new Date(edited.at).toISOString()}>{whenText(edited.at, new Date())}</time> by {edited.by === 'You' ? 'you' : edited.by}</>}
      </span>
      {children && <span className="ml-auto flex shrink-0 items-center gap-1">{children}</span>}
    </div>
  )
}

/**
 * The description (T0), a card: a header strip that says who last wrote it and when, and the Markdown shown formatted
 * below it, to read, select and copy. Edit turns it into the editor: the strip says "editing" and holds Cancel and Save,
 * then Write and Preview, a box of half the window that can be dragged to any height, and ⌘↵ saves. Ask <agent> to help
 * sends the draft to the task's conversation, where the agent can write it.
 */
export function TaskDescriptionField({ value, onSave, readOnly, embed, help, edited, reminder }: {
  value: string
  onSave: (v: string) => Promise<void>
  readOnly?: boolean
  embed?: MarkdownEmbedContext
  /** Ask <agent> to help; its button is greyed with `refusal` when the person may not talk about the task. */
  help?: { label: string; refusal: string | null; ask: (draft: string) => Promise<void> }
  /** Who last wrote it and when; without it the strip says "Description" alone. */
  edited?: DescriptionEdit | null
  /** What it belongs to, in one line over the editor spread over the content area: "<title> · <key>". */
  reminder?: string
}) {
  const t = useTextSave(value, onSave, 'The description', !!readOnly)
  // Who may not change it reads nothing where there is nothing (tasks.md T5a).
  if (readOnly && !t.editing && !value) return null
  const text = value
    ? <MarkdownMessage content={value} className="text-body leading-relaxed text-text-primary" embed={embed} />
    : <p className="text-body italic text-text-muted">Add a description…</p>
  const said = value || edited?.how === 'edited' ? edited : null
  if (readOnly && !t.editing) {
    return <div><DescriptionHead edited={said} /><div className={AT_REST_BODY}>{text}</div></div>
  }
  if (!t.editing) {
    return (
      <div>
        <DescriptionHead edited={said}>
          <button type="button" onClick={t.start} aria-label="Edit the description" className={EDIT_LINK}><Pencil size={12} aria-hidden />Edit</button>
        </DescriptionHead>
        {/* Words to read, select and copy: only Edit opens the editor. Empty, there is nothing to select, so the line is a
            button. A "written" line for words not yet written would say what isn't so. */}
        <div className={AT_REST_BODY}>
          {value ? text : <button type="button" onClick={t.start} className={`w-full cursor-text rounded text-left ${FOCUS_RING}`}>{text}</button>}
        </div>
        {t.dialog}
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <MarkdownBox
        value={t.draft} onChange={t.setDraft} label="Description" placeholder="Add a description…" autoFocus
        onSubmit={() => { if (!t.saving) void t.save(t.draft) }}
        card={{
          head: <>
            <span className="min-w-0"><span className="font-medium text-text-primary">Description</span> · editing</span>
            <span className="ml-auto flex shrink-0 gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={t.cancel}>Cancel</Button>
              <Button type="button" variant="secondary" size="sm" disabled={t.saving} onClick={() => void t.save(t.draft)}>Save</Button>
            </span>
          </>,
          height: { key: 'description', initial: '50vh' },
          reminder,
        }}
        renderPreview={text => <MarkdownMessage content={text} className="text-body leading-relaxed text-text-primary" embed={embed} />}
        footer={<>
          {help && (
            <Button
              type="button" variant="secondary" size="sm" disabled={!!help.refusal} title={help.refusal ?? undefined}
              onClick={() => { void help.ask(t.draft).then(() => t.cancel(), () => undefined) }}
            >
              ✦ {help.label}
            </Button>
          )}
          <span className="text-micro text-text-muted">Markdown · {submitKeys()} saves</span>
        </>}
      />
      {t.cutOff}
      {t.dialog}
    </div>
  )
}
