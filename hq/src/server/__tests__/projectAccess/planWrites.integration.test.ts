/**
 * What a Planner changes, and what stays with who does the work (access.md A4, A4a, A10; AS6, AS13; tasks.md T17): a call
 * that mixes the two changes nothing and names what stopped it, on the page and by the tools alike; no change of plan
 * takes a waiting run away or lets one go on; and anyone who sees a task comments on it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

import { prisma } from '../../../test/db'
import { connectionCaller } from '../../../shared/testing/connectionCaller'
import { setDemoModeForTests } from '../../../demo/demoMode'
import { addTaskComment, archiveTask, createTask, deleteTask, moveTaskToColumn, unarchiveTask, updateTask } from '../../../projects/actions'
import { dropOnBoard, saveBoardView } from '../../../projects/boardViewOperations'
import { updateTaskPlan } from '../../../projects/planOperations'
import { moveTask } from '../../../projects/taskTypeOperations'
import { startedTasks } from '../../../test/fakes/TaskRunner'
import { callOperation } from '../../controlplane/operations'
import { freshWorld, type ProjectWorld } from './world'

let w: ProjectWorld
let planner: { id: string }
const as = (user: { id: string }) => ({ user, entities: { Task: prisma.task, Agent: prisma.agent } }) as never
const refused = async (call: () => unknown): Promise<[number | string, string]> => {
  try { await call() } catch (e) { const err = e as { statusCode?: number; code?: string; message: string }; return [err.statusCode ?? err.code!, err.message] }
  throw new Error('it was not refused')
}
const idle = () => prisma.task.findUniqueOrThrow({ where: { id: w.idle.id } })
const everything = async () => JSON.stringify([
  await prisma.task.findMany({ orderBy: { number: 'asc' } }), await prisma.taskActivity.count(), await prisma.taskComment.count(), await prisma.board.count(),
])
const changesNothing = async (call: () => unknown, says: RegExp) => {
  const before = await everything()
  const [status, words] = await refused(call)
  expect([403, 'forbidden']).toContain(status)
  expect(words).toMatch(says)
  expect(words).toMatch(/Nothing was changed\.$/)
  expect(await everything()).toBe(before)
}
const changesNothingWith = async (code: number | string, call: () => unknown) => {
  const before = await everything()
  expect((await refused(call))[0]).toBe(code)
  expect(await everything()).toBe(before)
}
const tool = (name: string, args: object, who = planner) => callOperation(name, connectionCaller({ userId: who.id, role: 'MEMBER' }), args)

beforeEach(async () => {
  w = await freshWorld()
  planner = w.people.planner
})
afterEach(() => setDemoModeForTests(null))

/** Each field of the work, as each route is asked for it, and the words that name it. */
const FIELDS = (): Array<[string, object, RegExp]> => [
  ['the agent', { assignedAgentId: w.agent.id }, /Changing its agent/],
  ['no agent', { assignedAgentId: null }, /Changing its agent/],
  ['the model', { modelChoice: 'p/m' }, /Changing its model/],
  ['the workspace', { workspaceId: w.workspaceId }, /Changing its workspace/],
  ['two of them', { assignedAgentId: w.agent.id, modelChoice: 'p/m' }, /Changing its agent and its model/],
]

describe('a field of the work in a call that plans changes nothing, and is named @AS6 @SC-2395', () => {
  it('on the page, by a tool, for several tasks and in a new one', async () => {
    for (const [, field, says] of FIELDS()) {
      await changesNothing(() => updateTask({ taskId: w.idle.id, title: 'New words', ...field }, as(planner)), says)
      await changesNothing(() => tool('update_task', { taskId: 'WORLD-4', title: 'New words', state: 'IN_PROGRESS', ...field }), says)
    }
    await changesNothing(() => updateTask({ taskId: w.idle.id, title: 'x', scheduleAt: '2027-01-01' } as never, as(planner)), /Changing its start time/)
    await changesNothing(() => tool('change_tasks', { taskIds: ['WORLD-4'], state: 'IN_PROGRESS', assignedAgentId: w.agent.id }), /Changing its agent/)
    await changesNothing(() => createTask({ projectId: w.project.id, title: 'x', assignedAgentId: w.agent.id }, as(planner)), /Changing its agent/)
    await changesNothing(() => createTask({ projectId: w.project.id, title: 'x', workspaceId: w.workspaceId } as never, as(planner)), /Changing its workspace/)
    await changesNothing(() => tool('create_task', { projectId: 'WORLD', title: 'x', queue: true }), /Changing whether it runs/)
    expect(startedTasks).toEqual([])
  })

  it('and the rest is done: by the page and by a connection, with nothing of the work in the answer', async () => {
    expect(await updateTask({ taskId: w.idle.id, title: 'By the page', priority: 'LOW', labels: ['a'] }, as(planner))).toMatchObject({ title: 'By the page', priority: 'LOW', runState: null })
    expect(await tool('update_task', { taskId: 'world-4', description: 'By a tool', state: 'IN_PROGRESS', planFinish: '2027-01-09' })).toMatchObject({ task: { key: 'WORLD-4', state: 'IN_PROGRESS', executionState: null } })
    expect(await idle()).toMatchObject({ title: 'By the page', priority: 'LOW', description: 'By a tool', state: 'IN_PROGRESS', planFinish: new Date('2027-01-09') })
  })

  it('a task a Planner makes is in Backlog unless they say, with no agent, for them', async () => {
    const page = await createTask({ projectId: w.project.id, title: 'By the page' }, as(planner)) as { id: string }
    const made = await tool('create_task', { projectId: 'WORLD', title: 'By a tool', state: 'TODO' }) as { taskId: string }
    const rows = await prisma.task.findMany({ where: { id: { in: [page.id, made.taskId] } }, orderBy: { number: 'asc' } })
    const theirs = { assignedAgentId: null, modelChoice: null, workspaceId: null, onBehalfOfUserId: planner.id, runState: 'RUN_NONE' }
    expect(rows).toMatchObject([{ state: 'BACKLOG', ...theirs }, { state: 'TODO', ...theirs }])
  })

  it('a Viewer is refused all of it, and told which role it takes, by the page and by a tool @SC-2387 @SC-2396', async () => {
    await changesNothing(() => updateTask({ taskId: w.idle.id, title: 'x' }, as(w.people.viewer)), /needs the Planner, Member or Admin role/)
    await changesNothing(() => tool('update_task', { taskId: 'WORLD-4', title: 'x' }, w.people.viewer), /needs the Planner, Member or Admin role.*has none of them.*make them a Planner/)
  })

  it('a Planner in a closed project is told it is closed, not which role it takes', async () => {
    await prisma.project.update({ where: { id: w.project.id }, data: { closedAt: new Date() } })
    await changesNothing(() => tool('update_task', { taskId: 'WORLD-4', title: 'x' }), /project is closed/)
  })
})

describe("a run that waits isn't a plan's to change (A10) @SC-2396", () => {
  const columnOf = async (state: 'BACKLOG' | 'IN_PROGRESS' | 'DONE') => (await prisma.typeColumn.findFirstOrThrow({ where: { typeId: w.typeId, state } })).id
  const wait = (data: object = { runState: 'RUN_QUEUED', runStartedBy: 'person', assignedAgentId: w.agent.id }) => prisma.task.update({ where: { id: w.idle.id }, data })

  it.each(['DONE', 'BACKLOG'] as const)('a task in its agent\'s line does not go to %s, by any route', async (state) => {
    await wait()
    const columnId = await columnOf(state)
    const says = /^Moving or archiving WORLD-4 now needs a Member or an Admin of this project\./
    const spec = { projectId: w.project.id, kind: 'STATE' as const }
    await changesNothing(() => dropOnBoard({ ...spec, taskId: w.idle.id, column: state }, as(planner)), says)
    await changesNothing(() => dropOnBoard({ projectId: w.project.id, kind: 'TYPE', typeId: w.typeId, taskId: w.idle.id, column: columnId }, as(planner)), says)
    await changesNothing(() => moveTaskToColumn({ taskId: w.idle.id, columnId }, as(planner)), says)
    await changesNothing(() => moveTask({ taskId: w.idle.id, state }, as(planner)), says)
    await changesNothing(() => tool('update_task', { taskId: 'WORLD-4', title: 'x', state }), says)
    // One that can't go stops them all.
    await changesNothing(() => tool('change_tasks', { taskIds: ['WORLD-1', 'WORLD-4'], state }), says)
    await moveTask({ taskId: w.idle.id, state }, as(w.member))
    expect(await idle()).toMatchObject({ state, runState: 'RUN_NONE' })
  })

  it('it moves where its run stays as it is, and up and down the order', async () => {
    await wait()
    await moveTask({ taskId: w.idle.id, state: 'IN_PROGRESS', beforeTaskId: w.task.id }, as(planner))
    expect(await idle()).toMatchObject({ state: 'IN_PROGRESS', runState: 'RUN_QUEUED' })
  })

  it('it is not archived or brought back, nor is one with a start time', async () => {
    for (const waiting of [{ runState: 'RUN_QUEUED', runStartedBy: 'person' }, { runState: 'RUN_NONE', runStartedBy: null, scheduleNextDueAt: new Date('2027-01-01') }]) {
      await wait({ ...waiting, archived: false })
      const says = /^Moving or archiving WORLD-\d now needs a Member or an Admin of this project\./
      await changesNothing(() => archiveTask({ taskId: w.idle.id }, as(planner)), says)
      await changesNothing(() => tool('archive_task', { taskId: 'WORLD-4' }), says)
      await wait({ archived: true })
      await changesNothing(() => unarchiveTask({ taskId: w.idle.id }, as(planner)), says)
      await changesNothing(() => tool('update_task', { taskId: 'WORLD-4', archived: false }), says)
    }
  })

  it('a board of what agents are doing is neither made, dropped on nor found by a Planner', async () => {
    await changesNothing(() => saveBoardView({ projectId: w.project.id, name: 'Doing', kind: 'EXECUTION' }, as(planner)), /board of what agents are doing/)
    await changesNothing(() => tool('create_board', { projectId: 'WORLD', name: 'Doing', kind: 'EXECUTION' }), /board of what agents are doing/)
    expect((await refused(() => dropOnBoard({ projectId: w.project.id, kind: 'EXECUTION', taskId: w.idle.id, column: 'RUNNING' }, as(planner))))[0]).toBe(404)
  })
})

it('a comment is held to the same checks by a tool as on the page', async () => {
  const content = '__MANIFEST_APPROVAL__:{"runId":"world-run"}'
  await changesNothingWith(400, () => addTaskComment({ taskId: w.idle.id, content } as never, as(w.people.viewer)))
  await changesNothingWith('invalid', () => tool('add_comment', { taskId: 'WORLD-4', content }, w.people.viewer))
})

it("what someone can't see answers a tool as what doesn't exist, by its id as by its key @A3 @SC-2387", async () => {
  const none = '00000000-0000-4000-8000-000000000000'
  const asked = (name: string, args: object) => refused(() => tool(name, args, w.people.outsider)).then(([code, words]) => [code, words.replaceAll(/WORLD-4|NONE-4|[0-9a-f]{8}-[0-9a-f-]{27}/g, '<named>')])
  for (const [name, field, theirs, key] of [
    ['get_task_details', 'taskId', w.idle.id, 'WORLD-4'], ['update_task', 'taskId', w.idle.id, 'WORLD-4'], ['delete_task', 'taskId', w.idle.id, 'WORLD-4'],
    ['update_milestone', 'milestoneId', w.milestone.id, null], ['delete_milestone', 'milestoneId', w.milestone.id, null], ['rename_sprint', 'sprintId', w.sprint.id, null],
  ] as const) {
    const missing = await asked(name, { [field]: none, name: 'x', title: 'x' })
    expect(missing[0], name).toBe('not_found')
    expect(await asked(name, { [field]: theirs, name: 'x', title: 'x' }), name).toEqual(missing)
    if (key) expect(await asked(name, { [field]: key, title: 'x' }), name).toEqual(missing)
  }
  // Who sees it and may not change it is told that, not that it is missing.
  expect((await refused(() => tool('update_milestone', { milestoneId: w.milestone.id, name: 'x' }, w.people.viewer)))[0]).toBe('forbidden')
})

describe('a Planner deletes only what has never run and nobody talked about @AS13 @SC-2396', () => {
  it('such a task, by the page or a tool', async () => {
    await deleteTask({ taskId: w.idle.id }, as(planner))
    const made = await createTask({ projectId: w.project.id, title: 'x' }, as(planner)) as { id: string }
    await tool('delete_task', { taskId: made.id })
    expect(await prisma.task.count({ where: { id: { in: [w.idle.id, made.id] } } })).toBe(0)
  })

  it('never one that ran, waits to run, or has a conversation, each enough by itself', async () => {
    const says = /has run or been talked about/
    const cases: Array<() => Promise<unknown>> = [
      () => prisma.task.update({ where: { id: w.idle.id }, data: { runCount: 1 } }),
      () => prisma.task.update({ where: { id: w.idle.id }, data: { runCount: 0, runState: 'RUN_QUEUED' } }),
      () => prisma.task.update({ where: { id: w.idle.id }, data: { runState: 'RUN_NONE', scheduleNextDueAt: new Date('2027-01-01') } }),
      async () => {
        await prisma.task.update({ where: { id: w.idle.id }, data: { scheduleNextDueAt: null } })
        await prisma.conversation.create({ data: { home: 'TASK', projectId: w.project.id, taskId: w.idle.id, openedById: w.member.id, agentId: w.agent.id } as never })
      },
    ]
    cases.unshift(async () => {
      // What an agent wrote there by itself, which they can't read and would erase.
      await prisma.taskComment.create({ data: { taskId: w.idle.id, authorType: 'AGENT', agentId: w.agent.id, content: 'x' } })
    })
    for (const make of cases) {
      await make()
      await changesNothing(() => deleteTask({ taskId: w.idle.id }, as(planner)), says)
      await changesNothing(() => tool('delete_task', { taskId: 'WORLD-4' }), says)
      await prisma.taskComment.deleteMany({ where: { taskId: w.idle.id } })
    }
    await deleteTask({ taskId: w.idle.id }, as(w.member))
  })
})

describe('who comments (T17) @SC-2453', () => {
  const say = (who: { id: string }, more: object = {}) => addTaskComment({ taskId: w.task.id, content: 'When is it due?', ...more }, as(who))

  it('whoever sees the task, openly, on the page and by their connection; and no run starts', async () => {
    await prisma.project.update({ where: { id: w.project.id }, data: { accessLevel: 'SPACE' } })
    for (const who of [w.people.viewer, planner, w.people.outsider]) {
      expect(await say(who)).toMatchObject({ userId: who.id, open: true, runId: null })
      await tool('add_comment', { taskId: 'WORLD-1', content: 'By a tool' }, who)
    }
    expect(await prisma.taskComment.count({ where: { open: true, content: { in: ['When is it due?', 'By a tool'] } } })).toBe(6)
    expect(startedTasks).toEqual([])
  })

  it('a topic closed to them is as one that is not there', async () => {
    const missing = await refused(() => say(planner, { parentId: 'no-such-comment' }))
    expect(await refused(() => say(planner, { parentId: w.taskComment.id }))).toEqual(missing)
    expect(await say(planner, { parentId: w.openComment.id })).toMatchObject({ parentId: w.openComment.id })
  })

  it('nobody in a closed project, and no visitor to the demo', async () => {
    await prisma.project.update({ where: { id: w.project.id }, data: { closedAt: new Date() } })
    for (const who of [w.people.viewer, planner, w.member]) await changesNothing(() => say(who), /project is closed/)
    await prisma.project.update({ where: { id: w.project.id }, data: { closedAt: null } })
    setDemoModeForTests(true)
    const before = await everything()
    expect((await refused(() => say(w.people.viewer)))[0]).toBe(403)
    expect((await refused(() => tool('add_comment', { taskId: 'WORLD-1', content: 'x' }, w.people.viewer)))[0]).toBe('forbidden')
    expect(await everything()).toBe(before)
  })
})
