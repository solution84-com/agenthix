/**
 * Every record of a project that has an address of its own, opened by someone who may not see it: the read behind its
 * page answers exactly as it does for a record that is not there, the same status and the same words, so an address
 * tells nobody that anything is behind it. The project's own admin is answered, so each address names something.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../socket', () => ({ emitTaskUpdated: vi.fn() }))
vi.mock('../../../storage/workspaceStore', async () => {
  const actual = await vi.importActual<object>('../../../storage/workspaceStore')
  const { workspaceRow } = await import('./world')
  return { ...actual, getWorkspace: vi.fn(async (id: string) => workspaceRow(id)) }
})

import { callAs } from './compare'
import { everyOperation } from './everyOperation'
import { freshWorld, type ProjectWorld, type Who } from './world'

const NONE = 'no-such-record'

/** The read behind each record's page, and an address of its kind that names nothing. `viewer`: closed to the project's Viewer too. */
const RECORDS: { address: string; read: string; none: Record<string, unknown>; viewer?: true }[] = [
  { address: '/projects/:key', read: 'getProjectByKey', none: { key: 'NOSUCH' } },
  { address: '/files/project/:ownerId', read: 'getProject', none: { projectId: NONE } },
  { address: '/tasks/:taskKey', read: 'getTaskByKey', none: { taskKey: 'NOSUCH-1' } },
  { address: '/milestones/:milestoneKey', read: 'getMilestoneByKey', none: { milestoneKey: 'NOSUCH-3' } },
  { address: '/projects/:key/sprints/:sprintId/plan', read: 'getProjectSprintTasks', none: { sprintId: NONE } },
  { address: '/projects/:key/boards/:boardId', read: 'getBoardView', none: { boardId: NONE } },
  { address: '/routines/:routineId', read: 'getRoutine', none: { routineId: NONE }, viewer: true },
  { address: '/workflows/:workflowId', read: 'getWorkflow', none: { workflowId: NONE }, viewer: true },
  { address: '/workflows/:workflowId/versions/:number', read: 'getWorkflowVersion', none: { workflowId: NONE }, viewer: true },
  { address: '/workflows/:workflowId/runs/:runId', read: 'getWorkflowRun', none: { runId: NONE }, viewer: true },
  { address: '/workspaces/:workspaceId/view', read: 'getWorkspace', none: { workspaceId: NONE }, viewer: true },
  { address: '/workspaces/:workspaceId/view, why not', read: 'getWorkspaceRefusal', none: { workspaceId: NONE }, viewer: true },
  { address: '/library/place-skills/:placeSkillId', read: 'getEditorView', none: { placeSkillId: NONE }, viewer: true },
  { address: '/library/proposals/:proposalId', read: 'getSkillProposalReview', none: { proposalId: NONE }, viewer: true },
  { address: '/sessions/:id', read: 'getSession', none: { id: NONE }, viewer: true },
  { address: '/runs/:runId', read: 'getRunPage', none: { runId: NONE }, viewer: true },
  { address: '/projects/:key/t/:conversationId', read: 'getConversation', none: { conversationId: NONE }, viewer: true },
]

describe('a record the person may not see is answered as one that is not there @SC-2387 @SC-396', () => {
  let w: ProjectWorld
  const operations = everyOperation()
  const ask = (read: string, who: Who, more?: Record<string, unknown>) => callAs(operations.find(o => o.name === read)!, w, who, more)
  beforeEach(async () => { w = await freshWorld() })

  it.each(RECORDS)('$address', async ({ read, none, viewer }) => {
    const missing = await ask(read, 'outsider', none)
    expect(await ask(read, 'outsider')).toEqual(missing)
    if (viewer) expect(await ask(read, 'viewer')).toEqual(missing)
    expect(await ask(read, 'admin')).not.toEqual(missing)
  })
})
