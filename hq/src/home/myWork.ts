/**
 * What Home shows of the person's projects (Home and Questions spec, Home and a project's overview): the tasks whose runs need them,
 * Now and Next, the counts, and a line for each project with its next milestone. Their questions are read apart
 * (`getMyQuestions`), and the notices that stop work with the notifications.
 */
import { prisma } from 'wasp/server'
import { OPEN_PROJECT } from '../projects/closedProject'
import { projectsWithWork } from '../projects/membership'
import { movedFrom } from '../projects/planning/overviewRead'
import { dayOf } from '../projects/planning/planCards'
import { projectsSeenBy, readPlanIn } from '../projects/planning/planRead'
import { milestoneTotal, type Count } from '../projects/planning/progress'
import { byMilestone } from '../projects/planning/sections'
import { userOf } from '../projects/planning/subtasks'
import { addedToProjectsFilter } from '../projects/taskAccess'
import { readNeeds, type NeedRow, type WorkProject } from '../projects/work/needs'
import { dayFrom, readWork, type Work } from '../projects/work/workRead'
import type { WorkRow } from '../projects/work/workTypes'

type Ctx = { user?: { id: string } | null }

/** How many projects Home lists, the pinned ones first; the rest are on Projects. */
export const HOME_PROJECTS = 8

export type HomeMilestone = { key: string; name: string; date: string | null; movedFrom: string | null } & Count
export type HomeProject = WorkProject & {
  personalSpace: boolean
  /** Whether the person sees its work; without it, nothing is said of what needs them or runs. */
  works: boolean
  needsYou: number
  running: number
  late: number
  open: number
  milestone: HomeMilestone | null
}
export type MyWork = Work & {
  /** Only the person's own. */
  needs: NeedRow[]
  projects: HomeProject[]
  moreProjects: number
}

/** Each project's next milestone not released, by project. */
async function nextMilestones(projects: readonly WorkProject[]): Promise<Map<string, HomeMilestone>> {
  const rows = await prisma.milestone.findMany({
    where: { projectId: { in: projects.map(p => p.id) }, releasedAt: null }, distinct: ['projectId'],
    orderBy: [{ projectId: 'asc' }, { date: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }], select: { id: true, projectId: true, number: true, name: true, date: true },
  })
  const [plan, moved] = await Promise.all([readPlanIn(rows.map(m => m.id)), movedFrom(rows.map(m => m.id))])
  const inEach = byMilestone(plan), keys = new Map(projects.map(p => [p.id, p.key]))
  return new Map(rows.map(m => {
    const { done, total } = milestoneTotal(plan, inEach.get(m.id) ?? [])
    return [m.projectId, { key: `${keys.get(m.projectId)}-${m.number}`, name: m.name, date: dayOf(m.date), movedFrom: moved.get(m.id) ?? null, done, total }]
  }))
}

const flat = (rows: readonly WorkRow[]): WorkRow[] => rows.flatMap(r => [r, ...r.beneath])

/** `today` and `since`: the person's day and when it began, as their browser says. */
export const getMyWork = async (args: { today?: string; since?: string } | void, context: Ctx): Promise<MyWork> => {
  const me = userOf(context)
  const [own, pins, sees] = await Promise.all([
    prisma.project.findMany({ where: { AND: [addedToProjectsFilter(me), OPEN_PROJECT] }, orderBy: { name: 'asc' }, select: { id: true, key: true, name: true, personalSpace: true } }),
    prisma.pin.findMany({ where: { userId: me, kind: 'PROJECT' }, orderBy: { position: 'asc' }, select: { itemId: true } }),
    projectsSeenBy(me),
  ])
  const projects = own.map(({ id, key, name }): WorkProject => ({ id, key, name })), ids = projects.map(p => p.id)
  const works = await projectsWithWork(ids, me)
  const day = dayFrom(args ?? undefined)
  const [allNeeds, work, asked, late, open] = await Promise.all([
    // One held because its person lost access is each member's to settle, and counted on its own project alone.
    readNeeds(projects.filter(p => works.has(p.id)), me, new Set()),
    readWork({ me, sees: new Set(sees.keys()), projects, work: works }, day),
    prisma.question.groupBy({ by: ['projectId'], where: { forUserId: me, state: 'OPEN', projectId: { in: ids } }, _count: { _all: true } }),
    prisma.task.groupBy({ by: ['projectId'], where: { projectId: { in: ids }, archived: false, state: { in: ['TODO', 'IN_PROGRESS'] }, planFinish: { lt: new Date(`${day.today}T00:00:00Z`) } }, _count: { _all: true } }),
    prisma.task.groupBy({ by: ['projectId'], where: { projectId: { in: ids }, archived: false, state: { not: 'DONE' } }, _count: { _all: true } }),
  ])
  const needs = allNeeds.filter(n => n.mine)
  const by = (rows: readonly { projectId: string; _count: { _all: number } }[]) => new Map(rows.map(r => [r.projectId, r._count._all]))
  const [askedIn, lateIn, openIn] = [by(asked), by(late), by(open)]
  const running = flat(work.now.rows).filter(r => r.doing === 'running')
  const line = (p: (typeof own)[number]) => ({
    id: p.id, key: p.key, name: p.name, personalSpace: p.personalSpace, works: works.has(p.id),
    needsYou: (askedIn.get(p.id) ?? 0) + needs.filter(n => n.project.id === p.id).length,
    running: running.filter(r => r.project.id === p.id).length, late: lateIn.get(p.id) ?? 0, open: openIn.get(p.id) ?? 0,
  })
  const pinned = new Map(pins.map((p, i) => [p.itemId, i]))
  // The pinned ones in their order, then what needs the person, runs or is late, then those with open tasks, then by name.
  const lines = own.map(line).sort((a, b) =>
    (pinned.get(a.id) ?? Infinity) === (pinned.get(b.id) ?? Infinity) ? b.needsYou - a.needsYou || b.running - a.running || b.late - a.late || Number(b.open > 0) - Number(a.open > 0) : (pinned.get(a.id) ?? Infinity) - (pinned.get(b.id) ?? Infinity))
  const shown = lines.slice(0, HOME_PROJECTS)
  const milestones = await nextMilestones(shown)
  return { ...work, needs, projects: shown.map(p => ({ ...p, milestone: milestones.get(p.id) ?? null })), moreProjects: lines.length - shown.length }
}
