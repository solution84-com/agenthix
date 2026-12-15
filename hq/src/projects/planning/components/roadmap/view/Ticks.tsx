import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { FOCUS_RING_INSET, GroupHeading, MENU_ITEM, SearchField } from '@agenthix/ui/primitives'
import { SWITCHER_SEARCH_FROM } from '../../../../../shared/components/sidebar/switcherOpen'
import { CHOSEN_MAX } from '../../../paths'

/** One value ticked or not: its name, and beside it what tells it apart. */
export function Tick({ on, full = false, onChange, name, beside }: { on: boolean; /** As many are chosen as may be. */ full?: boolean; onChange: (on: boolean) => void; name: string; beside?: string }) {
  return (
    <label className={`${MENU_ITEM} cursor-pointer items-center! px-2!`}>
      <input type="checkbox" checked={on} disabled={full && !on} aria-label={beside ? `${name}, ${beside}` : name} onChange={e => onChange(e.target.checked)} className="size-4 shrink-0 accent-accent" />
      {/* What is beside a long name goes under it, so neither is cut while there is room; a longer one takes two lines. */}
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2">
        <span title={name} className="line-clamp-2 max-w-full break-words">{name}</span>
        {beside && <span title={beside} className="max-w-full truncate text-micro text-text-muted">{beside}</span>}
      </span>
    </label>
  )
}

/** ↓ and ↑ go between a box and the ticks under it. */
export function moveInList(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('input:not(:disabled)')], at = stops.indexOf(document.activeElement as HTMLElement)
  const next = stops[at + (e.key === 'ArrowDown' ? 1 : -1)]
  if (!next) return
  e.preventDefault()
  next.focus()
}

export interface TickGroup { title: string; choices: { value: string; name: string; beside?: string }[] }

/** A list that stays open in its place while its values are ticked, whatever its length: it scrolls by itself. */
export function TickList({ label, groups, chosen, onTick, nothing }: { label: string; groups: readonly TickGroup[]; chosen: readonly string[]; onTick: (value: string, on: boolean) => void; nothing: string }) {
  const full = chosen.length >= CHOSEN_MAX
  return (
    <div role="group" aria-label={label} className="max-h-80 overflow-y-auto rounded-lg border border-border bg-surface-1 p-1">
      {groups.length === 0 && <p role="status" className="px-2 py-1.5 text-small text-text-muted">{nothing}</p>}
      {groups.map((g, n) => (
        <div key={`${n} ${g.title}`} role="group" aria-label={g.title || undefined}>
          {g.title && <GroupHeading as="h4" className="px-2 pb-0.5 pt-2">{g.title}</GroupHeading>}
          {g.choices.map(c => <Tick key={c.value} {...c} on={chosen.includes(c.value)} full={full} onChange={on => onTick(c.value, on)} />)}
        </div>
      ))}
      {full && <p role="status" className="px-2 py-1.5 text-small text-text-muted">{CHOSEN_MAX} is the most you can choose.</p>}
    </div>
  )
}

/** One filter (RD5b): its name and what it is set to, opening its values under it. A long list has a box to find one. */
export function FilterRow({ label, value, choices, chosen, open, onOpen, onTick }: {
  label: string
  value: string
  choices: TickGroup['choices']
  chosen: readonly string[]
  open: boolean
  onOpen: (open: boolean) => void
  onTick: (value: string, on: boolean) => void
}) {
  const [text, setText] = useState('')
  const found = choices.filter(c => c.name.toLowerCase().includes(text.trim().toLowerCase()))
  const toggle = () => { setText(''); onOpen(!open) }
  return (
    <div data-open={open || undefined} onKeyDown={moveInList}>
      <button
        type="button" aria-expanded={open} aria-label={`${label}: ${value}`} onClick={toggle}
        className={`-mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 py-1.5 text-left text-small text-text-primary hover:bg-surface-hover active:bg-surface-pressed max-md:min-h-11 ${FOCUS_RING_INSET}`}
      >
        <span className="shrink-0">{label}</span>
        <span className={`ml-auto min-w-0 truncate ${chosen.length > 0 ? '' : 'text-text-secondary'}`}>{value}</span>
        <Chevron up={open} />
      </button>
      {open && (
        <div className="space-y-1.5 pb-1.5 pt-1">
          {choices.length >= SWITCHER_SEARCH_FROM && <SearchField label={`Find in ${label}`} placeholder="Find" value={text} onChange={setText} />}
          <TickList label={label} groups={found.length > 0 ? [{ title: '', choices: found }] : []} chosen={chosen} onTick={onTick} nothing={text ? 'None matches.' : 'None on this roadmap.'} />
        </div>
      )}
    </div>
  )
}

const Chevron = ({ up }: { up: boolean }): ReactNode => (up ? <ChevronUp size={14} aria-hidden className="shrink-0 text-text-muted" /> : <ChevronDown size={14} aria-hidden className="shrink-0 text-text-muted" />)
