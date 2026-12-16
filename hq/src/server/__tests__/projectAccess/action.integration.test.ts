/**
 * AS1: every action Wasp serves answers a Viewer and a Planner as it answers someone outside the project, unless it is listed
 * as open to them (`calls.ts`). One added later is called here without anyone adding it.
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

import { answersOf, problemsWith } from './compare'
import { everyOperation } from './everyOperation'
import { freshWorld } from './world'

it('every action @AS1 @SC-2385 @SC-2518', async () => {
  const operations = everyOperation().filter(op => op.kind === 'action')
  expect(operations.length).toBeGreaterThan(300)
  const problems: string[] = []
  let world = await freshWorld()
  for (const op of operations) {
    const called = await answersOf(op, world)
    world = called.world
    problems.push(...problemsWith(op, called.answers))
  }
  expect(problems, `\n${problems.join('\n')}`).toEqual([])
}, 600_000)
