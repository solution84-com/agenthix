import { useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode, type RefObject } from 'react'
import { FIELD_BOX } from './controlStyles'
import { SegmentedControl } from './SegmentedControl'
import { FormattingToolbar, MARKDOWN_TABS, useFormat } from './markdownTools'
import { MarkdownCardBox, type MarkdownBoxCard } from './MarkdownCardBox'

export interface MarkdownBoxProps {
  value: string
  onChange: (value: string) => void
  /** How Preview draws the text: the app's Markdown renderer. */
  renderPreview: (value: string) => ReactNode
  placeholder?: string
  /** The box's accessible name. */
  label: string
  /** ⌘↵ or Ctrl↵. */
  onSubmit?: () => void
  disabled?: boolean
  textareaRef?: RefObject<HTMLTextAreaElement | null>
  /** Under the box, left: what the text is written in. Right: the box's buttons. */
  footer?: ReactNode
  autoFocus?: boolean
  onPaste?: (e: ClipboardEvent<HTMLTextAreaElement>) => void
  onDrop?: (e: DragEvent<HTMLTextAreaElement>) => void
  /** A new task's description: at least 160 px, growing as it is written; on a wide screen it fills its container's height. */
  fill?: boolean
  /** The tab it opens on; `preview` shows text as it reads until someone clicks into it, which opens Write. */
  defaultTab?: 'write' | 'preview'
  /** A reply's form: two lines, growing, with no Write/Preview and no toolbar. The caller's footer holds the button that turns it off. */
  compact?: boolean
  /**
   * Written in a card (`TEXT_CARD`, `MarkdownCardBox`): the caller's bar on top with its buttons, then Write, Preview,
   * the toolbar and ⤢; the text at the size it is shown, in a box of a set height that scrolls inside, with a grip that
   * drags it to any height, remembered on this device; ⌘↵ from anywhere in it submits. ⤢ spreads it over the content
   * area until ⤡ or Esc. Not with `compact`.
   */
  card?: MarkdownBoxCard
}

/**
 * A box for Markdown (T0): *Write* shows the text with a toolbar for whoever prefers buttons, *Preview* shows it as
 * it will read. The comments, a new task's description and the description write with it.
 */
export function MarkdownBox(p: MarkdownBoxProps) {
  if (p.card && !p.compact) return <MarkdownCardBox {...p} card={p.card} />
  return <PlainMarkdownBox {...p} />
}

function PlainMarkdownBox(p: MarkdownBoxProps) {
  const [tab, setTab] = useState<'write' | 'preview'>(p.defaultTab ?? 'write')
  const own = useRef<HTMLTextAreaElement>(null)
  const ref = p.textareaRef ?? own
  const shown = p.compact ? 'write' : tab

  // Words restored into a compact box are all in view from the start.
  useLayoutEffect(() => {
    const el = ref.current
    if (!p.compact || !el?.scrollHeight) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [p.compact, p.value, ref])

  const format = useFormat(p.value, p.onChange, ref)

  return (
    <div className={`overflow-hidden rounded-xl ${FIELD_BOX} ${p.fill ? 'flex min-h-0 flex-col lg:flex-1' : ''}`}>
      {!p.compact && <div className="flex flex-wrap items-center gap-1 border-b border-border-subtle px-2 py-1.5 max-sm:flex-nowrap">
        <SegmentedControl kind="tabs" label="Write or preview" options={MARKDOWN_TABS} value={tab} onChange={setTab} />
        {tab === 'write' && <FormattingToolbar disabled={p.disabled} onFormat={format} />}
      </div>}
      {shown === 'write' ? (
        <textarea
          ref={ref}
          value={p.value}
          aria-label={p.label}
          placeholder={p.placeholder}
          disabled={p.disabled}
          autoFocus={p.autoFocus}
          rows={p.compact ? 2 : 3}
          onPaste={p.onPaste}
          onDrop={p.onDrop}
          onChange={e => {
            p.onChange(e.target.value)
            e.target.style.height = 'auto'
            e.target.style.height = `${e.target.scrollHeight}px`
          }}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) p.onSubmit?.() }}
          style={p.fill ? undefined : { maxHeight: '20rem' }}
          className={`block w-full resize-none overflow-y-auto bg-transparent px-3 py-2.5 text-small text-text-primary placeholder:text-text-muted focus:outline-none disabled:cursor-not-allowed disabled:opacity-40 ${p.fill ? 'min-h-40 lg:flex-1' : ''}`}
        />
      ) : (
        <div
          className={`px-3 py-2.5 ${p.fill ? 'min-h-40 overflow-auto lg:flex-1' : 'min-h-[4.5rem]'} ${p.defaultTab === 'preview' && !p.disabled ? 'cursor-text' : ''}`}
          data-testid="markdown-preview"
          // Opened on Preview, a click into the text writes it, as a task's description does.
          onClick={p.defaultTab === 'preview' && !p.disabled ? () => { setTab('write'); requestAnimationFrame(() => ref.current?.focus()) } : undefined}
        >
          {p.value.trim() === '' ? <p className="text-small text-text-muted">Nothing to preview yet.</p> : p.renderPreview(p.value)}
        </div>
      )}
      {p.footer && <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle px-3 py-2">{p.footer}</div>}
    </div>
  )
}
