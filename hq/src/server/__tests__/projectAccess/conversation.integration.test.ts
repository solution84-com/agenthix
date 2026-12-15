/**
 * A1a: in a project's conversation, a Viewer and a Planner are as anyone outside the project. All three are added to it by
 * name; whatever they then ask for, each gets what the outsider gets: what people wrote there, and nothing drawn from the
 * project. The role never puts them in one (`query` and `action`, where nobody is added).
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

import { prisma } from '../../../test/db'
import { callAs, problemsIn } from './compare'
import { everyOperation } from './everyOperation'
import { OPEN_TO } from './calls'
import type { Answers } from './differential'
import { freshWorld, SECRET, type ProjectWorld } from './world'

async function worldWithAllThreeIn(): Promise<ProjectWorld> {
  const w = await freshWorld()
  for (const who of ['outsider', 'viewer', 'planner'] as const) {
    await prisma.conversationMember.create({ data: { conversationId: w.conversation.id, personId: w.people[who].id, role: 'MEMBER', addedById: w.people.admin.id } })
  }
  return w
}

it.each(['query', 'action'] as const)('every %s, with a Viewer, a Planner and an outsider in the conversation @A1a @SC-2394', async (kind) => {
  const problems: string[] = []
  let inIt = 0
  let world = await worldWithAllThreeIn()
  for (const op of everyOperation().filter(o => o.kind === kind)) {
    const answers = {} as Answers
    for (const who of ['outsider', 'viewer', 'planner', 'admin'] as const) {
      answers[who] = await callAs(op, world, who)
      if (kind === 'action' && ('answered' in answers[who] || who === 'admin')) world = await worldWithAllThreeIn()
    }
    if ('answered' in answers.outsider && answers.outsider.answered.includes(SECRET)) inIt++
    problems.push(...problemsIn(op.name, answers, OPEN_TO[op.name]?.who, false, true).leaks)
  }
  expect(problems, `\n${problems.join('\n')}`).toEqual([])
  if (kind === 'query') expect(inIt, 'the outsider reads what was written in the conversation').toBeGreaterThan(0)
}, 600_000)
