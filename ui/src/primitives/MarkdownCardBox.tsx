import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { Tooltip } from './Tooltip'
import { TEXT_CARD, TEXT_CARD_BODY, TEXT_CARD_EDITING, TEXT_CARD_HEAD, TEXT_CARD_HEAD_HIGH } from './controlStyles'
import { SegmentedControl } from './SegmentedControl'
import { FormattingToolbar, MARKDOWN_TABS, TOOL_BUTTON, useFormat } from './markdownTools'
import { ResizeGrip, useContentArea, useEscapeShrinks, useRememberedHeight } from './markdownBoxSize'
import type { MarkdownBoxProps } from './MarkdownBox'

/** A box written in a card (`MarkdownBoxProps.card`). */
export interface MarkdownBoxCard {
  /** The bar at its top: what is being written, and its buttons (Cancel and Save, or Comment), never a scroll away. */
  head: ReactNode
  /** Its height until it is dragged (a CSS length), and the name the dragged height is remembered under on this device. */
  height: { key: string; initial: string }
  /** Expanded over the content area, the one line above it that says what it belongs to. */
  reminder?: ReactNode
}

/** The text being written: the card body's padding, at the size the words are shown. */
const TEXT = `${TEXT_CARD_BODY} block w-full text-body leading-relaxed text-text-primary`

/**
 * The Markdown box written in a card (T0): the caller's bar, then Write, Preview, the toolbar and ⤢; the text in a box of
 * a set height that scrolls inside, the grip at its foot; the footer. ⌘↵ from anywhere in it submits. ⤢ spreads it over
 * the content area, under the page's bar to the window's foot, with a line saying what it belongs to; ⤡ or Esc puts it
 * back, keeping the text. Esc never cancels.
 */
export function MarkdownCardBox(p: MarkdownBoxProps & { card: MarkdownBoxCard }) {
  const [tab, setTab] = useState<'write' | 'preview'>(p.defaultTab ?? 'write')
  const [expanded, setExpanded] = useState(false)
  const own = useRef<HTMLTextAreaElement>(null)
  const ref = p.textareaRef ?? own
  const anchor = useRef<HTMLDivElement>(null)
  const sized = useRef<HTMLDivElement>(null)
  const height = useRememberedHeight(p.card.height.key, p.card.height.initial)
  const area = useContentArea(anchor, expanded)
  const shrink = useCallback(() => setExpanded(false), [])
  useEscapeShrinks(expanded, shrink)
  const format = useFormat(p.value, p.onChange, ref)

  // The focus doesn't scroll the page. Back from Preview, and after ⤢ or ⤡, it writes on.
  const opened = useRef(false)
  useEffect(() => {
    if (tab !== 'write') return
    if (opened.current || p.autoFocus) ref.current?.focus({ preventScroll: true })
    opened.current = true
  }, [tab, expanded]) // eslint-disable-line react-hooks/exhaustive-deps

  const Grow = expanded ? Minimize2 : Maximize2
  const grow = expanded ? 'Back to its place' : 'Expand'
  const box = expanded ? 'min-h-0 flex-1' : ''
  return (
    <div
      ref={anchor} style={area ?? undefined}
      className={area ? 'fixed z-30 flex flex-col gap-2 bg-surface-1 px-6 py-4 max-sm:px-3' : ''}
      data-testid="markdown-card-box" data-expanded={expanded || undefined}
    >
      {area && p.card.reminder && <p className="truncate text-small text-text-secondary">{p.card.reminder}</p>}
      <div
        className={`${TEXT_CARD} ${TEXT_CARD_EDITING} ${area ? 'flex min-h-0 flex-1 flex-col' : ''}`}
        onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); p.onSubmit?.() } }}
      >
        <div className={`${TEXT_CARD_HEAD} ${TEXT_CARD_HEAD_HIGH}`}>{p.card.head}</div>
        <div className="flex items-center gap-1 border-b border-border px-2 py-1.5 max-sm:flex-nowrap">
          <SegmentedControl kind="tabs" label="Write or preview" options={MARKDOWN_TABS} value={tab} onChange={setTab} />
          {tab === 'write' ? <FormattingToolbar disabled={p.disabled} onFormat={format} /> : <span className="ml-auto" />}
          <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
          <Tooltip label={grow} side="top">
            <button type="button" aria-label={grow} aria-pressed={expanded} onClick={() => setExpanded(e => !e)} className={`${TOOL_BUTTON} shrink-0`}>
              <Grow size={14} aria-hidden />
            </button>
          </Tooltip>
        </div>
        <div ref={sized} style={expanded ? undefined : height.style} className={`flex flex-col ${box}`}>
          {tab === 'write' ? (
            <textarea
              ref={ref} value={p.value} aria-label={p.label} placeholder={p.placeholder} disabled={p.disabled}
              onPaste={p.onPaste} onDrop={p.onDrop} onChange={e => p.onChange(e.target.value)}
              className={`${TEXT} min-h-0 flex-1 resize-none overflow-y-auto bg-transparent placeholder:text-text-muted focus:outline-none disabled:cursor-not-allowed disabled:opacity-40`}
            />
          ) : (
            <div className={`${TEXT_CARD_BODY} min-h-0 flex-1 overflow-y-auto`} data-testid="markdown-preview">
              {p.value.trim() === '' ? <p className="text-small text-text-muted">Nothing to preview yet.</p> : p.renderPreview(p.value)}
            </div>
          )}
        </div>
        {!expanded && <ResizeGrip box={sized} onResize={height.keep} />}
        {p.footer && <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2">{p.footer}</div>}
      </div>
    </div>
  )
}
