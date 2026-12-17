import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Nudge } from '@agenthix/ui/attention'
import { PersonAvatar } from '@agenthix/ui/people'
import { Button, CONTROL_HEIGHT, FIELD, FOCUS_RING, MarkdownBox, MENU_ITEM, MENU_ITEM_CHOSEN, submitKeys } from '@agenthix/ui/primitives'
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
  /** Told as the box opens and closes. */
  onOpen?: (open: boolean) => void
  /** Under it, while it is open: what has changed since it was. */
  note?: ReactNode
  /** Changes when words are put in the box from elsewhere: it is brought into view, to be read and changed. */
  offered?: number
  /** Beside the buttons: what the box is for. */
  hint?: ReactNode
  /** Its bar's words, over the box: "New topic", "Reply", "Editing". */
  heading?: string
  /** Closed, a small button with this word ("Reply") under the thread, in place of a line to write in. */
  closedAs?: string
}

/** What ⌘↵ does, in the footer's words. */
const DOES: Record<string, string> = { Comment: 'comments', Reply: 'replies', Save: 'saves' }

/** How tall a comment's box starts: a few lines. Dragged, its height is remembered apart from a description's. */
const COMMENT_HEIGHT = { key: 'comment', initial: '7.5rem' }

/**
 * Where a comment is written: one line until it is pressed, then the Markdown box. An @ lists the people who may be
 * named. Closed by Cancel, it drops what was typed; one that couldn't be sent keeps it. One that is not a comment being
 * changed also closes when the person leaves it empty, and only then. Open, it is a card: a bar with Cancel and its
 * button, then Write, Preview, the formatting and ⤢, a box of a few lines with a grip to drag it taller, and ⌘↵ sends.
 */
export function TalkBox({ me, people, label, action, value, onChange, onSend, render, why, editing = false, onCancel, onOpen, note, offered = 0, hint, heading, closedAs }: TalkBoxProps) {
  const [pressed, setPressed] = useState(editing)
  const [busy, setBusy] = useState(false)
  const [caret, setCaret] = useState(0)
  const [at, setAt] = useState(0)
  const [putAway, setPutAway] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const box = useRef<HTMLTextAreaElement>(null)
  const whole = useRef<HTMLDivElement>(null)
  // Words put in it from elsewhere open it; and one with words in it stays, though its writer may no longer send them.
  const open = value !== '' || (pressed && !why)
  const tell = useRef(onOpen)
  tell.current = onOpen
  useEffect(() => tell.current?.(open), [open])
  const typing = putAway || !open ? null : typingMention(value, caret)
  const found = typing ? peopleMatching(people, typing.typed) : []
  const chosen = Math.min(at, found.length - 1)

  useEffect(() => {
    if (!offered) return
    whole.current?.scrollIntoView?.({ block: 'center' })
    box.current?.focus({ preventScroll: true })
  }, [offered])

  const close = () => { onChange(''); setPressed(false); setPicked([]); onCancel?.() }

  // Leaving it empty closes it. Its own buttons, its list of people, its Preview and another window don't leave it.
  const latest = useRef({ value, busy })
  latest.current = { value, busy }
  const pointer = useRef({ down: false, inside: false })
  useEffect(() => {
    if (editing) return
    const down = () => { pointer.current.down = true }
    const up = () => setTimeout(() => { pointer.current.down = false }, 0)
    document.addEventListener('mousedown', down, true)
    document.addEventListener('mouseup', up, true)
    return () => { document.removeEventListener('mousedown', down, true); document.removeEventListener('mouseup', up, true) }
  }, [editing])
  const closeIfEmpty = () => {
    // Once the focus has settled: leaving for another window leaves the page without focus.
    if (!document.hasFocus() || whole.current?.contains(document.activeElement) || latest.current.busy || latest.current.value.trim() !== '') return
    onChange(''); setPressed(false); setPicked([])
  }
  const leaving = (e: FocusEvent<HTMLDivElement>) => {
    if (editing || (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) || pointer.current.inside) return
    // Pressed elsewhere: the press is finished first, so what it was aimed at doesn't move from under it.
    if (!pointer.current.down) { setTimeout(closeIfEmpty, 0); return }
    const done = () => { document.removeEventListener('mouseup', done, true); setTimeout(closeIfEmpty, 0) }
    document.addEventListener('mouseup', done, true)
  }
  const named = () => {
    const el = box.current
    const to = el?.selectionStart ?? value.length
    const lead = to > 0 && !/\s$/.test(value.slice(0, to)) ? ' ' : ''
    const text = `${value.slice(0, to)}${lead}@${value.slice(to)}`
    flushSync(() => { onChange(text); setCaret(to + lead.length + 1); setPutAway(false) })
    el?.focus()
    el?.setSelectionRange(to + lead.length + 1, to + lead.length + 1)
  }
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
      type="button" onClick={() => setPressed(true)}
      className={`${CONTROL_HEIGHT} min-w-0 flex-1 truncate rounded-lg px-3 text-left text-small ${FIELD}`}
    >
      <span className="text-text-muted">{label}</span>
    </button>
  ) : (
    <div
      className="relative min-w-0 flex-1" onKeyDownCapture={onKeyDown} onSelect={look} onBlur={leaving}
      // A press inside takes the focus from the box in some browsers without giving it to what was pressed.
      onMouseDown={() => { pointer.current.inside = true; setTimeout(() => { pointer.current.inside = false }, 0) }}
    >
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
        card={{
          head: <>
            <span className="min-w-0 truncate font-medium text-text-primary">{heading ?? (editing ? 'Editing' : label)}</span>
            <span className="ml-auto flex shrink-0 gap-2">
              <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={close}>Cancel</Button>
              <Button type="button" variant="secondary" size="sm" disabled={busy || !value.trim()} onClick={() => void send()}>{busy ? 'Sending…' : action}</Button>
            </span>
          </>,
          height: COMMENT_HEIGHT,
        }}
        footer={
          <>
            <button
              type="button" aria-label="Name someone" disabled={busy} onClick={named}
              className={`rounded-lg px-2 py-1 text-small font-medium text-text-muted hover:bg-surface-hover hover:text-text-primary max-sm:min-h-11 max-sm:min-w-11 ${FOCUS_RING}`}
            >@</button>
            {hint}
            <span className="text-micro text-text-muted">Markdown · {submitKeys()} {DOES[action] ?? 'sends'}</span>
          </>
        }
      />
      {why ? <Nudge place="meta">{why} What you wrote stays here until you cancel.</Nudge> : note && <Nudge place="meta">{note}</Nudge>}
    </div>
  )
  // Who may not write here has no box to press, only the line that says why (tasks.md T5b); words already in one stay.
  if (why && !open) return null
  if (editing) return <div className="pt-1">{written}</div>
  if (closedAs && !open) {
    return (
      <div ref={whole} className="pl-8.5">
        <Button type="button" variant="ghost" size="sm" className="-ml-2.5 max-sm:min-h-11" onClick={() => setPressed(true)}>{closedAs}</Button>
      </div>
    )
  }
  return (
    <div ref={whole} className="flex gap-2.5">
      <span className="mt-1.5">{me ? <PersonAvatar person={me} src={null} size="sm" /> : <span aria-hidden className="block size-6 rounded-full bg-surface-3" />}</span>
      {written}
    </div>
  )
}
