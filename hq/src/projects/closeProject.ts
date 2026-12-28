/**
 * Close and Reopen (spaces spec S18, S19). Close, by the project's admins (a personal project's owner), makes it
 * read-only for everyone until it is reopened: the cap is `closedAt`, which `projectStanding` and the admin checks
 * read (`membership.ts`). Its runs in progress stop as Stop every run stops them, every task waiting to start goes
 * back to Not started, its routines switch off and nothing starts. Everything is kept. Reopen clears the cap,
 * brings its people and agents back into step with its teams, and leaves the routines off. Each is recorded as a `ProjectChange`. A person's Personal project is never closed.
 *
 * The order keeps it safe: `closedAt` is written first, by compare-and-set, so from that moment every write and every
 * start is refused and two Closes record once; only then is the line emptied and the runs stopped. When either step
 * fails the project is opened again exactly as it was — every task taken out of line put back, every start time set
 * again — and the person told to try again, so a project is never shown closed while its work still runs.
 */
import { HttpError, prisma } from 'wasp/server'
import { projectQuestionNotices } from '../questions/notice'
import { questionsOnReopen } from '../questions/unseen'
import type { Prisma } from '@prisma/client'
import { administersProject, isProjectVisibleTo, NOTHING_CHANGED, requireProjectMember } from './membership'
import { requireId } from './requireId'
import { ROUTINE_CLOSED_REASON } from './closedProject'
import { projectSessionsWhere, RunsNotConfirmedStopped, stopRunsOfSessions } from './projectRunStop'
import { putBackInLine, takeOutOfLine, type TakenOutOfLine } from './agentStop'
import { notifyBoardsOfTasks } from './boardNotify'
import { taskRunner } from '../agents/TaskRunner'
import { personName } from '../sessions/transcriptAuthors'
import { personById } from '../server/identity/people'
import type { PersonSummary } from '../server/identity/personSummary'
import { changeMemberships } from '../org/teams/membershipChange'
import { Logger } from '../server/utils/logger'

type Ctx = { user?: { id: string } | null }

const logger = new Logger('CloseProject')

/** A person waits on this, as on Stop every run. */
const CLOSE_STOP_TIMEOUT_MS = 10_000

export const PERSONAL_NOT_CLOSED = `Your Personal project can't be closed. ${NOTHING_CHANGED}`

export type ProjectIdArgs = { projectId: string }
export type CloseProjectResult = { ok: true; closedAt: Date; stopped: number; withdrawn: number; routinesOff: number }
export type ReopenProjectResult = { ok: true }

/** What Close's confirm says will happen (S19), and, once closed, who closed it and when. */
export type ProjectClosing = {
  closed: { at: Date; by: PersonSummary | null } | null
  mayClose: boolean
  mayReopen: boolean
  /** Why it can't be closed at all: a person's Personal project. */
  refusal: string | null
  /** For its admins only, empty for anyone else: the runs that stop, the tasks taken out of line, the routines that switch off. */
  runsThatStop: Array<{ kind: 'task' | 'routine'; name: string }>
  tasksWithdrawn: number
  routinesThatSwitchOff: Array<{ id: string; title: string }>
}

async function requireAdministers(projectId: unknown, context: Ctx, what: string) {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  requireId(projectId, 'project')
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, personalSpace: true, closedAt: true, executionSite: { select: { siteId: true } } },
  })
  if (!project) throw new HttpError(404, 'Project not found')
  if (!(await administersProject(project.id, context.user.id))) {
    // Someone who can't see it learns nothing from the answer: it reads as missing.
    if (!(await isProjectVisibleTo(project.id, context.user.id))) throw new HttpError(404, 'Project not found')
    throw new HttpError(403, `${what} requires being one of its admins. ${NOTHING_CHANGED}`)
  }
  return { project, userId: context.user.id }
}

export const closeProject = async (args: ProjectIdArgs, context: Ctx): Promise<CloseProjectResult> => {
  const { project, userId } = await requireAdministers(args?.projectId, context, 'Closing this project')
  if (project.personalSpace) throw new HttpError(409, PERSONAL_NOT_CLOSED)
  const closedAt = new Date()
  const { count } = await prisma.project.updateMany({ where: { id: project.id, closedAt: null }, data: { closedAt, closedById: userId } })
  if (count === 0) throw new HttpError(409, `This project is closed already. ${NOTHING_CHANGED}`)

  let taken: TakenOutOfLine | null = null
  let stopped: number
  try {
    taken = await takeOutOfLine({ projectId: project.id })
    stopped = await stopRunsOfSessions(projectSessionsWhere(project.id), project.executionSite?.siteId ?? null, {
      timeoutMs: CLOSE_STOP_TIMEOUT_MS, by: await personName(userId),
    })
  } catch (err) {
    // Not closed means as it was: open again first, so the project is never left closed by a failure of what follows;
    // then every task taken out of line goes back, and every start time cleared is set again. Each of those is logged
    // if it fails, so the person is always told why the close failed, not why the putting back did.
    await prisma.project.updateMany({ where: { id: project.id, closedAt }, data: { closedAt: null, closedById: null } })
    if (taken) {
      const back = taken
      await putBackInLine(back).catch(e => logger.error(`could not put back the tasks of project ${project.id} after a failed close`, e))
      await nudgeLines(project.id, back.tasks.map(t => t.id)).catch(e => logger.warn(`could not restart the lines of project ${project.id}: ${String(e)}`))
    }
    await questionsAgain(project.id)
    if (err instanceof RunsNotConfirmedStopped) {
      throw new HttpError(err.status, `Not every run here could be confirmed stopped, so the project was not closed: ${err.detail}. Try again.`)
    }
    throw err
  } finally {
    if (taken) await notifyBoardsOfTasks(taken.tasks.map(t => t.id))
  }
  const { tasks, startTimes } = taken

  const routinesOff = await prisma.$transaction(async tx => {
    const { count: off } = await tx.routine.updateMany({
      where: { projectId: project.id, enabled: true },
      data: { enabled: false, nextDueAt: null, pausedReason: ROUTINE_CLOSED_REASON },
    })
    await tx.projectChange.create({ data: { projectId: project.id, kind: 'CLOSED', byId: userId, at: closedAt } })
    return off
  })
  await questionNotices(project.id, 'closed')
  return { ok: true, closedAt, stopped, withdrawn: tasks.length + startTimes, routinesOff }
}

/** The project is closed or open whether or not the bell follows. */
const questionNotices = (projectId: string, now: 'closed' | 'open') =>
  projectQuestionNotices(projectId, now).catch(e => logger.error(`could not bring the question notices of project ${projectId} up to date`, e))

/** A queued task put back may have missed its agent's run ending in between: each of their agents' lines goes on. */
async function nudgeLines(projectId: string, taskIds: string[]): Promise<void> {
  const queued = await prisma.task.findMany({ where: { id: { in: taskIds }, runState: 'RUN_QUEUED' }, select: { assignedAgentId: true } })
  const agentIds = [...new Set(queued.map(t => t.assignedAgentId).filter((id): id is string => !!id))]
  if (agentIds.length === 0) return
  const agents = await prisma.agent.findMany({ where: { id: { in: agentIds } } })
  await Promise.all(agents.map(agent => taskRunner.triggerNext(agent, projectId)))
}

export const reopenProject = async (args: ProjectIdArgs, context: Ctx): Promise<ReopenProjectResult> => {
  const { project, userId } = await requireAdministers(args?.projectId, context, 'Reopening this project')
  // Its routines stay off: someone who works in it switches each back on (S18).
  const reopen = async (tx: Prisma.TransactionClient) => {
    const { count } = await tx.project.updateMany({ where: { id: project.id, closedAt: { not: null } }, data: { closedAt: null, closedById: null } })
    if (count === 0) throw new HttpError(409, `This project is open. ${NOTHING_CHANGED}`)
    await tx.projectChange.create({ data: { projectId: project.id, kind: 'REOPENED', byId: userId } })
  }
  // A team's change skips a closed project (teamActions.ts), so Reopen writes its teams through in the same
  // transaction, as the change would have in an open project: whoever left a team leaves, whoever joined joins.
  const sources = await teamSourcesOf(project.id)
  if (!sources) {
    await prisma.$transaction(reopen)
    await questionsAgain(project.id)
    return { ok: true }
  }
  await changeMemberships({ projectIds: [project.id], ...sources, actorId: userId, change: reopen })
  await questionsAgain(project.id)
  return { ok: true }
}

/** Its questions are asked again, but for those whose person can no longer see it. The project is open whatever comes of this. */
async function questionsAgain(projectId: string): Promise<void> {
  await questionsOnReopen(projectId).catch(e => logger.error(`could not carry on what waited for an answer in project ${projectId}`, e))
  await questionNotices(projectId, 'open')
}

/** Everyone whose row in the project its teams may have changed, or null when it has no teams. */
async function teamSourcesOf(projectId: string): Promise<{ userIds: string[]; agentIds: string[] } | null> {
  const teams = await prisma.projectTeam.findMany({
    where: { projectId },
    select: { team: { select: { people: { select: { userId: true } }, agents: { select: { agentId: true } } } } },
  })
  if (teams.length === 0) return null
  const [members, agents] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId }, select: { userId: true } }),
    prisma.projectAgent.findMany({ where: { projectId }, select: { agentId: true } }),
  ])
  return {
    userIds: [...members.map(m => m.userId), ...teams.flatMap(t => t.team.people.map(p => p.userId))],
    agentIds: [...agents.map(a => a.agentId), ...teams.flatMap(t => t.team.agents.map(a => a.agentId))],
  }
}

/** Any member reads whether it is closed, and by whom; only its admins read what Close would do. */
export const getProjectClosing = async (args: ProjectIdArgs, context: Ctx): Promise<ProjectClosing> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const projectId = args?.projectId
  requireId(projectId, 'project')
  // Someone who can't see it learns nothing (404); someone who sees it but is not in it is refused (403).
  if (!(await isProjectVisibleTo(projectId, context.user.id))) throw new HttpError(404, 'Project not found')
  await requireProjectMember(projectId, context.user.id, 'Reading whether this project is closed')
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: projectId },
    select: { personalSpace: true, closedAt: true, closedById: true },
  })
  const administers = await administersProject(projectId, context.user.id)
  const closed = project.closedAt
    ? { at: project.closedAt, by: project.closedById ? await personById(project.closedById) : null }
    : null
  const shows = administers && !closed && !project.personalSpace
  return {
    closed,
    mayClose: shows,
    mayReopen: administers && closed !== null,
    refusal: project.personalSpace ? PERSONAL_NOT_CLOSED : null,
    ...(shows ? await whatCloseDoes(projectId) : { runsThatStop: [], tasksWithdrawn: 0, routinesThatSwitchOff: [] }),
  }
}

/**
 * From hq's own records, so the confirm never waits on a site: the task runs and routine runs going, by name. A
 * conversation's run is not named: its title is its people's, not every admin's to read.
 */
async function whatCloseDoes(projectId: string): Promise<Pick<ProjectClosing, 'runsThatStop' | 'tasksWithdrawn' | 'routinesThatSwitchOff'>> {
  const [project, running, queued, routineRuns, routines] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { key: true } }),
    prisma.task.findMany({ where: { projectId, runState: 'RUN_ACTIVE' }, select: { number: true, title: true }, orderBy: { number: 'asc' } }),
    prisma.task.count({ where: { projectId, OR: [{ runState: 'RUN_QUEUED' }, { scheduleNextDueAt: { gt: new Date() } }] } }),
    prisma.routineRun.findMany({
      where: { routine: { projectId }, state: { in: ['STARTING', 'RUNNING'] } },
      select: { routine: { select: { title: true } } },
    }),
    prisma.routine.findMany({ where: { projectId, enabled: true }, select: { id: true, title: true }, orderBy: { position: 'asc' } }),
  ])
  return {
    runsThatStop: [
      ...running.map(t => ({ kind: 'task' as const, name: `${project.key}-${t.number} ${t.title}` })),
      ...routineRuns.map(r => ({ kind: 'routine' as const, name: r.routine.title })),
    ],
    tasksWithdrawn: queued,
    routinesThatSwitchOff: routines,
  }
}
