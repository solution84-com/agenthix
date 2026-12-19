/** Everything operational, open or done, as the lane's own page lists, searches and filters it. */
import { HttpError, prisma } from 'wasp/server'
import { Prisma } from '@prisma/client'
import { TASK_STATE_LABELS, TASK_STATES, type AgentRef, type TaskState } from '@agenthix/core'
import { statusOf } from '../taskList/taskListArgs'
import { rowsOf, topsIn, type OperationalTask, type Times } from './operationalLane'
import { parseRoadmapFilter, type RoadmapFilter } from './roadmapFilter'
import { chosenHere, lookOf } from './roadmapRead'

export const OPERATIONAL_TABS = ['open', 'done'] as const
export type OperationalTab = (typeof OPERATIONAL_TABS)[number]
export type OperationalArgs = Pick<RoadmapFilter, 'from' | 'statuses' | 'agentIds' | 'priorities'> & {
  projectId?: string | null
  tab?: OperationalTab
  /** Part of a title, or a number or a key. */
  text?: string
  /** How many to list. */
  limit?: number
  /** Where the reader is, for which month a task was done in. */
  timeZone?: string
}
export type OperationalList = {
  tasks: OperationalTask[]
  /** How many more there are to ask for. */
  left: number
  /** On each tab, whatever is searched or filtered. */
  counts: Record<OperationalTab, number>
  /** For Done: the months of all that is found, newest first, as `YYYY-MM`, and how many were done in each. */
  months: { month: string; count: number }[]
  /** What each filter offers: the values of the tab's tasks. Agents only of projects whose work the reader sees. */
  options: { statuses: { id: string; name: string; state: TaskState }[]; agents: { id: string; name: string }[] }
}

export const OPERATIONAL_PAGE = 100
const TEXT_MAX = 200

function zoneOf(timeZone: unknown): string {
  if (timeZone === undefined) return 'UTC'
  try {
    return new Intl.DateTimeFormat('en', { timeZone: timeZone as string }).resolvedOptions().timeZone
  } catch {
    throw new HttpError(400, 'timeZone is an IANA time zone, such as Europe/London')
  }
}

/** A task whose status has no name is in its state's own. */
const STATUS_NAME = Prisma.sql`COALESCE(c.name, CASE t.state::text ${Prisma.join(TASK_STATES.map(s => Prisma.sql`WHEN ${s} THEN ${TASK_STATE_LABELS[s]}`), ' ')} END)`

export const getOperationalTasks = async (args: OperationalArgs | void, context: { user?: { id: string } | null }): Promise<OperationalList> => {
  const { projectId, tab = 'open', text = '', limit = OPERATIONAL_PAGE, timeZone, from, statuses: named, agentIds, priorities } = args ?? {}
  if (!OPERATIONAL_TABS.includes(tab)) throw new HttpError(400, 'tab is open or done')
  if (typeof text !== 'string') throw new HttpError(400, 'text must be words')
  if (!Number.isSafeInteger(limit) || limit < 1) throw new HttpError(400, 'limit is how many to list')
  const zone = zoneOf(timeZone), filter = parseRoadmapFilter({ statuses: named, agentIds, priorities })
  const look = await lookOf({ projectId, from }, context), whose = chosenHere(look), works = [...look.works]
  const words = text.trim().slice(0, TEXT_MAX), like = `%${words.replace(/[\\%_]/g, '\\$&')}%`
  const onTab = tab === 'done' ? Prisma.sql`t.state = 'DONE'` : Prisma.sql`t.state <> 'DONE'`
  const chosen = Prisma.join([
    onTab,
    ...(words ? [Prisma.sql`(t.title ILIKE ${like} OR (p.key || '-' || t.number) ILIKE ${like})`] : []),
    ...(filter.statuses?.length ? [Prisma.sql`(t.state::text || ':' || ${STATUS_NAME}) = ANY(${filter.statuses}::text[])`] : []),
    ...(filter.priorities?.length ? [Prisma.sql`t.priority::text = ANY(${filter.priorities}::text[])`] : []),
    ...(filter.agentIds?.length ? [Prisma.sql`t."assignedAgentId" = ANY(${filter.agentIds}::text[]) AND t."projectId" = ANY(${works}::text[])`] : []),
  ], ' AND ')
  const rest = Prisma.sql`FROM tops t JOIN "Project" p ON p.id = t."projectId" LEFT JOIN "TypeColumn" c ON c.id = t."columnId"`
  const order = tab === 'done' ? Prisma.sql`t."doneAt" DESC NULLS LAST, t.id` : Prisma.sql`(t.state = 'IN_PROGRESS') DESC, t."operationalSince", t.id`
  const month = Prisma.sql`to_char(t."doneAt" AT TIME ZONE 'UTC' AT TIME ZONE ${zone}, 'YYYY-MM')`
  const [counts, found, months, statuses, agents] = await Promise.all([
    prisma.$queryRaw<{ open: number; done: number }[]>`${topsIn(whose)} SELECT count(*) FILTER (WHERE state <> 'DONE')::int AS open, count(*) FILTER (WHERE state = 'DONE')::int AS done FROM tops`,
    prisma.$queryRaw<(Times & { total: number })[]>`${topsIn(whose)} SELECT t.id, t."operationalSince" AS since, t."doneAt", (count(*) OVER ())::int AS total ${rest} WHERE ${chosen} ORDER BY ${order} LIMIT ${limit}`,
    tab === 'done' ? prisma.$queryRaw<{ month: string; count: number }[]>`${topsIn(whose)} SELECT month, count(*)::int AS count FROM (SELECT ${month} AS month ${rest} WHERE ${chosen} AND t."doneAt" IS NOT NULL) found GROUP BY month ORDER BY month DESC` : [],
    prisma.$queryRaw<{ name: string; state: TaskState }[]>`${topsIn(whose)} SELECT DISTINCT name, state FROM (SELECT ${STATUS_NAME} AS name, t.state::text AS state ${rest} WHERE ${onTab}) named ORDER BY name`,
    prisma.$queryRaw<Pick<AgentRef, 'id' | 'name'>[]>`${topsIn(whose)} SELECT DISTINCT a.id, a.name FROM tops t JOIN "Agent" a ON a.id = t."assignedAgentId" WHERE ${onTab} AND t."projectId" = ANY(${works}::text[]) ORDER BY a.name, a.id`,
  ])
  return {
    tasks: await rowsOf(found, look.reader), left: (found[0]?.total ?? 0) - found.length, counts: counts[0] ?? { open: 0, done: 0 }, months,
    options: { statuses: TASK_STATES.flatMap(state => statuses.filter(s => s.state === state).map(s => ({ id: statusOf(state, s.name), ...s }))), agents },
  }
}
