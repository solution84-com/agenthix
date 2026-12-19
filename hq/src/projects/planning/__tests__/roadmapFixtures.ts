/** A roadmap as HQ answers it, for the tests of its screens. */
import type { Elsewhere } from '../flow'
import type { OperationalLane, OperationalTask } from '../operationalLane'
import type { PlanCard } from '../planCards'
import type { NoneShown, Roadmap, RoadmapCard, RoadmapGroup, RoadmapSection } from '../roadmapTypes'
import type { ListedProject } from '../roadmapProjects'

export const BAKERY = { id: 'p1', key: 'BAKE', name: 'Bakery' }
export const VANS = { id: 'p2', key: 'VANS', name: 'Delivery vans' }

export const listed = (over: Partial<ListedProject> = {}): ListedProject => ({ ...BAKERY, isMember: true, myRole: 'PLANNER', closedAt: null, ...over })

export const card = (n: number, over: Partial<RoadmapCard> = {}): RoadmapCard => ({
  id: `t${n}`, key: `BAKE-${n}`, title: `Task ${n}`, type: { name: 'Epic', kind: 'EPIC' }, status: 'To do', state: 'TODO', project: BAKERY,
  due: null, atRisk: null, progress: null, mayPlan: true, products: [], ownMilestone: true, ...over,
} satisfies PlanCard & RoadmapCard)

/** What a card waits for that has no card beside it: `n` of the vans' tasks, on another milestone unless it says where. */
export const away = (n: number, over: Partial<Elsewhere> = {}): Elsewhere => {
  const { flow: _, ownMilestone: __, ...shown } = card(n)
  return { ...shown, id: `e${n}`, key: `VANS-${n}`, title: `Elsewhere ${n}`, project: VANS, milestone: 'Vans ready', where: 'another', links: [{ waits: { key: 'BAKE-1', title: 'One' }, on: { key: `VANS-${n}`, title: 'Other' } }], count: 1, ...over }
}

type Over = Partial<Omit<RoadmapSection, 'milestone'>> & { milestone?: Partial<RoadmapSection['milestone']> }

export const section = (n: number, { milestone, ...over }: Over = {}): RoadmapSection => ({
  milestone: { id: `m${n}`, key: `BAKE-${100 + n}`, name: `Milestone ${n}`, date: '2031-05-04', released: false, releasedAt: null, project: BAKERY, ...milestone },
  total: { done: 1, total: 3, atRisk: 0 }, split: null, unseen: 0, ungrouped: { done: 0, total: 0, atRisk: 0 }, hidden: 0, cards: [], ...over,
})

/** One in a project the reader can't open: its name, its date, its total and an address that says nothing. */
export const unopened = (n: number, over: Over = {}): RoadmapSection => ({
  ...section(n, over), milestone: { name: `Milestone ${n}`, date: '2031-05-04', released: false, address: `a${n}`.padEnd(32, '0'), ...over.milestone },
})

/** What has no milestone: these cards, and as many tasks beside them as `over` says. */
export const without = (cards: RoadmapCard[], over: Partial<NoneShown> = {}): NoneShown => ({ cards, hidden: 0, ungrouped: { done: 0, total: 0, atRisk: 0 }, total: { done: 0, total: cards.length, atRisk: 0 }, ...over })

/** Operational work as the roadmap has it: these rows, each so for as many days as its number, and as many more as `over` says. */
export const lane = (numbers: number[], over: Partial<OperationalLane> = {}): OperationalLane => ({
  open: numbers.length, done: 0, oldest: numbers.length > 0 ? daysAgo(Math.max(...numbers)) : null,
  rows: numbers.map(n => operationalTask(n)), ...over,
})
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000 - 60_000)
export const operationalTask = (n: number, over: Partial<OperationalTask> = {}): OperationalTask => {
  const { flow: _, ownMilestone: __, ...shown } = card(n)
  return { ...shown, type: { name: 'Chore', kind: 'CUSTOM' }, since: daysAgo(n), doneAt: null, ...over }
}

/** The roadmap's whole answer, by default in one list by date. */
export const answer = (groups: RoadmapGroup[], over: Partial<Roadmap> = {}): Roadmap => ({ groups, released: 0, options: { statuses: [], agents: [], products: [], from: null }, ...over })
export const byDate = (sections: RoadmapSection[], none: RoadmapGroup['none'] = null): RoadmapGroup[] => (sections.length > 0 || none ? [{ kind: 'all', sections, none }] : [])
