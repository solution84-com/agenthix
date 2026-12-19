/**
 * The roadmap (roadmap.md, part 1): every milestone of the projects a person sees, and any other their tasks are due
 * for, each with its cards and how far it is, then what has no milestone; the same for one project. For Timeline each card
 * has its days too, and what is under one is read when it is opened (`timelineRows.ts`). It is read in a number
 * of queries that doesn't grow with the plan, and worked out by `sections.ts`, `roadmapFilter.ts` and `progress.ts`. Of a
 * milestone in a project the person can't see they are told what access.md A14 lists, and no id, key or project.
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { projectsWithWork } from '../membership'
import { requireSeesTasks } from '../taskAccess'
import { liftLinks, waitedForElsewhere, withCards } from './flow'
import { blockedCards, readLinks, type Links } from './links'
import { milestoneAddress } from './milestoneAddress'
import { dayOf, planCards, readCards, type CardRead, type Reader } from './planCards'
import { readLanes, type OperationalLane, type OperationalTask } from './operationalLane'
import { milestonesDueFor, readPlanIn, readPlanOf, readPlanOfNone } from './planRead'
import { beneath, dueKeyOf, milestoneOf, milestoneTotal, type MilestoneTotal, type Plan, type PlanTask, type Sees } from './progress'
import { choosesCards, optionsOf, parseRoadmapFilter, productsChosen, shows, type RoadmapFilter } from './roadmapFilter'
import { groupsByProduct, NO_TASKS } from './roadmapByProduct'
import { allProductNodes } from '../../products/projectProducts'
import { forestOrder } from '../../products/productTree'
import { chosenFrom, type Chosen } from './roadmapFrom'
import type { MilestoneNamed, NoneShown, Roadmap, RoadmapCard, RoadmapGroup, RoadmapSection, ShownCards } from './roadmapTypes'
import { datedIn, spanOf, type Dated, type Days } from './rowDates'
import { byMilestone, cardsIn, inNone, looksOn, sectionOf, ungroupedOn, type Section } from './sections'
import { readerOf, userOf } from './subtasks'

type Ctx = { user?: { id: string } | null }

export const MILESTONE = { id: true, projectId: true, number: true, name: true, date: true, releasedAt: true } as const
export type MilestoneRow = Prisma.MilestoneGetPayload<{ select: typeof MILESTONE }>
const NEXT_FIRST = [{ date: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }, { id: 'asc' }] satisfies Prisma.MilestoneOrderByWithRelationInput[]

/** Who looks, at what, and narrowed how. `flow`: what waits for what is read too; `dates`: when each thing is. */
export type Look = {
  flow?: boolean; dates?: boolean; reader: Reader; /** One project; none, every one the reader sees. */ only?: string; filter: RoadmapFilter; /** Whose milestones, as the filter names them. */ chosen: Chosen; /** The projects whose work they see. */ works: Sees
  /** The products the filter chooses and every one under them (`productsChosen`); none where it chooses none. */ products?: ReadonlySet<string>
  /** Every product, as its tree draws it: the order products are offered and grouped in. */ productOrder?: readonly string[]
}

/** The projects whose tasks with no milestone are looked at: of the one, or of all the reader sees, those chosen. */
export const chosenHere = ({ reader, only, chosen: { projects } }: Pick<Look, 'reader' | 'only' | 'chosen'>): Sees =>
  new Set((only === undefined ? [...reader.sees] : [only]).filter(id => projects?.has(id) ?? true))

/** The milestones on a roadmap, before any filter: those of the projects looked at, and those their tasks are due for. */
export async function onRoadmap({ reader, only }: Pick<Look, 'reader' | 'only'>): Promise<Prisma.MilestoneWhereInput> {
  const projects = only === undefined ? [...reader.sees] : [only]
  return { OR: [{ projectId: { in: projects } }, { id: { in: await milestonesDueFor(projects) } }] }
}

/** `keep`: what the reader has just made, or the milestone it is due for, stays though its project isn't chosen. */
const ofChosen = ({ projects, unseen }: Chosen, sees: Sees, keep: readonly string[] = []): Prisma.MilestoneWhereInput =>
  (projects === null ? {} : { OR: [{ projectId: { in: [...projects] } }, ...(unseen ? [{ projectId: { notIn: [...sees] } }] : []), ...(keep.length > 0 ? [{ id: { in: [...keep] } }, { tasks: { some: { id: { in: [...keep] }, projectId: { in: [...sees] } } } }] : [])] })

/** Built field by field: out of sight, it is its name, its date, whether it is released and never the day it was, and an address that says nothing of where it is. */
export function milestoneNamed(m: MilestoneRow, reader: Pick<Reader, 'projects'>): MilestoneNamed {
  const project = reader.projects.get(m.projectId)
  const told = { name: m.name, date: dayOf(m.date), released: m.releasedAt !== null }
  return project ? { ...told, id: m.id, key: `${project.key}-${m.number}`, project, releasedAt: m.releasedAt } : { ...told, address: milestoneAddress(m.id) }
}

/** Some cards as they were read, before any filter. `parts`: those drawn together, a milestone's or those with none. */
type Read = { plan: Plan; parts: PlanTask[][]; cards: Map<string, CardRead>; /** Given with the look's `dates`. */ dated: Dated | null; covers: Days | null }

async function readSections(milestones: readonly MilestoneRow[], { reader, only, dates }: Look): Promise<Read & { sections: { m: MilestoneRow; section: Section }[] }> {
  const plan = await readPlanIn(milestones.map(m => m.id))
  const members = byMilestone(plan)
  const sections = milestones.map(m => ({ m, section: sectionOf(plan, m, members.get(m.id) ?? [], reader.sees, only) }))
  const parts = sections.map(s => s.section.cards)
  const dated = dates ? datedIn(plan, reader.sees) : null
  const covers = dated && spanOf([
    ...milestones.map(m => { const day = dayOf(m.date); return day === null ? null : { from: day, to: day } }), dated.cover(parts.flat()),
    ...milestones.map(m => dated.cover(ungroupedOn(plan, m, members.get(m.id) ?? [], reader.sees, only))),
  ])
  return { plan, sections, parts, dated, covers, cards: await readCards(plan, parts.flat().map(t => t.id), reader) }
}

/**
 * What has no milestone among these projects' tasks: its epics and initiatives as cards, with what is beneath each, and how many are
 * in none of them. `apart`: a part for each project. `keep`: of every project in `here`, those just made, whether theirs was chosen or not.
 */
type NoneRead = Read & { /** One for each of `parts`. */ beside: (Pick<NoneShown, 'ungrouped' | 'total'> & { projectId: string })[]; totalOf: (cards: readonly PlanTask[], loose: MilestoneTotal) => MilestoneTotal }
async function readNone(projectIds: Sees, { reader, dates }: Look, apart: boolean, here: Sees, keep: readonly string[] = []): Promise<NoneRead> {
  const above = await readPlanOfNone([...(keep.length > 0 ? here : projectIds)])
  const { cards: chosen, ungrouped } = inNone(above, projectIds), there = new Set(chosen.map(t => t.id))
  const tasks = keep.length === 0 ? chosen : [...chosen, ...inNone(above, here).cards.filter(t => keep.includes(t.id) && !there.has(t.id))]
  const plan = await readPlanOf(tasks.map(t => t.id))
  // Whose each part is: a project with any, or the first of them where they are together.
  const whose = [...new Set([...tasks, ...ungrouped].map(t => t.projectId))].slice(0, apart ? undefined : 1)
  const ofPart = (projectId: string) => (t: PlanTask) => !apart || t.projectId === projectId
  const dated = dates ? datedIn(plan, reader.sees) : null
  // As each card counts what is beneath it, but for what is due for a milestone of its own, which that one's total has.
  const totalOf: NoneRead['totalOf'] = (cards, loose) => {
    const inCards = milestoneTotal(plan, [...new Set(cards.flatMap(t => [t, ...beneath(plan, t.id)]))].filter(t => dueKeyOf(plan, t.id) === undefined))
    return { done: loose.done + inCards.done, total: loose.total + inCards.total, atRisk: loose.atRisk + inCards.atRisk }
  }
  const besideOf = (projectId: string) => {
    const loose = milestoneTotal(above, ungrouped.filter(ofPart(projectId)))
    return { projectId, ungrouped: loose, total: totalOf(tasks.filter(ofPart(projectId)), loose) }
  }
  return {
    totalOf, plan, dated, parts: whose.map(id => tasks.filter(ofPart(id))),
    beside: whose.map(besideOf),
    covers: dated && spanOf([dated.cover(tasks), datedIn(above, reader.sees).cover(ungrouped)]), cards: await readCards(plan, tasks.map(t => t.id), reader),
  }
}
const NONE: NoneRead = { plan: { tasks: new Map(), children: new Map(), milestones: new Map() }, parts: [], cards: new Map(), dated: null, covers: null, beside: [], totalOf: (_, loose) => loose }

/** The links of everything the reader sees in these cards, and which card each is in. */
async function linksOf(reads: readonly Read[], { reader, only }: Look, noneOf: Sees): Promise<{ links: Links; cardOfTask: (t: PlanTask) => string | null }> {
  const links = await readLinks(reads.flatMap(r => r.parts.flat().flatMap(t => [t, ...beneath(r.plan, t.id)].filter(x => reader.sees.has(x.projectId)).map(x => x.id))))
  const there = new Set(reads.flatMap(r => r.parts.flat().map(t => t.id)))
  // What is looked at depends on whose milestone it is, or that there is none.
  const asked = new Map<string | undefined, (id: string) => PlanTask | null>()
  const cardOfTask = ({ id }: PlanTask) => {
    const home = milestoneOf(links.plan, id)?.milestone.projectId
    const cardOf = asked.get(home) ?? cardsIn(links.plan, home !== undefined ? looksOn(home, reader.sees, only) : t => noneOf.has(t.projectId))
    asked.set(home, cardOf)
    const card = cardOf(id)
    return card && there.has(card.id) ? card.id : null
  }
  return { links, cardOfTask }
}

/** What each part shows once it is narrowed and, for Flow, what waits for what among what is left. */
async function shownBy(look: Look, reads: readonly Read[], noneOf: Sees): Promise<(tasks: readonly PlanTask[]) => ShownCards> {
  const { filter, works, reader, flow } = look
  const asksBlocked = !!filter.attention?.includes('blocked')
  const linked = flow || asksBlocked ? await linksOf(reads, look, noneOf) : null
  const blocked = linked && asksBlocked ? blockedCards(linked.links, reader.sees, linked.cardOfTask) : new Set<string>()
  const cards = new Map(reads.flatMap(r => [...r.cards]))
  const isShown = ({ id }: PlanTask) => { const read = cards.get(id); return !!read && (!choosesCards(filter) || !!filter.keep?.includes(id) || shows(filter, read, works, blocked, look.products)) }
  const flows = linked && flow
    ? liftLinks(linked.links, reads.flatMap(r => r.parts.map(p => ({ cards: p, shown: new Set(p.filter(isShown).map(t => t.id)) }))), reader.projects, linked.cardOfTask) : null
  // Each with what is beneath it, as a card's own is: what the links were read with has only what is above.
  const away = flows && waitedForElsewhere(flows), awayCards = away && await planCards(await readPlanOf(away), away, reader)
  const datedOf = new Map(reads.flatMap(r => r.parts.flat().map(t => [t.id, r.dated] as const)))
  return (tasks) => {
    // Over dates they stand by them, and what is done where it was (RD19c).
    const shown = tasks.filter(isShown).sort((a, b) => datedOf.get(a.id)?.byDate(a, b) ?? 0)
    return {
      cards: shown.map((t): RoadmapCard => ({ ...cards.get(t.id)!.card, ownMilestone: t.milestoneId !== null, ...(flows && awayCards ? { flow: withCards(flows.get(t.id)!, awayCards) } : {}), ...(look.dates ? { dates: datedOf.get(t.id)!.dates(t) } : {}) })),
      hidden: tasks.length - shown.length,
    }
  }
}

const wireOf = ({ m, section: s }: { m: MilestoneRow; section: Section }, reader: Reader, shown: ShownCards): RoadmapSection =>
  ({ milestone: milestoneNamed(m, reader), total: s.total, split: s.split, unseen: s.unseen, ungrouped: s.ungrouped, ...shown })

export type GroupBy = 'project' | 'date' | 'product'
export const GROUP_BYS: readonly GroupBy[] = ['project', 'date', 'product']

/** The milestones not released, next first, those with no date last, then what has none; and how many have been released. */
export async function readRoadmap(look: Look, groupBy: GroupBy = 'date'): Promise<Roadmap> {
  const { reader, only, filter, chosen } = look
  const all = await onRoadmap(look), where = { AND: [all, ofChosen(chosen, reader.sees, filter.keep)] }
  const here = only === undefined ? [...reader.sees] : [only]
  const noneOf: Sees = !chosen.none ? new Set() : chosenHere(look)
  const byEach = only === undefined && groupBy === 'project'
  const [milestones, released, from, none, lanes] = await Promise.all([
    prisma.milestone.findMany({ where: { AND: [where, { releasedAt: null }] }, orderBy: NEXT_FIRST, select: MILESTONE }),
    prisma.milestone.count({ where: { AND: [where, { releasedAt: { not: null } }] } }),
    only === undefined ? null : prisma.milestone.findMany({ where: all, select: { projectId: true }, distinct: ['projectId'] }),
    noneOf.size > 0 || filter.keep?.length ? readNone(noneOf, look, byEach, new Set(here), filter.keep) : NONE,
    filter.operational === false ? new Map<string, OperationalLane>() : readLanes(chosenHere(look), reader, { apart: byEach, dates: look.dates }),
  ])
  const read = await readSections(milestones, look)
  const shownOf = await shownBy(look, [read, none], noneOf)
  const sections = read.sections.map(s => ({ projectId: s.m.projectId, wire: wireOf(s, reader, shownOf(s.section.cards)) }))
  const byProduct = only === undefined && groupBy === 'product'
  return {
    groups: byProduct
      ? [...groupsByProduct({ sections: read.sections, none: none.parts[0] ?? [], ungrouped: none.beside[0]?.ungrouped ?? NO_TASKS, totalOfNone: none.totalOf, cards: new Map([...read.cards, ...none.cards]), order: look.productOrder ?? [] },
        shownOf, (s, shown) => wireOf(s, reader, shown)), ...laneGroup(lanes.get(''))]
      : groupsOf(look, groupBy, sections, none.beside.map(({ projectId, ...beside }, n) => ({ projectId, shown: { ...shownOf(none.parts[n]!), ...beside } })), lanes),
    released,
    ...(look.dates ? { covers: spanOf([read.covers, none.covers, ...[...lanes.values()].flatMap(l => l.rows.map(daysOfRow))]) } : {}),
    options: {
      ...optionsOf([...read.cards.values(), ...none.cards.values()], look.works, look.productOrder),
      from: from === null ? null : [only!, ...from.map(m => m.projectId).filter(id => id !== only)].flatMap(id => reader.projects.get(id) ?? []),
    },
  }
}

/** The first and the last day of a lane's row, its own and those beneath it. */
function daysOfRow({ due, dates }: OperationalTask): Days | null {
  const day = (on: string | null | undefined) => (on ? { from: on, to: on } : null)
  return spanOf([day(dates?.start), day(due), dates?.beneath ?? null])
}

const laneGroup = (operational: OperationalLane | undefined): RoadmapGroup[] => (operational ? [{ kind: 'operational', sections: [], none: null, operational }] : [])
const withLane = (group: RoadmapGroup, operational: OperationalLane | undefined): RoadmapGroup => (operational ? { ...group, operational } : group)

function groupsOf(
  { reader, only }: Look, groupBy: GroupBy, sections: readonly { projectId: string; wire: RoadmapSection }[],
  /** One for each project with any by project, else one. */
  none: readonly { projectId: string; shown: NoneShown }[],
  /** By project id where each has its own, else by ''. */
  lanes: ReadonlyMap<string, OperationalLane>,
): RoadmapGroup[] {
  const of = (which: (projectId: string) => boolean) => sections.filter(s => which(s.projectId)).map(s => s.wire)
  const groups: RoadmapGroup[] = only !== undefined
    ? [{ kind: 'own', sections: of(id => id === only), none: null }, { kind: 'others', sections: of(id => id !== only), none: null }, ...laneGroup(lanes.get('')), { kind: 'none', sections: [], none: none[0]?.shown ?? null }]
    : groupBy === 'date'
      ? [withLane({ kind: 'all', sections: of(() => true), none: none[0]?.shown ?? null }, lanes.get(''))]
      : [
          ...[...reader.projects.values()].map(project => withLane({
            kind: 'project', project, sections: of(id => id === project.id), none: none.find(n => n.projectId === project.id)?.shown ?? null,
          }, lanes.get(project.id))),
          { kind: 'unseen', sections: of(id => !reader.sees.has(id)), none: null },
        ]
  return groups.filter(g => g.sections.length > 0 || g.none !== null || g.operational)
}

export type RoadmapArgs = RoadmapFilter & { /** One project; none: every project the person sees. */ projectId?: string | null; /** What waits for what, too. */ flow?: boolean; /** When each thing is, too. */ dates?: boolean }

export async function lookOf(args: RoadmapArgs | void, context: Ctx): Promise<Look> {
  const me = userOf(context)
  const only = args?.projectId ?? undefined
  if (only !== undefined) await requireSeesTasks(only, me)
  const filter = parseRoadmapFilter(args), reader = await readerOf(me)
  const [chosen, works, products, productOrder] = await Promise.all([
    chosenFrom(filter, reader, me), projectsWithWork([...reader.sees], me), productsChosen(filter), allProductNodes().then(forestOrder),
  ])
  return { reader, only, flow: args?.flow === true, dates: args?.dates === true, filter, chosen, works, products, productOrder }
}

/** `groupBy`: how every project's is drawn; one project's has its own parts. */
export const getRoadmap = async (args: (RoadmapArgs & { groupBy?: GroupBy }) | void, context: Ctx): Promise<Roadmap> => {
  const groupBy = args?.groupBy ?? 'project'
  if (!GROUP_BYS.includes(groupBy)) throw new HttpError(400, 'groupBy must be project, date or product')
  return readRoadmap(await lookOf(args, context), groupBy)
}

export const RELEASED_PAGE = 10

/**
 * The released ones, a page at a time: those in sight, newest first, then those out of sight by their own date, since a place
 * among the others would say about when one was released (access.md A14). `skip`: how many are shown already.
 */
export const getReleasedMilestones = async (args: RoadmapArgs & { skip?: number }, context: Ctx): Promise<{ sections: RoadmapSection[]; more: boolean; covers?: Days | null }> => {
  const look = await lookOf(args, context), { reader } = look
  const skip = args?.skip ?? 0
  if (!Number.isSafeInteger(skip) || skip < 0) throw new HttpError(400, 'skip is how many are shown already')
  const released = [await onRoadmap(look), ofChosen(look.chosen, reader.sees), { releasedAt: { not: null } }]
  const inSight = { AND: [...released, { projectId: { in: [...reader.sees] } }] }, outOfSight = { AND: [...released, { projectId: { notIn: [...reader.sees] } }] }
  const [seen, before] = await Promise.all([
    prisma.milestone.findMany({ where: inSight, orderBy: [{ releasedAt: 'desc' }, { id: 'desc' }], select: MILESTONE, skip, take: RELEASED_PAGE + 1 }),
    prisma.milestone.count({ where: inSight }),
  ])
  const milestones = [...seen, ...await prisma.milestone.findMany({
    where: outOfSight, orderBy: [{ date: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }], select: MILESTONE, skip: Math.max(0, skip - before), take: RELEASED_PAGE + 1,
  })]
  const read = await readSections(milestones.slice(0, RELEASED_PAGE), look)
  const shownOf = await shownBy(look, [read], new Set())
  return { sections: read.sections.map(s => wireOf(s, reader, shownOf(s.section.cards))), more: milestones.length > RELEASED_PAGE, ...(look.dates ? { covers: read.covers } : {}) }
}

/** The milestones of one project's Overview, next first, and the top task of each thing in them, of any type. */
export async function milestonesOfProject(reader: Reader, only: string): Promise<{ sections: { projectId: string; milestone: MilestoneNamed; section: Section }[]; plan: Plan }> {
  const milestones = await prisma.milestone.findMany({ where: { AND: [await onRoadmap({ reader, only }), { releasedAt: null }] }, orderBy: NEXT_FIRST, select: MILESTONE })
  const plan = await readPlanIn(milestones.map(m => m.id)), members = byMilestone(plan)
  return { plan, sections: milestones.map(m => ({ projectId: m.projectId, milestone: milestoneNamed(m, reader), section: sectionOf(plan, m, members.get(m.id) ?? [], reader.sees, only) })) }
}
