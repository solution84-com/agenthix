/**
 * An org admin may assign an agent to a project they are not in (adr-0062, spaces spec S9b); assigning reads nothing
 * there. This proves they read none of that project's work through the agent afterwards: its runs, its usage, its
 * memory, its conversations, its knowledge, and what any agent tool answers in their own chat or connection.
 *
 * Robin, an org admin, assigns Quill to the hidden private project, and Quill works there for the auditor. Each read
 * Robin can make of Quill, and each tool Robin's chat and connection can call, is asked before Quill works there and
 * after; no answer carries the work, and none changes. The auditor asks the same, and does see the work, so no
 * entry passes by answering nothing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const channel = vi.hoisted(() => ({ isOnline: vi.fn(), request: vi.fn() }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: channel }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { prisma } from '../../test/db'
import { createAgent, createTestTask, taskTypeOf } from '../../test/factories'
import { proofWorld, addHiddenProject, SENTINEL, type ProofWorld } from './spacesProofWorld'
import { answersOf, differing } from './spacesProofAnswers'
import { as, type Entry } from './spacesProofEntries'
import { addAgentToProject } from '../../projects/actions'
import { getAgentDetail, getAgentChatStats, getAgentPromptPreview, getAgents } from '../../agents/queries'
import { getAgentUsage } from '../../agents/agentUsageQueries'
import { getAgentAssignments } from '../../agents/agentAssignments'
import { getOrgAgents, getAgentProfile, getAgentPlace } from '../../agents/agentPlaceQueries'
import { getMemory, getMemoryChoices } from '../../memory/screen/queries'
import { getMyRuns, getRunsPage, getRunHistory } from '../../runs/queries'
import { getConversationInbox } from '../../conversations/inbox/getConversationInbox'
import { callOperation } from '../../server/controlplane/operations'
import { connectionCaller } from '../../shared/testing/connectionCaller'
import { chatCtx, claims } from '../../server/controlplane/__tests__/controlPlaneFixtures'
import { runReach } from '../../server/controlplane/knowledgeReach'
import { reachNow } from '../../knowledge/standing'
import { placeStanding } from '../../knowledge/placeStanding'

beforeEach(() => {
  channel.isOnline.mockReset().mockReturnValue(true)
  channel.request.mockReset().mockResolvedValue({ ok: true, text: 'nothing found' })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})


type Quilled = ProofWorld & { quill: { id: string }; hiddenId: string }
const agentId = (w: ProofWorld) => (w as Quilled).quill.id

/** Every read of the agent an org admin can make on hq's screens. */
const READS: Entry[] = [
  { name: 'getAgentDetail', call: (u, w) => getAgentDetail({ id: agentId(w) }, as(u)) },
  { name: 'getAgentChatStats', call: (u, w) => getAgentChatStats({ agentId: agentId(w) }, as(u)) },
  { name: 'getAgentPromptPreview task', call: (u, w) => getAgentPromptPreview({ agentId: agentId(w), mode: 'task' }, as(u)) },
  { name: 'getAgents', call: u => getAgents(undefined as never, as(u)) },
  { name: 'getAgentUsage', call: (u, w) => getAgentUsage({ agentId: agentId(w) }, as(u)) },
  { name: 'getAgentAssignments', call: (u, w) => getAgentAssignments({ agentId: agentId(w) }, as(u)) },
  { name: 'getOrgAgents', call: u => getOrgAgents({ filter: 'all' }, as(u)) },
  { name: 'getAgentProfile', call: (u, w) => getAgentProfile({ agentId: agentId(w) }, as(u)) },
  { name: 'getAgentPlace', call: (u, w) => getAgentPlace({ agentId: agentId(w) }, as(u)) },
  { name: 'getMemory', call: u => getMemory(undefined as never, as(u)) },
  { name: 'getMemoryChoices', call: u => getMemoryChoices(undefined as never, as(u)) },
  { name: 'getMyRuns', call: u => getMyRuns(undefined as never, as(u)) },
  { name: 'getRunsPage', call: u => getRunsPage(undefined, as(u)) },
  { name: 'getRunHistory', call: u => getRunHistory(undefined, as(u)) },
  { name: 'getConversationInbox', call: u => getConversationInbox(undefined, as(u)) },
]

/** Every agent tool that reads, from the person's own chat with the agent and from their own connection. */
const TOOL_CALLS: Array<[string, (w: Quilled) => Record<string, unknown>]> = [
  ['list_projects', () => ({})], ['list_active_runs', () => ({})], ['list_agents', () => ({})], ['list_teams', () => ({})],
  ['list_products', () => ({})], ['fetch_my_queued_tasks', w => ({ agentId: w.quill.id })],
  ['list_tasks', w => ({ projectId: w.hiddenId })], ['list_boards', w => ({ projectId: w.hiddenId })],
  ['list_milestones', w => ({ projectId: w.hiddenId })], ['get_task_details', () => ({ taskId: 'ZQHD-1' })],
  ['recall', () => ({ query: SENTINEL })],
]
const TOOLS: Entry[] = TOOL_CALLS.flatMap(([tool, args]) => [
  { name: `${tool} (own chat)`, call: (u: { id: string }, w: ProofWorld) => callOperation(tool, chatCtx(u.id, 'MEMBER', { agentId: agentId(w) }), args(w as Quilled)) },
  { name: `${tool} (own connection)`, call: (u: { id: string }, w: ProofWorld) => callOperation(tool, connectionCaller({ userId: u.id, role: 'ADMIN' }), args(w as Quilled)) },
])

/** What Quill does in the hidden project for the auditor: a task and its run, a memory, a conversation. */
async function quillWorks(w: Quilled, projectId: string) {
  const typeId = await taskTypeOf(projectId)
  const task = await createTestTask({ data: { title: `${SENTINEL} quill task`, description: `${SENTINEL} findings`, projectId, number: 9, typeId, onBehalfOfUserId: w.people.auditor.id, assignedAgentId: w.quill.id, runState: 'RUN_ACTIVE', lastWorkedAt: new Date() } })
  await prisma.agentSession.create({ data: { userId: w.people.auditor.id, agentId: w.quill.id, sessionType: 'task', taskId: task.id, title: `${SENTINEL} quill run`, status: 'ACTIVE', primaryOwnerType: 'project', primaryOwnerId: projectId, totalInputTokens: 500, totalOutputTokens: 500 } })
  await prisma.memoryItem.create({ data: { scopeKey: `person:${w.people.auditor.id}/agent:${w.quill.id}/place:project:${projectId}`, userId: w.people.auditor.id, agentId: w.quill.id, placeType: 'project', placeId: projectId, key: 'zq', title: `${SENTINEL} memory`, body: `${SENTINEL} remembered`, kind: 'FACT', writtenByAgentId: w.quill.id, savedInPlaceType: 'project', savedInPlaceId: projectId } })
  await prisma.memoryItem.create({ data: { scopeKey: `person:${w.people.auditor.id}/agent:${w.quill.id}/place:*`, userId: w.people.auditor.id, agentId: w.quill.id, key: 'zq-any', title: `${SENTINEL} memory anywhere`, body: `${SENTINEL} remembered`, kind: 'FACT', writtenByAgentId: w.quill.id, savedInPlaceType: 'project', savedInPlaceId: projectId } })
  await prisma.conversation.create({ data: { home: 'PROJECT', projectId, openedById: w.people.auditor.id, agentId: w.quill.id, title: `${SENTINEL} quill conversation`, members: { create: { personId: w.people.auditor.id, role: 'ADMIN', addedById: w.people.auditor.id } } } })
}

describe('an org admin who assigned an agent reads none of the project\'s work through it (S9b, adr-0062) @SC-2300', () => {
  it('Robin assigns Quill to the hidden project; no read of Quill and no tool answers Robin anything of its work there', async () => {
    const base = await proofWorld()
    const quill = await createAgent({ name: 'Quill', handle: 'quill' })
    const w: Quilled = { ...base, quill, hiddenId: '' }
    for (const id of [w.people.robin.id, w.people.auditor.id]) {
      await prisma.agentSession.upsert({ where: { id: 's1' }, update: {}, create: { id: 's1', userId: id, agentId: quill.id, sessionType: 'chat' } })
    }
    const hidden = await addHiddenProject(w)
    w.hiddenId = hidden.id
    await expect(addAgentToProject({ projectId: hidden.id, agentId: quill.id }, as(w.people.robin))).resolves.toMatchObject({ projectId: hidden.id, agentId: quill.id })

    const entries = [...READS, ...TOOLS]
    const asking = { 'org admin': w.people.robin, 'its member': w.people.auditor }
    const before = await answersOf(entries, asking, w)
    channel.request.mockClear()
    await quillWorks(w, hidden.id)
    const after = await answersOf(entries, asking, w)

    expect(differing(before, after)['org admin']).toEqual([])
    for (const answer of Object.values(after['org admin']!)) expect(answer).not.toContain(SENTINEL)
    for (const answer of Object.values(after['org admin']!)) expect(answer).not.toContain(hidden.id)
    const robinsAsks = channel.request.mock.calls.filter(c => JSON.stringify(c).includes(w.people.robin.id))
    expect(JSON.stringify(robinsAsks)).not.toContain(hidden.id)
    expect(differing(before, after)['its member']!.length).toBeGreaterThan(0)

    // Knowledge: even a run of Quill's in the project, were one to act for Robin, reaches none of its pages.
    const inHidden = (userId: string) => runReach(claims({ userId, agentId: quill.id, projectId: hidden.id, runner: { kind: 'project', projectId: hidden.id } }), userId, 'run-1')
    const placesNow = async (userId: string) => (await reachNow({ standing: placeStanding } as never, await inHidden(userId))).places
    expect(await placesNow(w.people.robin.id)).toEqual([])
    expect((await placesNow(w.people.auditor.id)).map(p => p.owner.ownerId)).toEqual([hidden.id])
  })
})
