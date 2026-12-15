/**
 * The roadmap (roadmap.md, part 1): every milestone of the projects a person sees, and any other their tasks are due
 * for, each with its cards and how far it is; the same for one project. It is read in a number of queries that doesn't
 * grow with the plan, and worked out by `sections.ts` and `progress.ts`. A milestone the person can't open is its name
 * and date, with no id, no key and no project (access.md A14).
 */
import { HttpError, prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { requireSeesTasks } from '../taskAccess'
import { waitsOn, type WaitsOn } from './flow'
import { dayOf, planCards, type PlanCard, type Reader } from './planCards'
import { milestonesDueFor, readPlanIn, type SeenProject } from './planRead'
import type { Count } from './progress'
import { byMilestone, sectionOf } from './sections'
import { readerOf, userOf } from './subtasks'

type Ctx = { user?: { id: string } | null }

export type RoadmapCard = PlanCard & { /** What it waits on, for the flow; left out of the cards' read. */ waitsOn?: WaitsOn }

export type RoadmapSection = {
  milestone: {
    name: string
    /** `YYYY-MM-DD`. */
    date: string | null
    releasedAt: Date | null
    /** Only where the reader can open it. */
    id?: string
    key?: string
    project?: SeenProject
  }
  /** Whether `progress` is all of it; else the reader's own part, or the project's. */
  whole: boolean
  progress: Count
  /** How many of the total are in projects the reader can't see; 0 of a part. */
  unseen: number
  /** How many of its cards are at risk. */
  atRisk: number
  /** Whether the reader plans the milestone's project. */
  mayPlan: boolean
  cards: RoadmapCard[]
}

const MILESTONE = { id: true, projectId: true, number: true, name: true, date: true, releasedAt: true } as const
const NEXT_FIRST = [{ date: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }, { id: 'asc' }] satisfies Prisma.MilestoneOrderByWithRelationInput[]

/** The milestones on a roadmap: those of the projects looked at, and those their tasks are due for. */
async function onRoadmap(reader: Reader, only?: string): Promise<Prisma.MilestoneWhereInput> {
  const projects = only === undefined ? [...reader.sees] : [only]
  return { OR: [{ projectId: { in: projects } }, { id: { in: await milestonesDueFor(projects) } }] }
}

type MilestoneRow = Prisma.MilestoneGetPayload<{ select: typeof MILESTONE }>

async function sectionsOf(milestones: readonly MilestoneRow[], reader: Reader, only: string | undefined, flow: boolean): Promise<RoadmapSection[]> {
  const plan = await readPlanIn(milestones.map(m => m.id))
  const members = byMilestone(plan)
  const sections = milestones.map(m => ({ m, section: sectionOf(plan, m, members.get(m.id) ?? [], reader.sees, only) }))
  const cards = await planCards(plan, sections.flatMap(s => s.section.cards.map(t => t.id)), reader)
  const waits = flow ? await waitsOn(plan, sections.map(s => s.section.cards), reader) : null
  return sections.map(({ m, section }) => {
    const project = reader.projects.get(m.projectId)
    const shown = section.cards.flatMap((t): RoadmapCard[] => {
      const card = cards.get(t.id)
      return card ? [waits ? { ...card, waitsOn: waits.get(t.id)! } : card] : []
    })
    return {
      milestone: { name: m.name, date: dayOf(m.date), releasedAt: m.releasedAt, ...(project ? { id: m.id, key: `${project.key}-${m.number}`, project } : {}) },
      whole: section.whole, progress: section.count, unseen: section.unseen, atRisk: shown.filter(c => c.atRisk !== null).length,
      mayPlan: reader.plans.has(m.projectId), cards: shown,
    }
  })
}

/** The milestones not released, next first, those with no date last, and how many have been. */
export async function roadmapSections(reader: Reader, only: string | undefined, flow = false): Promise<{ sections: RoadmapSection[]; released: number }> {
  const where = await onRoadmap(reader, only)
  const [milestones, released] = await Promise.all([
    prisma.milestone.findMany({ where: { AND: [where, { releasedAt: null }] }, orderBy: NEXT_FIRST, select: MILESTONE }),
    prisma.milestone.count({ where: { AND: [where, { releasedAt: { not: null } }] } }),
  ])
  return { sections: await sectionsOf(milestones, reader, only, flow), released }
}

export type RoadmapArgs = { /** One project; none: every project the person sees. */ projectId?: string | null; /** What each card waits on, too. */ flow?: boolean }

async function reading(args: RoadmapArgs | void, context: Ctx): Promise<{ reader: Reader; only: string | undefined }> {
  const me = userOf(context)
  const only = args?.projectId ?? undefined
  if (only !== undefined) await requireSeesTasks(only, me)
  return { reader: await readerOf(me), only }
}

/** `released`: how many have been released, which `getReleasedMilestones` reads a page at a time. */
export type Roadmap = { sections: RoadmapSection[]; released: number }

export const getRoadmap = async (args: RoadmapArgs | void, context: Ctx): Promise<Roadmap> => {
  const { reader, only } = await reading(args, context)
  return roadmapSections(reader, only, args?.flow === true)
}

export const RELEASED_PAGE = 10

/** The released ones, newest first, a page at a time: `skip` is how many are shown already. */
export const getReleasedMilestones = async (args: RoadmapArgs & { skip?: number }, context: Ctx): Promise<{ sections: RoadmapSection[]; more: boolean }> => {
  const { reader, only } = await reading(args, context)
  const skip = args?.skip ?? 0
  if (!Number.isInteger(skip) || skip < 0) throw new HttpError(400, 'skip is how many are shown already')
  const milestones = await prisma.milestone.findMany({
    where: { AND: [await onRoadmap(reader, only), { releasedAt: { not: null } }] }, orderBy: [{ releasedAt: 'desc' }, { id: 'desc' }],
    select: MILESTONE, skip, take: RELEASED_PAGE + 1,
  })
  return { sections: await sectionsOf(milestones.slice(0, RELEASED_PAGE), reader, only, args?.flow === true), more: milestones.length > RELEASED_PAGE }
}
