import { useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { CONTROL_HEIGHT, FIELD } from '@agenthix/ui/primitives'
import { PickerList, type PickerListProps } from './PickerList'

export interface PickerFieldProps extends Omit<PickerListProps, 'onClose' | 'closesOnTab'> {
  /** What is chosen, in words; null for nothing. */
  value: string | null
  /** The words where nothing is chosen. */
  none: string
  /** Why it can't be changed: greyed, with this as its tooltip. */
  why?: string
  /** Told as the menu opens and closes, so its choices are read only then. */
  onOpen: (open: boolean) => void
}

/** A field that opens a search over many things, drawn as the agent's picker is. Closed, it has its focus back. */
export function PickerField({ value, none, why, onOpen, ...list }: PickerFieldProps) {
  const [open, setOpenNow] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const setOpen = (next: boolean) => { setOpenNow(next); list.onTyped(''); onOpen(next) }
  return (
    <div className="relative">
      {open && <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />}
      <button
        ref={trigger} type="button" aria-label={`${list.label}: ${value ?? none}`} aria-haspopup="listbox" aria-expanded={open}
        disabled={!!why} title={why ?? value ?? undefined} onClick={() => setOpen(!open)}
        className={`${CONTROL_HEIGHT} flex w-full items-center gap-2 rounded-lg px-2.5 text-small ${FIELD}`}
      >
        <span className={`min-w-0 flex-1 truncate text-left ${value ? '' : 'text-text-muted'}`}>{value ?? none}</span>
        <ChevronDown size={14} aria-hidden className="shrink-0 text-text-muted" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-full min-w-72 rounded-xl border border-border bg-popover p-1.5 shadow-pop">
          <PickerList {...list} closesOnTab onClose={() => { setOpen(false); trigger.current?.focus() }} />
        </div>
      )}
    </div>
  )
}
