/** A roadmap as HQ answers it, for the tests of its screens. */
import type { PlanCard } from '../planCards'
import type { RoadmapCard, RoadmapSection } from '../roadmapRead'
import type { ListedProject } from '../roadmapProjects'

export const BAKERY = { id: 'p1', key: 'BAKE', name: 'Bakery' }
export const VANS = { id: 'p2', key: 'VANS', name: 'Delivery vans' }

export const listed = (over: Partial<ListedProject> = {}): ListedProject => ({ ...BAKERY, isMember: true, myRole: 'PLANNER', closedAt: null, ...over })

export const card = (n: number, over: Partial<RoadmapCard> = {}): RoadmapCard => ({
  id: `t${n}`, key: `BAKE-${n}`, title: `Task ${n}`, type: { name: 'Task', kind: 'TASK' }, status: 'To do', state: 'TODO', project: BAKERY,
  due: null, atRisk: null, progress: null, mayPlan: true, ...over,
} satisfies PlanCard & RoadmapCard)

type Over = Partial<Omit<RoadmapSection, 'milestone'>> & { milestone?: Partial<RoadmapSection['milestone']> }

export const section = (n: number, { milestone, ...over }: Over = {}): RoadmapSection => ({
  milestone: { id: `m${n}`, key: `BAKE-${100 + n}`, name: `Milestone ${n}`, date: '2031-05-04', releasedAt: null, project: BAKERY, ...milestone },
  whole: true, progress: { done: 1, total: 3 }, unseen: 0, atRisk: 0, mayPlan: true, cards: [], ...over,
})

/** One in a project the reader can't open: its name and date, and no more. */
export const unopened = (n: number, over: Over = {}): RoadmapSection => ({
  ...section(n, { whole: false, mayPlan: false, ...over }), milestone: { name: `Milestone ${n}`, date: '2031-05-04', releasedAt: null, ...over.milestone },
})
