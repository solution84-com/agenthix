import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { CARD_CHOSEN, FOCUS_RING } from '@agenthix/ui/primitives'
import { litBy, MILESTONE_NODE, type FlowLayout, type FlowNode } from '../../flowLayout'
import { milestoneHref, taskHref } from '../links'
import type { RoadmapSection } from '../../roadmapRead'
import { outOfSightWords } from '../marks'
import { CARD_H, CARD_W, flowHeight, flowWidth, lineOf, placeOf } from './flowGeometry'
import { CardRows } from './RoadmapCard'

const LOOK: Record<FlowNode['kind'], string> = {
  card: 'border-border bg-card',
  elsewhere: 'border-dashed border-border-strong bg-surface-1',
  unseen: 'border-dashed border-border-strong bg-surface-1',
  milestone: 'border-text-primary bg-surface-2',
}

const titleOf = (n: FlowNode, milestone: string) => (n.kind === 'card' ? n.card.title : n.kind === 'elsewhere' ? n.task.title : n.kind === 'unseen' ? outOfSightWords(n.count) : milestone)

/** What a second press opens; nothing for what the person can't open. */
function hrefOf(n: FlowNode, milestoneKey: string | undefined): string | null {
  if (n.kind === 'card') return taskHref(n.card.key)
  if (n.kind === 'elsewhere') return taskHref(n.task.key)
  return n.kind === 'milestone' && milestoneKey ? milestoneHref(milestoneKey) : null
}

/** One in the flow. Pressed, it lights what it waits on and what waits on it; pressed again, it opens. */
const FlowCard = memo(function FlowCard({ node: n, milestone, waitsOn, opens, faded, chosen, onPress }: {
  node: FlowNode
  milestone: string
  /** The same the lines say, for who can't see them. */
  waitsOn: string
  opens: boolean
  faded: boolean
  chosen: boolean
  onPress: (n: FlowNode) => void
}) {
  const title = titleOf(n, milestone)
  const aboutId = useId()
  return (
    <>
    <button
      type="button" aria-pressed={chosen} aria-describedby={aboutId} data-testid="flow-card" data-kind={n.kind} title={title}
      onClick={(e) => { e.stopPropagation(); onPress(n) }}
      className={`flex flex-col justify-center gap-1 rounded-lg border px-3 text-left transition-[opacity,border-color,box-shadow,background-color] hover:border-border-strong hover:bg-surface-hover hover:shadow-card-hover ${LOOK[n.kind]} ${chosen ? CARD_CHOSEN : ''} ${faded ? 'opacity-25' : ''} ${FOCUS_RING}`}
      style={{ width: CARD_W, height: CARD_H }}
    >
      {n.kind === 'card' ? <CardRows card={n.card} /> : (
        <>
          <span className={`${n.kind === 'unseen' ? 'text-small text-text-secondary' : 'truncate text-body font-medium text-text-primary'}`}>{title}</span>
          {n.kind === 'elsewhere' && <span className="truncate text-small text-text-muted">{n.task.key} · {n.task.state === 'DONE' ? 'Done' : n.task.milestone ?? 'No milestone'}</span>}
        </>
      )}
    </button>
    <span id={aboutId} hidden>{waitsOn}{chosen && opens ? ' Press again to open it.' : ''}</span>
    </>
  )
})

/** One milestone's flow (RD8): every line the same S, only the longest chain's where there are too many, and a chosen card's own. */
export function MilestoneFlow({ section: s, layout, zoom }: { section: RoadmapSection; layout: FlowLayout; zoom: number }) {
  const navigate = useNavigate()
  const [picked, setPicked] = useState<string | null>(null)
  const nodes = useMemo(() => new Map(layout.nodes.map(n => [n.id, n])), [layout])
  // One taken out meanwhile is chosen no more.
  const chosen = picked !== null && nodes.has(picked) ? picked : null
  useEffect(() => {
    if (!chosen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setPicked(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [chosen])
  const lit = useMemo(() => (chosen ? litBy(layout, chosen) : null), [layout, chosen])
  const lines = useMemo(() => layout.edges.map(e => ({ ...e, d: lineOf(layout, e, nodes.get(e.from)!, nodes.get(e.to)!), dashed: nodes.get(e.from)!.kind !== 'card' })), [layout, nodes])
  const next = useMemo(() => new Map(layout.chain.slice(1).map((id, n) => [layout.chain[n]!, id])), [layout])
  const waits = useMemo(() => {
    const words = new Map<string, string[]>()
    for (const e of layout.edges) words.set(e.to, [...(words.get(e.to) ?? []), titleOf(nodes.get(e.from)!, s.milestone.name)])
    return new Map([...words].map(([id, names]) => [id, `Waits on ${names.length > 5 ? `${names.length} others` : names.join(', ')}.`]))
  }, [layout, nodes, s.milestone.name])
  const key = s.milestone.key
  const now = useRef(chosen)
  now.current = chosen
  const press = useCallback((n: FlowNode) => {
    const href = now.current === n.id ? hrefOf(n, key) : null
    if (href) navigate(href)
    else setPicked(n.id)
  }, [key, navigate])
  const middle = placeOf(layout, { col: 0, row: 0 }).y
  return (
    <div className="space-y-2">
      {layout.dense && <p className="text-small text-text-muted">There are many lines here, so only the longest chain is drawn. Select a card to see what it waits on and what waits on it.</p>}
      <div onClick={() => setPicked(null)} style={{ zoom }} className="w-max">
        <div className="relative" style={{ width: flowWidth(layout), height: flowHeight(layout) }}>
          <div aria-hidden className="absolute rounded-lg bg-surface-hover/60" style={{ left: -8, right: -8, top: middle - 6, height: CARD_H + 12 }} />
          <svg aria-hidden className="absolute inset-0 overflow-visible" width={flowWidth(layout)} height={flowHeight(layout)}>
            {lines.map((e) => {
              const on = !!lit && lit.has(e.from) && lit.has(e.to)
              if (layout.dense && (lit ? !on : next.get(e.from) !== e.to)) return null
              return (
                <path
                  key={`${e.from}-${e.to}`} data-testid="flow-line" d={e.d} fill="none" strokeWidth={on ? 2 : 1.5} strokeDasharray={e.dashed ? '5 4' : undefined}
                  className={`${on ? 'stroke-text-primary' : 'stroke-border-strong'} ${lit && !on ? 'opacity-20' : ''}`}
                />
              )
            })}
          </svg>
          <ul aria-label={`What waits on what in ${s.milestone.name}`}>
            {layout.nodes.map((n) => {
              const { x, y } = placeOf(layout, n)
              return (
                <li key={n.id} className="absolute" style={{ left: x, top: y }}>
                  <FlowCard
                    node={n} milestone={s.milestone.name} waitsOn={waits.get(n.id) ?? (n.id === MILESTONE_NODE ? '' : 'Waits on nothing.')}
                    opens={hrefOf(n, key) !== null} faded={!!lit && !lit.has(n.id)} chosen={chosen === n.id} onPress={press}
                  />
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </div>
  )
}
