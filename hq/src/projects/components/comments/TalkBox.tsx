import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { PersonAvatar } from '@agenthix/ui/people'
import { Button, CONTROL_HEIGHT, FIELD, MarkdownBox, MENU_ITEM, MENU_ITEM_CHOSEN } from '@agenthix/ui/primitives'
import { mentionedIn, peopleMatching, putMention, typingMention, type Named } from './mentions'

export interface TalkBoxProps {
  me: Named | null
  /** Whom @ offers. */
  people: readonly Named[]
  /** What the box is for; it stands in it until something is typed. */
  label: string
  /** Its button: "Comment", "Reply", "Save". */
  action: string
  value: string
  onChange: (text: string) => void
  /** Keeps the words; rejects when they weren't kept, and then they stay here. */
  onSend: (text: string, mentions: string[]) => Promise<void>
  render: (text: string) => ReactNode
  /** Why the person may not write here: greyed, with this as its tooltip. */
  why?: string
  /** Open from the start, with no line to press first: a comment being changed. */
  editing?: boolean
  /** Cancel, where it isn't only the box closing: what was written is then the caller's to drop. */
  onCancel?: () => void
  /** Changes when words are put in the box from elsewhere: it is brought into view, to be read and changed. */
  offered?: number
  /** Beside the buttons: what the box is for. */
  hint?: ReactNode
}

/**
 * Where a comment is written: one line until it is pressed, then the Markdown box. An @ lists the people who may be
 * named. Closed by Cancel, it drops what was typed; one that couldn't be sent keeps it.
 */
export function TalkBox({ me, people, label, action, value, onChange, onSend, render, why, editing = false, onCancel, offered = 0, hint }: TalkBoxProps) {
  const [pressed, setPressed] = useState(editing)
  const [busy, setBusy] = useState(false)
  const [caret, setCaret] = useState(0)
  const [at, setAt] = useState(0)
  const [putAway, setPutAway] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const box = useRef<HTMLTextAreaElement>(null)
  const whole = useRef<HTMLDivElement>(null)
  // Words put in it from elsewhere open it.
  const open = !why && (pressed || value !== '')
  const typing = putAway || !open ? null : typingMention(value, caret)
  const found = typing ? peopleMatching(people, typing.typed) : []
  const chosen = Math.min(at, found.length - 1)

  useEffect(() => {
    if (!offered) return
    whole.current?.scrollIntoView?.({ block: 'center' })
    box.current?.focus({ preventScroll: true })
  }, [offered])

  const close = () => { onChange(''); setPressed(false); setPicked([]); onCancel?.() }
  const send = async () => {
    const text = value.trim()
    if (!text || busy) return
    setBusy(true)
    try {
      await onSend(text, mentionedIn(text, people, picked))
      onChange('')
      setPressed(false)
      setPicked([])
    } catch {
      // The caller says why; the words stay here to send again.
    } finally {
      setBusy(false)
    }
  }
  const look = () => setCaret(box.current?.selectionStart ?? 0)
  const pick = (person: Named) => {
    const next = putMention(value, caret, typing!, person.name)
    // At once, so what is typed next lands after the name.
    flushSync(() => { onChange(next.text); setCaret(next.caret); setPicked(p => [...p, person.userId]) })
    box.current?.focus()
    box.current?.setSelectionRange(next.caret, next.caret)
  }
  // While the list is open its keys are its own, and not the box's.
  const onKeyDown = (e: KeyboardEvent) => {
    if (!found.length || e.target !== box.current || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return
    const keys: Record<string, () => void> = {
      ArrowDown: () => setAt((chosen + 1) % found.length), ArrowUp: () => setAt((chosen + found.length - 1) % found.length),
      Enter: () => pick(found[chosen]), Tab: () => pick(found[chosen]), Escape: () => setPutAway(true),
    }
    if (!keys[e.key]) return
    e.preventDefault()
    e.stopPropagation()
    keys[e.key]()
  }

  const written = !open ? (
    <button
      type="button" disabled={!!why} title={why} onClick={() => setPressed(true)}
      className={`${CONTROL_HEIGHT} min-w-0 flex-1 truncate rounded-lg px-3 text-left text-small ${FIELD}`}
    >
      <span className="text-text-muted">{label}</span>
    </button>
  ) : (
    <div className="relative min-w-0 flex-1" onKeyDownCapture={onKeyDown} onSelect={look}>
      {found.length > 0 && (
        <div role="listbox" aria-label="People" className="absolute bottom-full left-0 z-20 mb-1 max-h-64 w-64 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-pop">
          {found.map((p, n) => (
            // Pressed, the box keeps the caret.
            <button
              key={p.userId} type="button" role="option" aria-selected={n === chosen} tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={() => pick(p)}
              ref={(row) => { if (n === chosen) row?.scrollIntoView?.({ block: 'nearest' }) }} className={`${n === chosen ? MENU_ITEM_CHOSEN : MENU_ITEM} items-center!`}
            >
              <PersonAvatar person={p} src={null} size="sm" /><span className="min-w-0 truncate">{p.name}</span>
            </button>
          ))}
        </div>
      )}
      <MarkdownBox
        value={value} onChange={(v) => { onChange(v); look(); setAt(0); setPutAway(false) }} renderPreview={render} textareaRef={box}
        label={label} placeholder={label} disabled={busy} onSubmit={() => void send()} autoFocus={pressed}
        footer={
          <>
            <span className="text-micro text-text-muted">Markdown</span>{hint}
            <span className="ml-auto flex gap-2">
              <Button type="button" variant="secondary" disabled={busy} onClick={close}>Cancel</Button>
              <Button type="button" variant="secondary" disabled={busy || !value.trim()} onClick={() => void send()}>{busy ? 'Sending…' : action}</Button>
            </span>
          </>
        }
      />
    </div>
  )
  if (editing) return <div className="pt-1">{written}</div>
  return (
    <div ref={whole} className="flex gap-2.5">
      <span className="mt-1.5">{me ? <PersonAvatar person={me} src={null} size="sm" /> : <span aria-hidden className="block size-6 rounded-full bg-surface-3" />}</span>
      {written}
    </div>
  )
}
