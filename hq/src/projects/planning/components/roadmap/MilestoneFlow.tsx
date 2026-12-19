import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { CARD_CHOSEN, FOCUS_RING } from '@agenthix/ui/primitives'
import { litBy, MILESTONE_NODE, type FlowEdge, type FlowLayout, type FlowNode, type GroupKind } from '../../flowLayout'
import type { RoadmapCard } from '../../roadmapTypes'
import { milestonePageHref, taskHref } from '../links'
import { fromWords, HIDDEN, holdsUpInFull, holdsUpWords, NO_LINKS, noLinksWords, OPERATIONAL_WORK, UNGROUPED } from '../../roadmapWords'
import { outOfSightWords } from '../marks'
import { boxOf, CARD_H, CARD_W, FINISH_W, finishAt, flowHeight, flowWidth, frameOf, lineOf, numbersOf, placeOf } from './flowGeometry'
import { LinksDialog } from './LinksDialog'
import { CardRows, DASHED, STACK, StackRows, UngroupedCard } from './RoadmapCard'
import type { Ungrouped } from './RoadmapSections'

export interface FlowEnd { name: string; key?: string; address?: string }
type Group = Extract<FlowNode, { kind: 'group' }>
type Pressed = Exclude<FlowNode, { kind: 'group' | 'ungrouped' | 'milestone' }>

const isAway = (n: FlowNode) => n.kind === 'elsewhere' && !!fromWords(n.task)
function lookOf(n: Pressed): string {
  return n.kind === 'unseen' ? 'border-transparent' : isAway(n) ? `${DASHED} bg-card` : 'border-border bg-card'
}

const titleOf = (n: FlowNode, milestone = '') => (n.kind === 'card' ? n.card.title : n.kind === 'elsewhere' ? n.task.title : n.kind === 'unseen' ? outOfSightWords(n.count)
  : n.kind === 'group' ? NO_LINKS[n.which] : n.kind === 'ungrouped' ? UNGROUPED : milestone)

/** What a second press opens; nothing for what the person can't open. */
const hrefOf = (n: Pressed): string | null => (n.kind === 'unseen' ? null : taskHref(n.kind === 'card' ? n.card.key : n.task.key))

const FOOT = 'truncate border-t border-border-subtle pt-1 text-micro text-text-secondary'
/** What a card holds up that has no card here (RD8b). */
function HoldsUp({ card: { flow } }: { card: RoadmapCard }) {
  const words = flow && holdsUpWords(flow)
  return words ? <span title={holdsUpInFull(flow) || undefined} className={FOOT}>{words}</span> : null
}

/** One in the flow. Pressed, it lights what it waits for and what waits for it; pressed again, it opens. */
const FlowCard = memo(function FlowCard({ node: n, waitsOn, opens, faded, chosen, fresh = false, size, onPress }: {
  node: Pressed
  /** The same the lines say, for who can't see them. */
  waitsOn: string
  opens: boolean
  faded: boolean
  chosen: boolean
  /** Just made here. */
  fresh?: boolean
  size: { width: number | string; height: number }
  onPress: (n: Pressed) => void
}) {
  const title = titleOf(n), from = n.kind === 'elsewhere' ? fromWords(n.task) : undefined
  const foot = n.kind !== 'elsewhere' ? undefined : n.task.where === 'hidden' ? HIDDEN : n.task.where === 'operational' ? OPERATIONAL_WORK : undefined
  const hidden = foot === HIDDEN
  const aboutId = useId()
  return (
    <>
    <button
      type="button" aria-pressed={chosen} aria-describedby={aboutId} data-testid="flow-card" data-kind={n.kind} data-title={title} title={from ?? title}
      onClick={(e) => { e.stopPropagation(); onPress(n) }}
      className={`flex flex-col gap-1 rounded-lg border px-3 py-2 text-left ${n.kind === 'unseen' ? 'justify-center' : ''} transition-[opacity,border-color,box-shadow,background-color] hover:border-border-strong hover:bg-surface-hover hover:shadow-card-hover ${lookOf(n)} ${chosen || fresh ? CARD_CHOSEN : ''} ${faded ? 'opacity-25' : hidden ? 'opacity-60' : ''} ${FOCUS_RING}`}
      style={size}
    >
      {n.kind === 'card' ? <CardRows card={n.card}><HoldsUp card={n.card} /></CardRows>
        : n.kind === 'elsewhere' ? <CardRows card={n.task} from={from}>{foot && <span className={FOOT}>{foot}</span>}</CardRows>
          : <span className="text-small text-text-secondary">{title}</span>}
    </button>
    <span id={aboutId} hidden>{from && `${from}. `}{waitsOn}{chosen && opens ? ' Press again to open it.' : ''}</span>
    </>
  )
})

/**
 * The milestone: the line everything leads to, as thin as the others, with a small flag and its name at the top (RD8f). One
 * button for both, which opens it. Its own box is the flag and the name, with the line hanging from it, so the room beneath
 * the name takes no press and a press in its middle, as assistive technology makes, always lands.
 */
function FinishLine({ name, waitsOn, height, faded, onPress }: { name: string; waitsOn: string; height: number; faded: boolean; onPress: () => void }) {
  const aboutId = useId()
  return (
    <>
      <button
        type="button" aria-label={`${name}: open the milestone`} aria-describedby={aboutId} title={name} data-testid="flow-finish" onClick={(e) => { e.stopPropagation(); onPress() }}
        className={`group/finish relative flex items-start gap-1.5 rounded pb-2 pr-1 text-left text-text-primary transition-opacity max-sm:min-h-11 ${faded ? 'opacity-25' : ''} ${FOCUS_RING}`} style={{ width: FINISH_W }}
      >
        <span aria-hidden data-testid="finish-line" className="absolute -left-2.5 top-0 w-7" style={{ height }}><span className="absolute inset-y-0 left-2.5 w-[1.5px] bg-text-primary" /></span>
        <svg aria-hidden width="18" height="20" className="mt-0.5 shrink-0 fill-text-primary"><path d="M0 1 L18 10 L0 19 z" /></svg>
        <span className="line-clamp-3 min-w-0 wrap-anywhere text-body font-medium group-hover/finish:underline">{name}</span>
      </button>
      <span id={aboutId} hidden>{waitsOn}</span>
    </>
  )
}

/**
 * The initiatives or the epics with no links (RD8c, RD8d): a stack, or opened in its place, a frame with each of them in it.
 * One button in both, at the same place, so a press there undoes the one before and the keyboard stays on it.
 */
function FlowGroup({ group: g, faded, onOpen, children }: { group: Group; faded: boolean; onOpen: (which: GroupKind, open: boolean) => void; children: (c: RoadmapCard, size: { width: string; height: number }) => ReactNode }) {
  const name = NO_LINKS[g.which], done = g.cards.filter(c => c.state === 'DONE').length, frame = frameOf(g)
  return (
    <section
      aria-label={`${name}, ${noLinksWords(g.cards.length)}`} data-testid="flow-group" data-open={g.open || undefined} onClick={e => e.stopPropagation()}
      className={`relative flex flex-col gap-1 px-3 py-2 transition-opacity ${g.open ? 'rounded-lg border border-border-strong bg-surface-2' : STACK} ${faded ? 'opacity-25' : ''}`}
      style={g.open ? { width: frame.width, height: frame.height } : { width: CARD_W, height: CARD_H }}
    >
      <div className="flex h-5.5 shrink-0 items-center gap-2 whitespace-nowrap">
        <h4 className="text-body font-medium text-text-primary">{name}</h4>
        <button
          type="button" aria-expanded={g.open} aria-label={`${g.open ? 'Hide' : 'Show'} ${name}`} onClick={() => onOpen(g.which, !g.open)}
          className={`relative flex h-6 items-center gap-0.5 rounded px-1 text-small text-link hover:underline max-sm:after:absolute max-sm:after:-inset-2.5 ${FOCUS_RING}`}
        >
          {g.open ? 'Hide' : 'Show'}{g.open ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
        </button>
        {g.open && <p className="text-small text-text-secondary">{noLinksWords(g.cards.length)} · {done} of {g.cards.length} done</p>}
      </div>
      {g.open ? (
        <ul aria-label={name} className="absolute grid" style={{ top: frame.head - 1, left: frame.padding - 1, right: frame.padding - 1, gap: frame.gap, gridTemplateColumns: `repeat(${g.span}, minmax(0, 1fr))` }}>
          {g.cards.map(c => <li key={c.id}>{children(c, { width: '100%', height: CARD_H })}</li>)}
        </ul>
      ) : <StackRows said={noLinksWords(g.cards.length)} count={{ done, total: g.cards.length, atRisk: g.cards.filter(c => c.atRisk !== null).length }} />}
    </section>
  )
}

/**
 * One flow (RD8): every line the same S, or back beneath the cards where it closes a round; where there are too many, only the
 * longest chain's, the groups' and a chosen card's own. `milestone`: its finish line; none for what has no milestone.
 */
export function MilestoneFlow({ milestone, ungrouped, layout, zoom, fresh = [], onOpen }: { milestone?: FlowEnd; ungrouped?: Ungrouped | null; layout: FlowLayout; zoom: number; fresh?: readonly string[]; /** Opening one of its groups, or closing it. */ onOpen: (which: GroupKind, open: boolean) => void }) {
  const navigate = useNavigate()
  const name = milestone?.name ?? 'No milestone'
  const marks = useId()
  const [listed, setListed] = useState<FlowEdge | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const nodes = useMemo(() => new Map(layout.nodes.map(n => [n.id, n])), [layout])
  // One taken out meanwhile, or in a group closed since, is chosen no more.
  const chosen = picked !== null && (nodes.has(picked) || layout.under.some(n => n.kind === 'group' && n.open && n.cards.some(c => c.id === picked))) ? picked : null
  useEffect(() => {
    if (!chosen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setPicked(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [chosen])
  const lit = useMemo(() => (chosen ? litBy(layout, chosen) : null), [layout, chosen])
  const lines = useMemo(() => {
    const drawn = layout.edges.map((e, n) => lineOf(layout, e, nodes.get(e.from)!, nodes.get(e.to)!, n))
    const several = layout.edges.flatMap((e, n) => (e.count > 1 ? [n] : []))
    const at = numbersOf(several.map(n => drawn[n]!))
    return layout.edges.map((edge, n) => ({ edge, d: drawn[n]!.d, number: several.includes(n) ? at[several.indexOf(n)]! : null, dashed: isAway(nodes.get(edge.from)!) }))
  }, [layout, nodes])
  const next = useMemo(() => new Map(layout.chain.slice(1).map((id, n) => [layout.chain[n]!, id])), [layout])
  const waits = useMemo(() => {
    const words = new Map<string, string[]>()
    for (const e of layout.edges) words.set(e.to, [...(words.get(e.to) ?? []), titleOf(nodes.get(e.from)!, name)])
    return new Map([...words].map(([id, names]) => [id, `Waits for ${names.length > 5 ? `${names.length} others` : names.join(', ')}.`]))
  }, [layout, nodes, name])
  const at = milestone && milestonePageHref(milestone)
  const now = useRef(chosen)
  now.current = chosen
  const press = useCallback((n: Pressed) => {
    const href = now.current === n.id ? hrefOf(n) : null
    if (href) navigate(href)
    else setPicked(n.id)
  }, [navigate])
  const finish = finishAt(layout), middle = placeOf(layout, { col: 0, row: 0 }).y
  const cardOf = (n: Pressed, size: { width: number | string; height: number }, faded = !!lit && !lit.has(n.id)) => (
    <FlowCard
      node={n} waitsOn={waits.get(n.id) ?? 'Waits for nothing.'} size={size}
      opens={hrefOf(n) !== null} faded={faded} chosen={chosen === n.id} fresh={n.kind === 'card' && fresh.includes(n.id)} onPress={press}
    />
  )
  const shown = lines.flatMap((l) => {
    const on = !!lit && lit.has(l.edge.from) && lit.has(l.edge.to)
    return layout.dense && (lit ? !on : !l.edge.loose && next.get(l.edge.from) !== l.edge.to) ? [] : [{ ...l, on }]
  })
  return (
    <div className="space-y-2">
      {layout.dense && <p className="text-small text-text-muted">There are many links here, so only the longest chain is drawn. Select a card to see what it waits for and what waits for it.</p>}
      <div onClick={() => setPicked(null)} style={{ zoom }} className="w-max">
        <div className="relative" style={{ width: flowWidth(layout), height: flowHeight(layout) }}>
          {layout.chain.length > 1 && <div aria-hidden className={`absolute bg-surface-hover/60 ${finish === null ? 'rounded-lg' : 'rounded-l-lg'}`} style={{ left: -8, width: (finish ?? flowWidth(layout) + 8) + 8, top: middle - 6, height: CARD_H + 12 }} />}
          <svg aria-hidden className="absolute inset-0 overflow-visible" width={flowWidth(layout)} height={flowHeight(layout)}>
            <defs>
              {(['rest', 'lit'] as const).map(m => (
                <marker key={m} id={`${marks}${m}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
                  <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" className={m === 'lit' ? 'fill-text-primary' : 'fill-border-strong'} />
                </marker>
              ))}
            </defs>
            {shown.map(({ edge: e, d, dashed, on }) => (
              <path
                key={`${e.from}-${e.to}`} data-testid="flow-line" data-back={e.back || undefined} d={d} fill="none" strokeWidth={on ? 2 : 1.5} strokeDasharray={dashed ? '5 4' : undefined}
                strokeLinejoin="round" markerEnd={`url(#${marks}${on ? 'lit' : 'rest'})`}
                className={`${on ? 'stroke-text-primary' : 'stroke-border-strong'} ${lit && !on ? 'opacity-20' : ''}`}
              />
            ))}
          </svg>
          <ul aria-label={`What waits for what in ${name}`}>
            {layout.nodes.map((n) => {
              const { x, y, ...size } = boxOf(layout, n), faded = !!lit && !lit.has(n.id)
              return (
                <li key={n.id} className="absolute" style={{ left: x, top: y }}>
                  {n.kind === 'group' ? (
                    <FlowGroup group={n} faded={faded} onOpen={onOpen}>
                      {/* With the whole group faded, none of them is again. */}
                      {(card, inside) => cardOf({ id: card.id, kind: 'card', card, col: n.col, row: n.row }, inside, !faded && !!lit && !lit.has(card.id))}
                    </FlowGroup>
                  ) : n.kind === 'ungrouped' ? ungrouped && <div className={faded ? 'opacity-25' : ''}><UngroupedCard {...ungrouped} inFlow /></div>
                    : n.kind === 'milestone' ? <FinishLine name={name} waitsOn={waits.get(MILESTONE_NODE) ?? ''} height={size.height} faded={faded} onPress={() => { if (at) navigate(at) }} />
                      : cardOf(n, size, faded)}
                </li>
              )
            })}
          </ul>
          {shown.flatMap(({ edge: e, number, on }) => (number ? [(
            <button
              key={`${e.from}-${e.to}`} type="button" data-testid="flow-number" aria-haspopup="dialog"
              aria-label={`${e.count} links: ${titleOf(nodes.get(e.to)!, name)} waits for ${titleOf(nodes.get(e.from)!, name)}`}
              onClick={(ev) => { ev.stopPropagation(); setListed(e) }} style={{ left: number.x - 12, top: number.y - 12 }}
              className={`absolute flex h-6 min-w-6 items-center justify-center rounded-full border bg-card px-1.5 text-micro font-medium tabular-nums hover:bg-surface-hover max-sm:after:absolute max-sm:after:-inset-2.5 ${on ? 'border-text-primary text-text-primary' : 'border-border-strong text-text-secondary'} ${lit && !on ? 'opacity-25' : ''} ${FOCUS_RING}`}
            >
              {e.count}
            </button>
          )] : []))}
        </div>
      </div>
      {listed && <LinksDialog from={titleOf(nodes.get(listed.from)!, name)} to={titleOf(nodes.get(listed.to)!, name)} links={listed.links} count={listed.count} onClose={() => setListed(null)} />}
    </div>
  )
}
