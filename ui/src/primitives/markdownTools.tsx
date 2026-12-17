import type { ReactNode, RefObject } from 'react'
import { Bold, Code, Heading2, Italic, Link, List, ListChecks, ListOrdered } from 'lucide-react'
import { Tooltip } from './Tooltip'
import { DISABLED, FOCUS_RING_INSET, SCROLL_EDGE_FADE } from './controlStyles'
import { applyMarkdownFormat, type MarkdownFormat } from './markdownFormat'

const TOOLS: { format: MarkdownFormat; label: string; icon: ReactNode }[] = [
  { format: 'heading', label: 'Heading', icon: <Heading2 size={14} aria-hidden /> },
  { format: 'bold', label: 'Bold', icon: <Bold size={14} aria-hidden /> },
  { format: 'italic', label: 'Italic', icon: <Italic size={14} aria-hidden /> },
  { format: 'bullet', label: 'Bulleted list', icon: <List size={14} aria-hidden /> },
  { format: 'numbered', label: 'Numbered list', icon: <ListOrdered size={14} aria-hidden /> },
  { format: 'checklist', label: 'Checklist', icon: <ListChecks size={14} aria-hidden /> },
  { format: 'link', label: 'Link', icon: <Link size={14} aria-hidden /> },
  { format: 'code', label: 'Code', icon: <Code size={14} aria-hidden /> },
]

export const MARKDOWN_TABS = [{ value: 'write', label: 'Write' }, { value: 'preview', label: 'Preview' }] as const

/** An icon button in a Markdown box's toolbar. */
export const TOOL_BUTTON = `flex items-center justify-center rounded-lg p-1.5 text-text-muted transition-colors not-disabled:hover:bg-surface-hover not-disabled:hover:text-text-primary not-disabled:active:bg-surface-pressed ${FOCUS_RING_INSET} ${DISABLED} max-sm:h-11 max-sm:w-11`

/** Writes a format's Markdown round the selection, and puts the selection back where it belongs. */
export function useFormat(value: string, onChange: (value: string) => void, ref: RefObject<HTMLTextAreaElement | null>) {
  return (f: MarkdownFormat) => {
    const el = ref.current
    const start = el?.selectionStart ?? value.length
    const end = el?.selectionEnd ?? value.length
    const edit = applyMarkdownFormat(value, start, end, f)
    onChange(edit.value)
    requestAnimationFrame(() => {
      ref.current?.focus()
      ref.current?.setSelectionRange(edit.selectionStart, edit.selectionEnd)
    })
  }
}

/** The formatting buttons, for whoever prefers them to typing the Markdown. */
export function FormattingToolbar({ disabled, onFormat }: { disabled?: boolean; onFormat: (f: MarkdownFormat) => void }) {
  return (
    <div role="toolbar" aria-label="Formatting" className={`ml-auto flex flex-wrap gap-0.5 max-sm:min-w-0 max-sm:flex-nowrap max-sm:overflow-x-auto ${SCROLL_EDGE_FADE}`}>
      {TOOLS.map(t => (
        <Tooltip key={t.format} label={t.label} side="top">
          <button type="button" aria-label={t.label} disabled={disabled} onClick={() => onFormat(t.format)} className={TOOL_BUTTON}>
            {t.icon}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
