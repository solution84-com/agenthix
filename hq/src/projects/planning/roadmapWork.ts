/**
 * What one project's roadmap over dates has besides its plan (roadmap.md RD19e): its sprints and, for who sees the work,
 * when its tasks are set to start and the work its agents did. Runs are the site's, read the way the run feed reads them:
 * one `run.listPage` from the site holding the project's storage, asking for this project's tasks' runs only, so it costs
 * one round trip however many there are. It is a read of its own, so a site that doesn't answer holds nothing else up.
 */
import { HttpError, prisma } from 'wasp/server'
import { RUN_TASK_IDS_MAX, type SprintView } from '@agenthix/core'
import { resolveExecutionSiteId } from '../../server/identity/capabilityService'
import { Logger } from '../../server/utils/logger'
import { listRunsPage } from '../../sessions/siteRuntimeStore'
import { SiteUnreachableError } from '../../storage/workspaceStore'
import { sprintView } from '../boardReads'
import { placeStorageOf } from '../personalProject'
import { requireTasksReader } from '../taskAccess'
import { pageCursorAt, runSlices, workRange, type RunSlice } from '../timelineRange'
import { userOf } from './subtasks'

const logger = new Logger('RoadmapWork')
/** The site's page ceiling: with more runs than this, the latest are shown. */
const RUN_PAGE = 1000

export type RoadmapWork = {
  sprints: SprintView[]
  /** When tasks are set to start: empty to someone who doesn't see the work. */
  starts: { taskId: string; startAt: Date }[]
  /** `unavailable` says why runs are missing (the site could not be asked), so none is never read as no work. */
  runs: { slices: RunSlice[]; unavailable: string | null }
}

export const getRoadmapWork = async (args: { projectId: string } | undefined, context: { user?: { id: string } | null }): Promise<RoadmapWork> => {
  const me = userOf(context), projectId = args?.projectId
  if (typeof projectId !== 'string') throw new HttpError(400, 'Name the project')
  const { seesWork } = await requireTasksReader(projectId, me)
  const now = new Date()
  const [sprints, starts, runs] = await Promise.all([
    prisma.sprint.findMany({ where: { projectId }, orderBy: { number: 'asc' } }),
    seesWork ? prisma.task.findMany({ where: { projectId, archived: false, scheduleNextDueAt: { not: null } }, select: { id: true, scheduleNextDueAt: true } }) : [],
    seesWork ? readRuns(projectId, now) : { slices: [], unavailable: null },
  ])
  return { sprints: sprints.map(s => sprintView(s, now)), starts: starts.map(t => ({ taskId: t.id, startAt: t.scheduleNextDueAt! })), runs }
}

async function readRuns(projectId: string, now: Date): Promise<RoadmapWork['runs']> {
  const [project, worked] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { personalOwnerId: true, personalSpace: true } }),
    // The site takes so many tasks at most: those that changed last are the ones asked about.
    prisma.task.findMany({
      where: { projectId, OR: [{ runCount: { gt: 0 } }, { runId: { not: null } }, { lastWorkedAt: { not: null } }] }, orderBy: { updatedAt: 'desc' }, take: RUN_TASK_IDS_MAX, select: { id: true },
    }),
  ])
  if (worked.length === 0) return { slices: [], unavailable: null }
  const range = workRange(now), ids = worked.map(t => t.id)
  try {
    const siteId = await resolveExecutionSiteId(placeStorageOf({ id: projectId, ...project }))
    const page = await listRunsPage(siteId, { limit: RUN_PAGE, before: pageCursorAt(range.to), taskIds: ids })
    return { slices: runSlices(page.runs, new Set(ids), range, now), unavailable: null }
  } catch (err) {
    logger.warn(`runs: ${err instanceof Error ? err.message : String(err)}`)
    const unavailable = err instanceof SiteUnreachableError || err instanceof HttpError ? err.message : 'The runs could not be read from the Execution Site'
    return { slices: [], unavailable }
  }
}
