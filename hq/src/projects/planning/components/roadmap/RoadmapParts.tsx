import type { NoneShown, RoadmapSection } from '../../roadmapTypes'
import type { RoadmapMode } from '../../paths'
import { FlowPart } from './FlowSections'
import { CardGrid, MilestoneSection, NoMilestone, ungroupedOf, type AddsHere, type CardMoves, type Ungrouped } from './RoadmapSections'

/** `fresh`: what was just made here, by id. */
interface How { mode: RoadmapMode; zoom: number; moves: CardMoves; fresh: readonly string[] }
const grid = (cards: RoadmapSection['cards'], label: string, { moves, fresh }: How, ungrouped: Ungrouped | null = null) =>
  (cards.length > 0 || ungrouped) && <CardGrid label={label} cards={cards} moves={moves} fresh={fresh} ungrouped={ungrouped} />

/** A milestone as Cards, or as Flow: one heading and the same lines in both. */
export function MilestonePart({ section: s, saysProject, adds, how }: { section: RoadmapSection; saysProject: boolean; adds?: AddsHere; how: How }) {
  return how.mode === 'flow'
    ? <MilestoneAsFlow section={s} saysProject={saysProject} adds={adds} how={how} />
    : <MilestoneSection section={s} saysProject={saysProject} adds={adds} moves={how.moves} drawn={grid(s.cards, `What is in ${s.milestone.name}`, how, ungroupedOf(s))} />
}

function MilestoneAsFlow({ section: s, saysProject, adds, how }: { section: RoadmapSection; saysProject: boolean; adds?: AddsHere; how: How }) {
  return <MilestoneSection section={s} saysProject={saysProject} adds={adds} drawn={<FlowPart cards={s.cards} zoom={how.zoom} fresh={how.fresh} milestone={s.milestone} ungrouped={ungroupedOf(s)} />} />
}

/** What has no milestone, the same two ways. `href`: where its ungrouped tasks are listed. */
export function NoMilestonePart({ none, href, titled, adds, how }: { none: NoneShown; href: string; titled: boolean; adds?: AddsHere; how: How }) {
  const ungrouped = none.ungrouped.total > 0 ? { count: none.ungrouped, href } : null
  return how.mode === 'flow'
    ? <NoneAsFlow none={none} ungrouped={ungrouped} titled={titled} adds={adds} how={how} />
    : <NoMilestone none={none} titled={titled} adds={adds} moves={how.moves} drawn={grid(none.cards, 'What has no milestone', how, ungrouped)} />
}

function NoneAsFlow({ none, ungrouped, titled, adds, how }: { none: NoneShown; ungrouped: Ungrouped | null; titled: boolean; adds?: AddsHere; how: How }) {
  return <NoMilestone none={none} titled={titled} adds={adds} drawn={<FlowPart cards={none.cards} zoom={how.zoom} fresh={how.fresh} ungrouped={ungrouped} />} />
}
