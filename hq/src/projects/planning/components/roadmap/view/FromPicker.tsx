import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { getPins, useQuery } from 'wasp/client/operations'
import { FOCUS_RING, SearchField } from '@agenthix/ui/primitives'
import type { PinRef } from '../../../../../shared/components/sidebar/projectChoices'
import { useSwitcherRecent } from '../../../../../shared/components/sidebar/useSwitcherRecent'
import { chosenFrom, howMany, offeredFrom, type FromWorld } from './fromChoices'
import { moveInList, TickList } from './Ticks'

const FIND = 'Find a project or space'

/**
 * Whose milestones show (roadmap.md RD5c): what is chosen, each with its ✕, or All projects; and a box that finds spaces and
 * projects by name, its list open in its place while they are ticked. It never lists them all.
 */
export function FromPicker({ world, from, onTick, open, onOpen }: {
  world: FromWorld
  from: readonly string[]
  onTick: (value: string, on: boolean) => void
  open: boolean
  onOpen: (open: boolean) => void
}) {
  const [text, setText] = useState('')
  const { data: pins } = useQuery(getPins)
  const opened = useSwitcherRecent('PROJECT')
  const box = useRef<HTMLDivElement>(null), tabbing = useRef(false)
  // Once a press elsewhere is over: closed as it begins, what is under the pointer would move away from it.
  const close = useRef(() => {})
  close.current = () => onOpen(false)
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) close.current() }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [open])
  const chosen = chosenFrom(world, from)
  const type = (next: string) => { setText(next); onOpen(true) }
  return (
    <div className="space-y-2">
      {chosen.length === 0
        ? <p className="text-small text-text-primary">All projects <span className="text-text-secondary">({howMany(world)})</span></p>
        : (
          <ul aria-label="Chosen" className="flex flex-wrap gap-1.5">
            {chosen.map(c => (
              <li key={c.value} className="flex min-h-7 min-w-0 max-w-full items-center rounded-lg bg-chip pl-2.5 text-small text-text-primary max-md:min-h-11">
                <span title={c.name} className="min-w-0 truncate">{c.name}</span>
                {c.isSpace && <span className="ml-1 shrink-0 text-micro text-text-secondary">space</span>}
                <button
                  type="button" aria-label={`Remove ${c.name}`}
                  onClick={() => { onTick(c.value, false); box.current?.querySelector('input')?.focus({ preventScroll: true }); onOpen(false) }}
                  className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover hover:text-text-primary active:bg-surface-pressed max-md:size-11 ${FOCUS_RING}`}
                >
                  <X size={13} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      <div
        ref={box} data-open={open || undefined} className="space-y-1.5"
        onKeyDown={(e) => { tabbing.current = e.key === 'Tab'; if (e.key === 'ArrowDown' && !open) { e.preventDefault(); onOpen(true) } else moveInList(e) }}
        onKeyUp={() => { tabbing.current = false }}
        onBlur={(e) => { if (tabbing.current && !e.currentTarget.contains(e.relatedTarget as Node | null)) onOpen(false) }}
      >
        <SearchField label={FIND} value={text} onChange={type} inputProps={{ onClick: () => onOpen(true) }} />
        {open && (
          <div onMouseDown={e => e.preventDefault()}>
            <TickList label="Projects and spaces" groups={offeredFrom(world, text, (pins ?? []) as PinRef[], opened.ids)} chosen={from} onTick={onTick} nothing="No project or space matches." />
            {opened.line && !world.only && !text.trim() && <div className="px-2 py-1.5">{opened.line}</div>}
          </div>
        )}
      </div>
    </div>
  )
}
