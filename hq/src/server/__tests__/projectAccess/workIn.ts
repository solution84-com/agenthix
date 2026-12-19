/** What an answer holds of the work, by key: for values no marker can be put in, such as a count, a date or an id. */
import type { ProjectWorld } from './world'

/** Keys of the second column of access.md A7, under which an answer to someone who doesn't see the work has nothing. */
export const WORK_KEYS: ReadonlySet<string> = new Set([
  'result', 'runState', 'executionState', 'runStateReason', 'runId', 'modelChoice', 'lastWorkedAt', 'runStartedBy', 'runOnBehalfOfUserId', 'queueDepth',
  'queuedByUserId', 'queuedByAgentId', 'queuedBySessionId', 'scheduleAt', 'scheduleNextDueAt', 'scheduleSetByUserId', 'scheduleSetByAgentId',
  'startAt', 'runWait', 'runDetail', 'needsYou', 'needsYouCount', 'runningCount', 'runCount', 'lastRunAt', 'atWork', 'slices', 'startedBy',
  'executionSiteId', 'executionSite', 'site', 'defaultAgentId', 'runTimeLimitMinutes', 'runTurnLimit', 'archiveFinishedAfterDays',
  'workspaceId', 'branchId', 'applicationData', 'sessionId', 'rewordedById', 'rewordedAt',
])

const nothing = (v: unknown): boolean => v === null || v === undefined || v === 0 || v === false || (Array.isArray(v) && v.length === 0)

/** Each key of the work the answer holds a value under, by its path. */
export function workIn(answer: unknown, at = ''): string[] {
  if (answer === null || typeof answer !== 'object') return []
  if (Array.isArray(answer)) return answer.flatMap((v, i) => workIn(v, `${at}[${i}]`))
  return Object.entries(answer).flatMap(([key, v]) => {
    const path = `${at}.${key}`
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
  getTasks: [() => ({ includeArchived: true }), () => ({ state: 'TODO' }), () => ({ state: undefined })],
  getTaskByKey: [() => ({ taskKey: 'WORLD-2' })],
  findTasks: [() => ({ as: 'subtask', text: undefined }), () => ({ as: 'blocker', text: 'WORLD-' }), () => ({ as: 'due', text: undefined }), () => ({ as: 'due', text: 'FARAWY-' })],
  getTask: [w => ({ taskId: w.other.id })],
  getRoadmap: [
    ...[{ groupBy: 'date' }, { flow: true }, { attention: ['blocked'], flow: true }, { attention: ['risk', 'blocked'] }, { statuses: ['TODO:To do', 'BACKLOG:Backlog'] }, { priorities: ['HIGH', 'LOW'] }, { from: ['unseen'] }, { from: ['FARAWY'] }, { from: ['space:far-space', 'yours'] }, { noMilestone: false }, { dates: true }, { dates: true, groupBy: 'date' }].map(more => () => ({ projectId: undefined, ...more })), () => ({ dates: true }),
    w => ({ agentIds: [w.agent.id] }), w => ({ projectId: undefined, agentIds: [w.agent.id, 'nobody'], flow: true }), () => ({ flow: true }),
  ],
  getTimelineRows: [w => ({ taskId: undefined, milestone: w.milestone.id }), ...[{}, { projectId: undefined }, { projectId: undefined, from: ['FARAWY'] }, { projectId: undefined, from: ['space:far-space'] }].map(more => () => ({ taskId: undefined, none: true, ...more })), w => ({ taskId: w.other.id })],
  getNoMilestoneTasks: [{ projectId: undefined }, { projectId: undefined, from: ['FARAWY'] }, { projectId: undefined, from: ['space:far-space'] }].map(more => () => more),
  getOperationalTasks: [{ projectId: undefined }, { projectId: undefined, tab: 'done' }, { projectId: undefined, from: ['FARAWY'] }, { projectId: undefined, from: ['space:far-space'] }].map(more => () => more),
  getReleasedMilestones: [() => ({ projectId: undefined, dates: true }), () => ({ projectId: undefined, flow: true }), () => ({ projectId: undefined, from: ['space:far-space'] }), w => ({ agentIds: [w.agent.id] })],
  findInPlace: [() => ({ kind: 'BOARD', text: 'Exec' }), () => ({ kind: 'TASK' }), () => ({ kind: 'ROUTINE' }), () => ({ kind: 'WORKROOM', text: 'W' })],
  pinItem: [w => ({ kind: 'BOARD', itemId: `${w.project.id}:execution` }), w => ({ kind: 'ROUTINE', itemId: w.routine.id })],
}
