/**
 * Reading milestones: a project's, those a task may be put on and one opened by its key (roadmap.md RD10).
 * What is in one is in any project, so each read says what the reader sees of it, and the rest as a number.
 */
import { HttpError, prisma } from 'wasp/server'
import { peopleByIds } from '../../server/identity/people'
import { mayPlanInProject, requireSeesTasks, seesTasks, taskProjectsFilter } from '../taskAccess'
import { addedOutOfSight, type AddedByTasks } from './addedOutOfSight'
import { MILESTONE_KEY, MILESTONE_NOT_FOUND, projectOfMilestone } from './milestones'
import { planCards, type PlanCard } from './planCards'
import { projectsSeenBy, readPlanIn, seesOf, type SeenProject } from './planRead'
import { outOfSightIn, tasksIn, type Count } from './progress'
import { sectionOf } from './sections'
import { outOfSightAnswer, readerOf, userOf, type OutOfSightAnswer } from './subtasks'

type Ctx = { user?: { id: string } | null }

const FIELDS = { id: true, number: true, name: true, description: true, date: true, releasedAt: true, createdAt: true } as const

export type MilestoneView = {
  id: string
  key: string
  number: number
  name: string
  description: string | null
  date: Date | null
  releasedAt: Date | null
  createdAt: Date
  /** The tasks put on it that the reader sees. */
  tasks: { id: string; key: string; title: string }[]
  /** How many more are put on it, in projects they can't see. */
  unseen: number
}

/** A project's milestones: next first, those with no date last. */
export async function listMilestones(projectId: string, readerId: string, within?: ReadonlySet<string>): Promise<MilestoneView[]> {
  const [project, milestones, projects] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { key: true } }),
    prisma.milestone.findMany({
      where: { projectId }, orderBy: [{ date: { sort: 'asc', nulls: 'last' } }, { number: 'asc' }],
      select: { ...FIELDS, tasks: { where: { OR: [{ archived: false }, { state: 'DONE' }] }, orderBy: { createdAt: 'asc' }, select: { id: true, number: true, title: true, projectId: true } } },
    }),
    projectsSeenBy(readerId),
  ])
  const shown = (id: string) => projects.has(id) && (within?.has(id) ?? true)
  return milestones.map(({ tasks, ...m }) => {
    const seen = tasks.filter(t => shown(t.projectId))
    return {
      ...m, key: `${project.key}-${m.number}`, unseen: tasks.length - seen.length,
      tasks: seen.map(t => ({ id: t.id, key: `${projects.get(t.projectId)!.key}-${t.number}`, title: t.title })),
    }
  })
}

export const getMilestones = async ({ projectId }: { projectId: string }, context: Ctx): Promise<MilestoneView[]> => {
  const me = userOf(context)
  await requireSeesTasks(projectId, me)
  return listMilestones(projectId, me)
}

export type MilestoneChoice = { id: string; key: string; name: string; date: Date | null; project: SeenProject }

/** What a task may be put on: every milestone not released, in the projects whose tasks the person sees (access.md A15). */
export const getMilestoneChoices = async (_args: unknown, context: Ctx): Promise<MilestoneChoice[]> => {
  const me = userOf(context)
  const rows = await prisma.milestone.findMany({
    where: { releasedAt: null, project: { AND: [{ closedAt: null }, taskProjectsFilter(me)] } },
    orderBy: [{ date: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    select: { id: true, number: true, name: true, date: true, project: { select: { id: true, key: true, name: true } } },
  })
  return rows.map(({ number, ...m }) => ({ ...m, key: `${m.project.key}-${number}` }))
}

export type MilestonePage = Omit<MilestoneView, 'tasks'> & {
  project: SeenProject
  releasedBy: { userId: string; name: string } | null
  /** Everything in it, the same for everyone who opens it; `unseen` of those are out of the reader's sight. */
  progress: Count
  /** What is in it, as on the roadmap. `mayTakeOff`: it was put on this milestone, and the reader may take it off. */
  tasks: (PlanCard & { mayTakeOff: boolean })[]
  mayPlan: boolean
}

/** One milestone opened by its key, `STRAT-14`: a number from the sequence its project's tasks share. */
export const getMilestoneByKey = async ({ milestoneKey }: { milestoneKey: string }, context: Ctx): Promise<MilestonePage> => {
  const me = userOf(context)
  const key = typeof milestoneKey === 'string' ? MILESTONE_KEY.exec(milestoneKey) : null
  if (!key) throw new HttpError(400, 'Invalid milestone key format. Expected e.g. DASH-42')
  const project = await prisma.project.findUnique({ where: { key: key[1] }, select: { id: true, key: true, name: true } })
  // As getTaskByKey: no project, one the caller can't see, a number nobody has and a task's number are one answer.
  if (!project || !(await seesTasks(project.id, me))) throw new HttpError(404, MILESTONE_NOT_FOUND)
  const found = await prisma.milestone.findUnique({
    where: { projectId_number: { projectId: project.id, number: Number(key[2]) } }, select: { ...FIELDS, projectId: true, releasedById: true },
  })
  if (!found) throw new HttpError(404, MILESTONE_NOT_FOUND)
  const { releasedById, projectId, ...m } = found
  const [plan, reader, people] = await Promise.all([readPlanIn([m.id]), readerOf(me), peopleByIds(releasedById ? [releasedById] : [])])
  const section = sectionOf(plan, { ...m, projectId }, tasksIn(plan, m.id).filter(t => !t.archived || t.state === 'DONE'), reader.sees)
  const cards = await planCards(plan, section.cards.map(t => t.id), reader)
  const mayPlan = reader.plans.has(projectId)
  return {
    ...m, key: milestoneKey, project, mayPlan, progress: section.count, unseen: section.unseen,
    releasedBy: releasedById ? { userId: releasedById, name: people.get(releasedById)!.name } : null,
    tasks: section.cards.flatMap((t) => {
      const card = cards.get(t.id)
      return card ? [{ ...card, mayTakeOff: t.milestoneId === m.id && m.releasedAt === null && (card.mayPlan || mayPlan) }] : []
    }),
  }
}

/** Who put what `readerId` can't see in a milestone, with the tasks each of them put on it: for hq alone. */
export async function milestoneOutOfSight(milestoneId: string, readerId: string): Promise<AddedByTasks[]> {
  const [plan, projects] = await Promise.all([readPlanIn([milestoneId]), projectsSeenBy(readerId)])
  return addedOutOfSight(outOfSightIn(plan, milestoneId, seesOf(projects)), 'milestoneId')
}

export const getMilestoneOutOfSight = async ({ milestoneId }: { milestoneId: string }, context: Ctx): Promise<OutOfSightAnswer> => {
  const me = userOf(context)
  const projectId = await projectOfMilestone(milestoneId)
  await requireSeesTasks(projectId, me, MILESTONE_NOT_FOUND)
  return outOfSightAnswer(await milestoneOutOfSight(milestoneId, me), await mayPlanInProject(projectId, me))
}
