import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Maximize2, Minus, Plus } from 'lucide-react'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { withGroups } from '../../flowGroups'
import { layoutFlow, splitLinked, type FlowLayout, type GroupKind } from '../../flowLayout'
import type { RoadmapCard } from '../../roadmapTypes'
import { fitting, flowWidth, MAX_ZOOM, MIN_ZOOM, zoomed } from './flowGeometry'
import { MilestoneFlow, type FlowEnd } from './MilestoneFlow'
import { UNDER, type Ungrouped } from './RoadmapSections'

interface Split { /** Laid out; none where no card has a link. */ linked: FlowLayout | null; alone: RoadmapCard[] }

/** A read that changed nothing hands back the same cards, so those with links are laid out once, whatever is opened beside them. */
const split = new WeakMap<readonly RoadmapCard[], Split>()
/** `ends`: whether they are a milestone's. The same cards always are, or never. */
function splitOf(cards: readonly RoadmapCard[], ends: boolean): Split {
  const known = split.get(cards)
  if (known) return known
  const { linked, alone } = splitLinked(cards)
  const next = { linked: linked.length > 0 ? layoutFlow(linked, ends) : null, alone }
  split.set(cards, next)
  return next
}

/** Drawn once it has been scrolled into view, and from then on. */
function WhenSeen({ children }: { children: () => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = ref.current
    if (seen || !el) return
    const observer = new IntersectionObserver((entries) => { if (entries.some(e => e.isIntersecting)) setSeen(true) }, { rootMargin: '200px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [seen])
  return <div ref={ref} className="min-h-24">{seen ? children() : <p className="text-small text-text-muted">Drawing…</p>}</div>
}

/**
 * A part of the roadmap as a flow: what waits for what, then what has no links, in groups (RD8c). `fresh`: what was just
 * made here, so its group is open (RD7b). `milestone`: what it ends at. `ungrouped`: the tasks in none of the cards.
 */
export function FlowPart({ cards, zoom, fresh, milestone, ungrouped: loose }: { cards: readonly RoadmapCard[]; zoom: number; fresh: readonly string[]; milestone?: FlowEnd; ungrouped: Ungrouped | null }) {
  const [chosen, setChosen] = useState<Partial<Record<GroupKind, boolean>>>({})
  const ends = !!milestone, ungrouped = !!loose
  const layout = useMemo(() => {
    const { linked, alone } = splitOf(cards, ends)
    return withGroups(linked, alone, { ends, ungrouped, open: which => chosen[which] ?? alone.some(c => c.type.kind === which && fresh.includes(c.id)) })
  }, [cards, ends, ungrouped, chosen, fresh])
  const onOpen = useCallback((which: GroupKind, open: boolean) => setChosen(now => ({ ...now, [which]: open })), [])
  return layout && <WhenSeen>{() => <div className={`overflow-x-auto pb-3 pr-2 pt-2 ${UNDER}`}><MilestoneFlow milestone={milestone} ungrouped={loose} layout={layout} zoom={zoom} fresh={fresh} onOpen={onOpen} /></div>}</WhenSeen>
}

const TOOL = `flex items-center justify-center gap-1 rounded-md p-1.5 text-small text-text-secondary not-disabled:hover:bg-surface-hover not-disabled:hover:text-text-primary disabled:opacity-40 max-sm:min-h-11 max-sm:min-w-11 ${FOCUS_RING}`

/** Cards drawn together: a milestone's, which end at it, or those with none. */
export interface FlowOf { cards: readonly RoadmapCard[]; ends: boolean; ungrouped: boolean }
const widthOf = ({ cards, ends, ungrouped }: FlowOf) => {
  const { linked, alone } = splitOf(cards, ends), layout = withGroups(linked, alone, { ends, ungrouped, open: () => false })
  return layout ? flowWidth(layout) : 0
}

/** One zoom for every flow, over the foot of the screen; Fit shows the widest of `flows` whole. */
export function ZoomTools({ zoom, flows, onZoom }: { zoom: number; flows: readonly FlowOf[]; onZoom: (zoom: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const fit = () => onZoom(fitting((box.current?.clientWidth ?? 1000) - 36, Math.max(0, ...flows.map(widthOf))))
  return (
    <div ref={box} className="pointer-events-none sticky bottom-4 z-10 flex justify-end">
      <div role="group" aria-label="Zoom" className="pointer-events-auto flex items-center gap-1 rounded-lg border border-border bg-popover p-1 shadow-pop">
        <button type="button" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => onZoom(zoomed(zoom, -0.1))} className={TOOL}><Minus size={14} aria-hidden /></button>
        <span aria-live="polite" className="w-10 text-center text-micro tabular-nums text-text-secondary">{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => onZoom(zoomed(zoom, 0.1))} className={TOOL}><Plus size={14} aria-hidden /></button>
        <button type="button" onClick={fit} className={TOOL}><Maximize2 size={13} aria-hidden />Fit</button>
      </div>
    </div>
  )
}
