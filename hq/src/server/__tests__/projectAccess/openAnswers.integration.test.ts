/**
 * AS3: what is open to a Viewer and a Planner says nothing of the work. Every operation in the open list (`calls.ts`) is
 * called as each of them, and as someone the project is open to who isn't in it, over a task with a value in every field
 * and a comment and an Activity row of every kind. Their whole answer holds none of the second column of access.md A7:
 * not its words (`SECRET`), not its ids and fixed words (`WORK_VALUES`), and nothing under a key that names one.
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
import { OPEN_TO } from './calls'
import { callOperation } from '../../controlplane/operations'
import { callerOf, WAYS } from './callers'
import { callAs } from './compare'
import { answerOf } from './differential'
import { everyOperation, type ServedOperation } from './everyOperation'
import { TOOL_ALSO, TOOLS_OPEN_TO } from './toolCalls'
import { argsFor, freshWorld, SECRET, WORK_VALUES, type ProjectWorld, type Who } from './world'
import { OTHER_CALLS, workIn, WORK_KEYS } from './workIn'

const open = everyOperation().filter(op => op.name in OPEN_TO)

const read = (said: string): unknown => (said === 'undefined' ? null : JSON.parse(said))

/** What no open read gives anyone today; kept in the check for the day one does. */
const NEVER_ANSWERED: ReadonlySet<string> = new Set(['world-artefact', 'applicationData', 'branchId', 'sessionId', 'rewordedById', 'rewordedAt'])

/** The project is open to its space, so the outsider, who is in the space, is one of those who see its tasks (A6a). */
async function openWorld(): Promise<ProjectWorld> {
  const w = await freshWorld()
  await prisma.project.update({ where: { id: w.project.id }, data: { accessLevel: 'SPACE' } })
  return w
}

async function callsOf(op: ServedOperation, w: ProjectWorld, who: Who) {
  const calls = [{}, ...(OTHER_CALLS[op.name] ?? []).map(more => more(w))]
  return Promise.all(calls.map(async more => ({ with: JSON.stringify(more), answer: await callAs(op, w, who, more) })))
}

/** What each tool open to them is called with besides, each of which would give the work away if it could. */
const OTHER_TOOL_CALLS: Record<string, Array<(w: ProjectWorld) => Record<string, unknown>>> = {
  get_task_details: [w => ({ taskId: w.task.id }), w => ({ taskId: w.other.id }), w => ({ taskId: w.idle.id }), () => ({ taskId: 'WORLD-1' })],
  update_task: [w => ({ taskId: w.task.id, columnId: undefined, state: undefined })],
  list_tasks: [() => ({ executionState: 'FAILED' }), () => ({ includeArchived: true })],
  get_board: [() => ({ boardId: undefined, kind: 'EXECUTION' }), () => ({ boardId: undefined, kind: 'STATE' })],
}

describe('what a tool open to them answers says nothing of the work @AS3', () => {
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
          for (const value of [SECRET, ...WORK_VALUES]) if (said.includes(value)) problems.push(`${name} by ${way} says ${value}`)
          if ('answered' in answer) {
            answered++
            problems.push(...workIn(read(said)).map(p => `${name} by ${way}: ${p}`))
            if (TOOLS_OPEN_TO[name]!.who === 'planner' || name === 'add_comment') w = await openWorld()
          }
        }
      }
    }
    expect([...new Set(problems)], `\n${problems.join('\n')}`).toEqual([])
    expect(answered).toBeGreaterThan(who === 'planner' ? 25 : 10)
  }, 300_000)
})

it('and the same tools do say it to its admin, so its absence above means something @AS3', async () => {
  const w = await openWorld()
  const ask = async (name: string, args: object) => answerOf(async () => callOperation(name, await callerOf('connection', w.people.admin.id, w), args), w, 'admin')
  const said = JSON.stringify([await ask('get_task_details', { taskId: 'WORLD-1' }), await ask('list_tasks', { projectId: 'WORLD', executionState: 'FAILED' })])
  for (const value of [SECRET, 'FAILED', 'WORLD-1']) expect(said).toContain(value)
})

describe('what is open says nothing of the work @AS3', () => {
  it.each(['viewer', 'planner', 'outsider'] as const)('to a %s', async (who) => {
    const problems: string[] = []
    let w = await openWorld()
    for (const op of open) {
      if (who === 'outsider' && OPEN_TO[op.name]!.who === 'planner') continue
      for (const call of await callsOf(op, w, who)) {
        // Activity says that a run failed (A7), in the same word as a task's run state.
        const said = ('answered' in call.answer ? call.answer.answered : call.answer.refused).replaceAll('"kind":"RUN_FAILED"', '"kind":""')
        for (const value of [SECRET, ...WORK_VALUES]) if (said.includes(value)) problems.push(`${op.name} ${call.with} says ${value}`)
        if ('answered' in call.answer) problems.push(...workIn(read(said)).map(p => `${op.name} ${call.with}: ${p}`))
      }
      if (op.kind === 'action') w = await openWorld()
    }
    expect([...new Set(problems)], `\n${problems.join('\n')}`).toEqual([])
  }, 300_000)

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
