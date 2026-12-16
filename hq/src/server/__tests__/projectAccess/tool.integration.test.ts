/**
 * AS1: every agent tool, and every socket room, answers a Viewer and a Planner as it answers someone outside the project,
 * unless it is listed as open to them (`toolCalls.ts`). A tool is called three ways: by the person's own connection, by a
 * chat in their own space, and by a chat in the project. One added later is called here without anyone adding it.
 */
import { expect, it, vi } from 'vitest'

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

import { callOperation, operations } from '../../controlplane/operations'
import { roomChecks } from '../../roomAccess'
import { answerOf, type Answers } from './differential'
import { callerOf, runOf, WAYS } from './callers'
import { ALL_CONTROL_PLANE_TOOLS } from '../../controlplane/toolSchemas'
import { isOpened, problemsIn } from './compare'
import { argsFor, freshWorld } from './world'
import { OWN_RUN, ROOMS_OPEN_TO, TOOL_ALSO, TOOL_NOT_REACHED, TOOLS_OPEN_TO } from './toolCalls'

/** A task is named only to the tools that take one, as the tools' schemas let through: named to another, it would be refused before the tool itself. */
const TAKES_A_TASK: ReadonlySet<string> = new Set(ALL_CONTROL_PLANE_TOOLS.filter(t => 'taskId' in t.schema).map(t => t.name))

it('every agent tool @AS1 @SC-2385 @SC-2518', async () => {
  const problems: string[] = []
  let world = await freshWorld()
  for (const name of Object.keys(operations).sort()) {
    const reached: boolean[] = []
    let last: string[] = []
    const opened = { viewer: false, planner: false }
    for (const way of WAYS) {
      const answers = {} as Answers
      for (const who of ['outsider', 'viewer', 'planner', 'admin'] as const) {
        const caller = await callerOf(way, world.people[who].id, world)
        const args = { ...argsFor(world), ...(TAKES_A_TASK.has(name) ? {} : { taskId: undefined }), ...(OWN_RUN.has(name) ? runOf(caller) : {}), ...TOOL_ALSO[name]?.(world) }
        answers[who] = await answerOf(() => callOperation(name, caller, args), world, who)
        if ('answered' in answers[who]) world = await freshWorld()
      }
      for (const who of ['viewer', 'planner'] as const) opened[who] ||= isOpened(answers, who)
      const found = problemsIn(`${name} by ${way}`, answers, TOOLS_OPEN_TO[name]?.who, false)
      problems.push(...found.leaks)
      reached.push(found.reached)
      last = found.unreached
    }
    const open = TOOLS_OPEN_TO[name]?.who
    if (open && (!opened.planner || (open === 'viewer' && !opened.viewer))) problems.push(`${name}: it is listed as open to a ${open}, and answers them as an outsider every way it is called`)
    if (reached.includes(true) === TOOL_NOT_REACHED.has(name)) problems.push(...(last.length ? last : [`${name}: take it off TOOL_NOT_REACHED; a call reaches the project now`]))
  }
  expect(problems, `\n${problems.join('\n')}`).toEqual([])
}, 600_000)

it('every socket room @AS1 @SC-2390', async () => {
  const w = await freshWorld()
  const ids: Record<string, string> = {
    'session:': w.session.id, 'task:': w.task.id, 'plan:': w.task.id, 'board:': w.board.id, 'conversation:': w.conversation.id, 'workspace:': w.workspaceId,
  }
  const checks = await roomChecks()
  expect(checks.map(([prefix]) => prefix).sort(), 'a new room needs an id here, and a decision in ROOMS_OPEN_TO').toEqual(Object.keys(ids).sort())
  for (const [prefix, check] of checks) {
    const may = Object.fromEntries(await Promise.all((['outsider', 'viewer', 'planner', 'admin'] as const).map(async who => [who, await check(ids[prefix]!, w.people[who].id)])))
    const open = ROOMS_OPEN_TO.has(prefix)
    expect(may, prefix).toEqual({ outsider: false, viewer: open, planner: open, admin: true })
  }
})
