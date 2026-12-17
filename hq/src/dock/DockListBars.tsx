import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowLeft, Maximize2, Minimize2, Search } from 'lucide-react'
import { FIELD_BOX, FOCUS_RING } from '@agenthix/ui/primitives'
import { DOCK_BUTTON } from './dockStyles'
import { listPlaceName, namesWords, type ListPlace } from './listPlace'

/**
 * The list's one bar (polish round 1, g2-agents-2 q1): 48 px with the panel's padding and hairline, like Chat's and
 * New's. What changes with the view goes in it: the place selector and the tools, the search box, ← Archived, or the
 * select bar.
 */
export function ListBar({ children }: { children: ReactNode }) {
  return <div data-testid="dock-header" className="flex h-12 shrink-0 items-center gap-1 border-b border-border-subtle px-3">{children}</div>
}

/** A borderless icon button of the bar. */
export function BarButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className={DOCK_BUTTON}>{children}</button>
}

/** ⤢, or ⤡ while maximised. */
export function MaximiseButton({ maximised, onMaximise, onRestore }: { maximised: boolean; onMaximise: () => void; onRestore: () => void }) {
  return (
    <BarButton label={maximised ? 'Back beside the page' : 'Maximise'} onClick={maximised ? onRestore : onMaximise}>
      {maximised ? <Minimize2 size={16} aria-hidden /> : <Maximize2 size={16} aria-hidden />}
    </BarButton>
  )
}

/** ←, back to the list as it was; Esc does the same. */
export function BackButton({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <button type="button" aria-label={label} title={`${label} (Esc)`} onClick={onBack} className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-hover hover:text-text-primary ${FOCUS_RING}`}>
      <ArrowLeft size={16} aria-hidden />
    </button>
  )
}

/** The search box in the bar (g2-future z4), focused when it opens. */
export function SearchBox({ search, onSearch }: { search: string; onSearch: (value: string) => void }) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => { box.current?.focus() }, [])
  return (
    <label className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 ${FIELD_BOX}`}>
      <Search size={14} aria-hidden className="shrink-0 text-text-muted" />
      <input
        ref={box}
        type="search"
        aria-label="Search conversations"
        placeholder="Search conversations"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        className="min-w-0 flex-1 bg-transparent text-body text-text-primary placeholder:text-text-muted focus:outline-none"
      />
    </label>
  )
}

/** One quiet line under the bar. */
export function QuietLine({ testId, children }: { testId: string; children: ReactNode }) {
  return <p data-testid={testId} className="shrink-0 truncate border-b border-border-subtle px-4 py-1.5 text-micro text-text-muted">{children}</p>
}

const LINK = `rounded font-medium text-link hover:underline ${FOCUS_RING}`

/** While agents are chosen (g2-agents-2 q3): "With Juniper and Scout · Show all", so no conversation seems lost. */
export function AgentsLine({ names, onShowAll }: { names: string[]; onShowAll: () => void }) {
  return (
    <QuietLine testId="agents-line">
      With {namesWords(names)} · <button type="button" onClick={onShowAll} className={LINK}>Show all</button>
    </QuietLine>
  )
}

/** Where the search looks (z5): the place and the agents chosen, with a way to widen it to everything. */
export function SearchScope({ place, names, all, onWiden }: { place: ListPlace; names: string[]; all: boolean; onWiden: () => void }) {
  const scoped = !all && (place.kind !== 'all' || names.length > 0)
  const where = [place.kind !== 'all' ? `In ${listPlaceName(place)}` : 'In all conversations', names.length ? `with ${namesWords(names)}` : null].filter(Boolean).join(', ')
  return (
    <QuietLine testId="search-scope">
      {scoped ? <>{where} · <button type="button" onClick={onWiden} className={LINK}>Search all conversations instead</button></> : 'In all conversations'}
    </QuietLine>
  )
}
