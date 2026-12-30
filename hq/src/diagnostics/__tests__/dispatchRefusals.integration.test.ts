/**
 * Runs HQ refuses or fails before anything reaches a site are recent errors (logs and diagnostics spec), against the
 * real database; only the site is a fake. What each record keeps, who sees it, and what is not a failure.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createProject, createSession, createTestTask, createUserWithRole } from '../../test/factories'
import { agentWithContent, readyToDispatch } from '../../agents/__tests__/dispatchFixtures'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../storage/workspaceStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../storage/workspaceStore')>()
  return { ...actual, listWorkspacesByOwner: vi.fn().mockResolvedValue([]) }
})

import { dispatchChatRun, dispatchTaskRun } from '../../agents/dispatchService'
import { SiteUnreachableError } from '../../sites/siteUnreachable'
import { recordRefusedRun } from '../dispatchRefusals'
import { readRecentErrors } from '../recentErrors'
import * as siteStore from '../../test/fakes/siteRuntimeStore'

let ready: Awaited<ReturnType<typeof readyToDispatch>>
beforeEach(async () => {
  ready = await readyToDispatch()
})

let seq = 0
async function taskIn(projectData: Record<string, unknown> = {}, taskData: Record<string, unknown> = {}) {
  const project = await createProject({ name: 'Web', key: `RF${++seq}`, slug: `refused-${seq}`, accessLevel: 'PRIVATE', ...projectData })
  const owner = await createUserWithRole('MEMBER')
  const starter = await createUserWithRole('MEMBER')
  for (const userId of [owner.id, starter.id]) await prisma.projectMember.create({ data: { projectId: project.id, userId } })
  const agent = await agentWithContent()
  const task = await createTestTask({
    data: { title: 'Pay Avery Chen', projectId: project.id, number: 1, onBehalfOfUserId: owner.id, assignedAgentId: agent.id, ...taskData },
  })
  return { project, owner, starter, agent, task }
}

const rows = () => prisma.recordedError.findMany()

describe('a run HQ refuses before a site is reached @SC-726 @SC-727', () => {
  it("is one recent error with the agent and the task's project, its person and words kept out", async () => {
    const { project, starter, agent, task } = await taskIn()
    await prisma.task.update({ where: { id: task.id }, data: { runOnBehalfOfUserId: starter.id } })
    await prisma.projectMember.delete({ where: { projectId_userId: { projectId: project.id, userId: starter.id } } })

    await expect(dispatchTaskRun(task.id, agent, 'person')).rejects.toThrow()

    expect(siteStore.dispatchedRuns).toHaveLength(0)
    const stored = await rows()
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({ origin: 'run', agentId: agent.id, projectId: project.id, runId: null, sessionId: null, siteId: null })
    expect(JSON.stringify(stored)).not.toMatch(/Avery|Pay |Web/)
    const admin = await createUserWithRole('ADMIN')
    const { groups } = await readRecentErrors(admin.id, '24h')
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({
      title: 'A run was refused: the person who started it has lost access to the project',
      advice: expect.stringContaining('run the task again'),
      count: 1, chatRun: false, runLink: null,
    })
  })

  it('names a task refused for a closed project, and a chat refused for a sender who is not on it, the chat with nothing but its agent', async () => {
    const closed = await taskIn({ closedAt: new Date('2026-12-01T10:00:00Z') })
    await expect(dispatchTaskRun(closed.task.id, closed.agent, 'pulse')).rejects.toMatchObject({ statusCode: 409 })

    const open = await taskIn()
    const session = await createSession({
      userId: ready.admin.id, agentId: open.agent.id, sessionType: 'task', taskId: open.task.id,
      primaryOwnerType: 'project', primaryOwnerId: open.project.id,
    })
    const outsider = await createUserWithRole('MEMBER')
    await expect(dispatchChatRun(session.id, 'My password is hunter2', open.agent, null, { senderId: outsider.id })).rejects.toMatchObject({ statusCode: 403 })

    const stored = await rows()
    expect(stored.map(r => r.title).sort()).toEqual([
      'A run was refused: its project is closed',
      'A run was refused: the person it was for may not work there',
    ])
    const chat = stored.find(r => r.title.includes('may not work there'))!
    expect(chat).toMatchObject({ agentId: open.agent.id, projectId: null, runId: null, sessionId: null })
    expect(JSON.stringify(stored)).not.toMatch(new RegExp(`hunter2|${outsider.id}|${session.id}`))
  })

  it('keeps nothing of an error it cannot name but its class, and counts one thrown error once', async () => {
    const agent = await createAgent()
    const err = new Error('ghp_abcdefghijklmnopqrstuvwxyz0123456789 could not be read for Avery Chen')

    await recordRefusedRun(err, { agentId: agent.id })
    await recordRefusedRun(err, { agentId: agent.id })

    const stored = await rows()
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({ title: 'HQ could not start a run', detail: 'Error' })
    expect(JSON.stringify(stored)).not.toMatch(/ghp_|Avery/)
  })

  it('says what a missing model credential needs, from the error, without keeping its words', async () => {
    const agent = await createAgent()
    await recordRefusedRun(new Error('No credential for Avery Chen on this boundary'), { agentId: agent.id })

    const [row] = await rows()
    expect(row.title).toBe('A run had no model to use')
    expect(row.detail).toBeNull()
  })

  it('is not recorded for a run that waits: a reworded task held for a member, or a site that did not answer', async () => {
    const reworded = await taskIn({}, { rewordedAt: new Date() })
    await expect(dispatchTaskRun(reworded.task.id, reworded.agent, 'pulse')).rejects.toThrow()

    const plain = await taskIn()
    siteStore.makeSiteUnreachable(ready.site.siteId)
    await expect(dispatchTaskRun(plain.task.id, plain.agent, 'pulse')).rejects.toThrow()

    // Asked for the files of its workspace first, before the run is handed over.
    await recordRefusedRun(new SiteUnreachableError('Studio', ready.site.siteId), { agentId: plain.agent.id })
    expect(await rows()).toHaveLength(0)
    await recordRefusedRun(new SiteUnreachableError('Studio', ready.site.siteId, 'revoked'), { agentId: plain.agent.id })
    expect(await rows()).toHaveLength(1)
  })
})
