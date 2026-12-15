/**
 * AS3: what is open to a Viewer and a Planner says nothing of the work. Every operation in the open list (`calls.ts`) is
 * called as each of them, and as someone the project is open to who isn't in it, over a task with a value in every field
 * and a comment and an Activity row of every kind. Their whole answer holds none of the second column of access.md A7:
 * not its words (`SECRET`), not its ids and fixed words (`WORK_VALUES`), and nothing under a key that names one.
 *
 * AS7: the same answers, over tasks with a parent, a milestone, a blocker and a subtask in a project none of them can open,
 * hold no id, key or project of it, and no name but the parent's and the milestone's.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../../storage/workspaceStore', async () => {
  const actual = await vi.importActual<object>('../../../storage/workspaceStore')
  const { workspaceRow } = await import('./world')
  return { ...actual, getWorkspace: vi.fn(async (id: string) => workspaceRow(id)) }
})
vi.mock('../../../features/switches', async () => {
  const actual = await vi.importActual<object>('../../../features/switches')
  return { ...actual, isOrgFeatureOn: async () => true }
})

import { prisma } from '../../../test/db'
import { createProject, createTeamSpace, epicTypeOf } from '../../../test/factories'
import { OPEN_TO } from './calls'
import { milestoneAddress } from '../../../projects/planning/milestoneAddress'
import { callOperation } from '../../controlplane/operations'
import { callerOf, WAYS } from './callers'
import { callAs } from './compare'
import { answerOf } from './differential'
import { everyOperation, type ServedOperation } from './everyOperation'
import { TOOL_ALSO, TOOLS_OPEN_TO } from './toolCalls'
import { argsFor, freshWorld, PLAN, SECRET, WORK_VALUES, type ProjectWorld, type Who } from './world'
import { OTHER_CALLS, workIn, WORK_KEYS } from './workIn'

const open = everyOperation().filter(op => op.name in OPEN_TO)

const read = (said: string): unknown => (said === 'undefined' ? null : JSON.parse(said))

/** What no open read gives anyone today; kept in the check for the day one does. */
const NEVER_ANSWERED: ReadonlySet<string> = new Set(['world-artefact', 'applicationData', 'branchId', 'sessionId', 'rewordedById', 'rewordedAt'])

const FAR_KEY = 'FARAWY', FAR_SECRET = 'Nobody here may read this'
/** The milestones elsewhere, one of them released, and all that may be said of one wherever it is named (access.md A14). */
const DAYS_ELSEWHERE = ['A day elsewhere', 'A day gone elsewhere']
/** A14's row, the way to its page, and the reader's own tasks in it: those named, their ids, and those in no card counted. */
const SAID_OF_A_DAY = new Set(['name', 'date', 'released', 'total', 'done', 'atRisk', 'address', 'opensAs', 'unseen', 'tasks', 'taskIds', 'ungroupedTasks'])

/** What an answer says beside the name of a milestone elsewhere that it may not, by its path: the day it was released, above all, which a comparison of words can't see. */
function tooMuchOfADay(answer: unknown, at = ''): string[] {
  if (answer === null || typeof answer !== 'object') return []
  const said = Array.isArray(answer) || !DAYS_ELSEWHERE.includes((answer as { name?: string }).name ?? '') ? [] : Object.keys(answer).filter(k => !SAID_OF_A_DAY.has(k)).map(k => `${at}.${k}`)
  return [...said, ...Object.entries(answer).flatMap(([key, v]) => tooMuchOfADay(v, `${at}.${key}`))]
}

type OpenWorld = ProjectWorld & { /** What no answer may say of the project elsewhere. */ farAway: string[]; farMilestone: string }

/**
 * The project is open to its space, so the outsider, who is in the space, is one of those who see its tasks (A6a). A
 * project nobody here is in holds a parent and a milestone of its tasks, one of their blockers, and a late task under one
 * of them and on its milestone.
 */
async function openWorld(): Promise<OpenWorld> {
  const w = await freshWorld()
  await prisma.project.update({ where: { id: w.project.id }, data: { accessLevel: 'SPACE' } })
  const far = await createProject({ accessLevel: 'PRIVATE', key: FAR_KEY, name: FAR_SECRET, spaceId: (await createTeamSpace({ key: 'far-space', name: 'A space elsewhere' })).id })
  const milestone = await prisma.milestone.create({ data: { projectId: far.id, number: 9, name: DAYS_ELSEWHERE[0]!, date: new Date('2027-02-02'), description: FAR_SECRET } })
  const gone = await prisma.milestone.create({ data: { projectId: far.id, number: 10, name: DAYS_ELSEWHERE[1]!, date: new Date('2027-03-03'), description: FAR_SECRET, releasedAt: new Date('2027-03-04T05:06:07Z') } })
  const task = (number: number, title: string, more: object = {}) =>
    prisma.task.create({ data: { projectId: far.id, number, title, description: FAR_SECRET, state: 'TODO', onBehalfOfUserId: w.member.id, ...more } })
  const parent = await task(1, 'A task elsewhere'), blocker = await task(2, FAR_SECRET)
  const subtask = await task(3, FAR_SECRET, { parentId: w.task.id, planFinish: new Date('2028-01-01') })
  const due = await task(4, FAR_SECRET, { milestoneId: w.milestone.id, planFinish: new Date('2028-01-01') })
  await prisma.task.update({ where: { id: w.task.id }, data: { parentId: parent.id } })
  await prisma.task.update({ where: { id: w.other.id }, data: { milestoneId: milestone.id } })
  await prisma.task.update({ where: { id: w.idle.id }, data: { parentId: parent.id, milestoneId: milestone.id } })
  // What the roadmap draws: epics, on the milestone elsewhere, on this project's and on none, each waiting for the blocker, and one holding it up.
  const epic = { projectId: w.project.id, typeId: await epicTypeOf(w.project.id), state: 'TODO' as const, onBehalfOfUserId: w.member.id, assignedAgentId: w.agent.id }
  const epics = await Promise.all([{ milestoneId: milestone.id }, { milestoneId: w.milestone.id }, {}, { milestoneId: gone.id }].map((due, n) => prisma.task.create({ data: { ...epic, ...due, number: 800 + n, title: `${PLAN} ${n}` } })))
  await prisma.taskBlock.create({ data: { taskId: blocker.id, blockedById: epics[1]!.id } })
  await prisma.taskBlock.createMany({ data: [w.task, w.idle, epics[0]!, epics[2]!].map(t => ({ taskId: t.id, blockedById: blocker.id })) })
  return { ...w, farMilestone: milestone.id, farAway: [FAR_KEY, FAR_SECRET, far.id, milestone.id, gone.id, parent.id, blocker.id, subtask.id, due.id] }
}

async function callsOf(op: ServedOperation, w: ProjectWorld, who: Who) {
  const calls: Record<string, unknown>[] = [{}, ...(OTHER_CALLS[op.name] ?? []).map(more => more(w))]
  // And the milestone elsewhere, at the one address it has for them.
  if (op.name === 'getMilestoneElsewhere') calls.push({ address: milestoneAddress((w as OpenWorld).farMilestone) })
  if (op.name === 'getTimelineRows') calls.push({ taskId: undefined, milestone: milestoneAddress((w as OpenWorld).farMilestone) })
  return Promise.all(calls.map(async more => ({ with: JSON.stringify(more), answer: await callAs(op, w, who, more) })))
}

/** What each tool open to them is called with besides, each of which would give the work away if it could. */
const OTHER_TOOL_CALLS: Record<string, Array<(w: ProjectWorld) => Record<string, unknown>>> = {
  get_task_details: [w => ({ taskId: w.task.id }), w => ({ taskId: w.other.id }), w => ({ taskId: w.idle.id }), () => ({ taskId: 'WORLD-1' })],
  update_task: [w => ({ taskId: w.task.id, columnId: undefined, state: undefined })],
  list_tasks: [() => ({ executionState: 'FAILED' }), () => ({ includeArchived: true })],
  get_board: [() => ({ boardId: undefined, kind: 'EXECUTION' }), () => ({ boardId: undefined, kind: 'STATE' })],
}

describe('what a tool open to them answers says nothing of the work, or of a project they can\'t open @AS3 @AS7 @SC-2388', () => {
  it.each(['viewer', 'planner', 'outsider'] as const)('to a %s, by their connection and in their own space', async (who) => {
    const problems: string[] = []
    let answered = 0
    let w = await openWorld()
    for (const name of Object.keys(TOOLS_OPEN_TO)) {
      for (const way of WAYS) {
        for (const more of [() => ({}), ...(OTHER_TOOL_CALLS[name] ?? [])]) {
          const args = { ...argsFor(w), ...TOOL_ALSO[name]?.(w), ...more(w) }
          const answer = await answerOf(async () => callOperation(name, await callerOf(way, w.people[who].id, w), args), w, who)
          const said = 'answered' in answer ? answer.answered : answer.refused
          for (const value of [SECRET, ...WORK_VALUES, ...w.farAway]) if (said.includes(value)) problems.push(`${name} by ${way} says ${value}`)
          if ('answered' in answer) {
            answered++
            problems.push(...workIn(read(said)).map(p => `${name} by ${way}: ${p}`), ...tooMuchOfADay(read(said)).map(p => `${name} by ${way} says too much of a milestone elsewhere: ${p}`))
            if (TOOLS_OPEN_TO[name]!.who === 'planner' || name === 'add_comment') w = await openWorld()
          }
        }
      }
    }
    expect([...new Set(problems)], `\n${problems.join('\n')}`).toEqual([])
    expect(answered).toBeGreaterThan(who === 'planner' ? 25 : 10)
  }, 300_000)
})

it('and the same tools do say it to its admin, so its absence above means something @AS3 @SC-2388', async () => {
  const w = await openWorld()
  const ask = async (name: string, args: object) => answerOf(async () => callOperation(name, await callerOf('connection', w.people.admin.id, w), args), w, 'admin')
  const said = JSON.stringify([await ask('get_task_details', { taskId: 'WORLD-1' }), await ask('list_tasks', { projectId: 'WORLD', executionState: 'FAILED' })])
  for (const value of [SECRET, 'FAILED', 'WORLD-1']) expect(said).toContain(value)
})

describe('what is open says nothing of the work, or of a project they can\'t open @AS3 @AS7 @SC-2388', () => {
  it.each(['viewer', 'planner', 'outsider'] as const)('to a %s', async (who) => {
    const problems: string[] = []
    let w = await openWorld()
    for (const op of open) {
      if (who === 'outsider' && OPEN_TO[op.name]!.who === 'planner') continue
      for (const call of await callsOf(op, w, who)) {
        // Activity says that a run failed (A7), in the same word as a task's run state.
        const said = ('answered' in call.answer ? call.answer.answered : call.answer.refused).replaceAll('"kind":"RUN_FAILED"', '"kind":""')
        for (const value of [SECRET, ...WORK_VALUES, ...w.farAway]) if (said.includes(value)) problems.push(`${op.name} ${call.with} says ${value}`)
        if ('answered' in call.answer) problems.push(...workIn(read(said)).map(p => `${op.name} ${call.with}: ${p}`), ...tooMuchOfADay(read(said)).map(p => `${op.name} ${call.with} says too much of a milestone elsewhere: ${p}`))
      }
      if (op.kind === 'action') w = await openWorld()
    }
    expect([...new Set(problems)], `\n${problems.join('\n')}`).toEqual([])
  }, 300_000)

  it('and does name the parent and the milestone elsewhere, so the rest is left out on purpose @AS7', async () => {
    const w = await openWorld()
    const task = open.find(op => op.name === 'getTaskByKey')!
    const said = JSON.stringify([await callAs(task, w, 'viewer'), await callAs(task, w, 'viewer', { taskKey: 'WORLD-4' })])
    for (const name of ['A task elsewhere', 'A day elsewhere']) expect(said).toContain(name)
  })

  it('and does say it to its admin: the same calls give them every one of those values, so its absence above means something', async () => {
    const w = await openWorld()
    let said = ''
    const keys = new Set<string>()
    for (const op of open) {
      if (op.kind !== 'query') continue
      for (const call of await callsOf(op, w, 'admin')) {
        if (!('answered' in call.answer)) continue
        said += call.answer.answered
        for (const found of workIn(read(call.answer.answered))) keys.add(/\.(\w+) is /.exec(found)![1]!)
      }
    }
    expect([SECRET, ...WORK_VALUES].filter(v => !said.includes(v) && !NEVER_ANSWERED.has(v))).toEqual([])
    expect([...WORK_KEYS].filter(k => !keys.has(k) && !NEVER_ANSWERED.has(k))).toEqual([])
  }, 300_000)
})
