import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Maximize2, Minus, Plus } from 'lucide-react'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { layoutFlow, splitLinked, type FlowLayout } from '../../flowLayout'
import type { RoadmapCard, RoadmapSection } from '../../roadmapRead'
import { fitting, flowWidth, MAX_ZOOM, MIN_ZOOM, zoomed } from './flowGeometry'
import { MilestoneFlow } from './MilestoneFlow'
import { CardGrid, NoCards, RoadmapSectionFrame } from './RoadmapSections'

interface Drawn { /** None where no card waits on anything. */ layout: FlowLayout | null; alone: RoadmapCard[] }

/** A read that changed nothing hands back the same cards, so they are laid out once. */
const drawn = new WeakMap<readonly RoadmapCard[], Drawn>()
function drawnOf(cards: readonly RoadmapCard[]): Drawn {
  const known = drawn.get(cards)
  if (known) return known
  const { linked, alone } = splitLinked(cards)
  const next = { layout: linked.length > 0 ? layoutFlow(linked) : null, alone }
  drawn.set(cards, next)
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

/** What waits on what, and beneath it the cards that wait on nothing and that nothing waits on, as Cards draws them. */
function FlowAndRest({ section: s, zoom }: { section: RoadmapSection; zoom: number }) {
  const { layout, alone } = drawnOf(s.cards)
  return (
    <>
      {layout && <div className="overflow-x-auto px-2 pb-3 pt-2"><MilestoneFlow section={s} layout={layout} zoom={zoom} /></div>}
      {alone.length > 0 && <CardGrid label={`What waits on nothing in ${s.milestone.name}`} cards={alone} />}
    </>
  )
}

export function FlowSection({ section: s, only, zoom }: { section: RoadmapSection; only?: string; zoom: number }) {
  return (
    <RoadmapSectionFrame section={s} only={only}>
      {s.cards.length > 0 ? <WhenSeen>{() => <FlowAndRest section={s} zoom={zoom} />}</WhenSeen> : <NoCards section={s} />}
    </RoadmapSectionFrame>
  )
}

const TOOL = `flex items-center justify-center gap-1 rounded-md p-1.5 text-small text-text-secondary not-disabled:hover:bg-surface-hover not-disabled:hover:text-text-primary disabled:opacity-40 max-sm:min-h-11 max-sm:min-w-11 ${FOCUS_RING}`

/** One zoom for every flow, over the foot of the screen; Fit shows the widest of `sections` whole. */
export function ZoomTools({ zoom, sections, onZoom }: { zoom: number; sections: readonly RoadmapSection[]; onZoom: (zoom: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const fit = () => onZoom(fitting((box.current?.clientWidth ?? 1000) - 16, Math.max(0, ...sections.map(s => { const { layout } = drawnOf(s.cards); return layout ? flowWidth(layout) : 0 }))))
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
