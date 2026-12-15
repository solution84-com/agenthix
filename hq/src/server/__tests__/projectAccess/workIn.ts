/** What an answer holds of the work, by key: for values no marker can be put in, such as a count, a date or an id. */
import type { ProjectWorld } from './world'

/** Keys of the second column of access.md A7, under which an answer to someone who doesn't see the work has nothing. */
export const WORK_KEYS: ReadonlySet<string> = new Set([
  'result', 'runStateReason', 'runId', 'modelChoice', 'lastWorkedAt', 'runStartedBy', 'runOnBehalfOfUserId', 'queueDepth',
  'queuedByUserId', 'queuedByAgentId', 'queuedBySessionId', 'scheduleAt', 'scheduleNextDueAt', 'scheduleSetByUserId', 'scheduleSetByAgentId',
  'startAt', 'runWait', 'runDetail', 'needsYou', 'needsYouCount', 'runningCount', 'runCount', 'lastRunAt', 'atWork', 'slices', 'startedBy',
  'executionSiteId', 'executionSite', 'site', 'defaultAgentId', 'runTimeLimitMinutes', 'runTurnLimit', 'archiveFinishedAfterDays',
  'workspaceId', 'branchId', 'applicationData', 'sessionId', 'rewordedById', 'rewordedAt',
])
/** Keys the client protocol has in every answer: nothing, or one fixed value, read from no task (`RUNS_UNSEEN`). */
const FIXED: Readonly<Record<string, string>> = { runState: 'RUN_NONE', executionState: 'NOT_STARTED' }

const nothing = (v: unknown): boolean => v === null || v === undefined || v === 0 || v === false || (Array.isArray(v) && v.length === 0)

/** Each key of the work the answer holds a value under, by its path. */
export function workIn(answer: unknown, at = ''): string[] {
  if (answer === null || typeof answer !== 'object') return []
  if (Array.isArray(answer)) return answer.flatMap((v, i) => workIn(v, `${at}[${i}]`))
  return Object.entries(answer).flatMap(([key, v]) => {
    const path = `${at}.${key}`
    if (key in FIXED) return v === null || v === FIXED[key] ? [] : [`${path} is ${JSON.stringify(v)}`]
    if (WORK_KEYS.has(key)) return nothing(v) ? [] : [`${path} is ${JSON.stringify(v)?.slice(0, 80)}`]
    return workIn(v, path)
  })
}

/** Further calls of an open read, each of which would give the work away if its filter, order or kind did. */
export const OTHER_CALLS: Record<string, Array<(w: ProjectWorld) => Record<string, unknown>>> = {
  getTaskList: [
    ...['backlog', 'todo', 'inProgress', 'done', 'late', 'noAgent'].map(card => () => ({ card })),
    ...['rank', 'priority', 'due', 'updated', 'newest'].map(sort => () => ({ sort })),
    () => ({ executionState: 'FAILED' }),
  ],
  getBoardView: [() => ({ boardId: undefined, kind: 'EXECUTION' }), () => ({ boardId: undefined, kind: 'STATE' }), () => ({ kind: 'EXECUTION' })],
  getTimeline: [() => ({ from: '2027-02-20', to: '2027-03-20' })],
  getTasks: [() => ({ includeArchived: true }), () => ({ state: 'TODO' }), () => ({ state: undefined })],
  getTaskByKey: [() => ({ taskKey: 'WORLD-2' })],
  getTask: [w => ({ taskId: w.other.id })],
  findInPlace: [() => ({ kind: 'BOARD', text: 'Exec' }), () => ({ kind: 'TASK' }), () => ({ kind: 'ROUTINE' }), () => ({ kind: 'WORKROOM', text: 'W' })],
  pinItem: [w => ({ kind: 'BOARD', itemId: `${w.project.id}:execution` }), w => ({ kind: 'ROUTINE', itemId: w.routine.id })],
}
