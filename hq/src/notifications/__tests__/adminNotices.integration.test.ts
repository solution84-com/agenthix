/**
 * The admin notices follow their facts, each at the change itself, against the real test database: an agent made,
 * changed, renamed or deleted; an invitation revoked or accepted; who the admins are; a team proposal arriving in or
 * leaving review. Nothing here reads the list or runs the sweep, except the test of the sweep.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createTestTask, createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { createAgent, deleteAgent, updateAgent } from '../../agents/agentService'
import { updateAgentSettings } from '../../agents/definitionActions'
import { revokeInvite } from '../../auth/actions'
import { acceptInviteToken } from '../../auth/inviteAccept'
import { hashInviteToken } from '../../auth/inviteToken'
import { updateUserRole } from '../../settings/actions'
import { reactivatePerson, removePerson } from '../../settings/leaving'
import { deleteTask } from '../../projects/taskService'
import { notifyBoardsOfTasks } from '../../projects/boardNotify'
import { seedWorkforceAssembly } from '../../assets/templates/__tests__/templateFixtures'
import { ORG_NOTIFICATION_TYPES as T } from '../notificationKinds'
import { sweepNotices } from '../noticeSweep'

const DAY = 24 * 60 * 60 * 1000
let admin: { id: string }
beforeEach(async () => {
  await prisma.org.create({ data: { name: 'Acme' } })
  admin = await createUserWithRole('ADMIN')
})

const ctx = () => ({ user: admin, entities: { UserSettings: prisma.userSettings, Invite: prisma.invite, Agent: prisma.agent } }) as any
/** Who holds an open notice of the kind, and what each says. */
const open = async (type: string) =>
  (await prisma.notification.findMany({ where: { type, status: { in: ['unread', 'read'] } }, orderBy: { createdAt: 'asc' } })).map(n => ({ userId: n.userId, title: n.title, body: n.body }))

describe('the agents with approval Bypassed @SC-667', () => {
  const agent = (approval: 'bypassed' | 'deferred') => createAgent({
    name: 'Release bot', role: 'Releases', settings: { approval, permissions: { tools: null, bashPatterns: null } },
  } as any)

  it('are told as one is made, renamed, changed and deleted', async () => {
    const bot = await agent('bypassed')
    expect(await open(T.bypassed)).toEqual([expect.objectContaining({ userId: admin.id, title: '1 agent runs with approval Bypassed' })])

    await updateAgent({ id: bot.id, name: 'Ship bot' })
    expect((await open(T.bypassed))[0].body).toContain('Ship bot')

    await updateAgentSettings({ agentId: bot.id, approval: 'deferred' }, ctx())
    expect(await open(T.bypassed)).toEqual([])

    await updateAgentSettings({ agentId: bot.id, approval: 'bypassed' }, ctx())
    expect(await open(T.bypassed)).toHaveLength(1)

    await deleteAgent(bot.id)
    expect(await open(T.bypassed)).toEqual([])
  })

  it('are told to whoever is an admin now: a role given or taken, a person removed or back', async () => {
    await agent('bypassed')
    const other = await createUserWithRole('MEMBER')
    const told = async () => (await open(T.bypassed)).map(n => n.userId).sort()

    await updateUserRole({ userId: other.id, role: 'ADMIN' }, ctx())
    expect(await told()).toEqual([admin.id, other.id].sort())
    await updateUserRole({ userId: other.id, role: 'MEMBER' }, ctx())
    expect(await told()).toEqual([admin.id])

    await updateUserRole({ userId: other.id, role: 'ADMIN' }, ctx())
    await removePerson({ userId: other.id }, ctx())
    expect(await told()).toEqual([admin.id])
    await reactivatePerson({ userId: other.id }, ctx())
    expect(await told()).toEqual([admin.id, other.id].sort())
  })
})

describe('invitations unanswered for a week @SC-666', () => {
  const invite = (token: string, note: string) => prisma.invite.create({ data: {
    tokenHash: hashInviteToken(token), role: 'ADMIN', note, createdBy: admin.id, createdAt: new Date(Date.now() - 8 * DAY), expiresAt: new Date(Date.now() + DAY),
  } })

  it('are told by the sweep as they turn a week old, and clear as each is revoked or accepted', async () => {
    const ana = await invite('token-ana', 'Ana')
    await invite('token-lee', 'Lee')
    await sweepNotices()
    expect((await open(T.invitations)).map(n => n.title)).toEqual(['2 invitations unanswered'])

    await revokeInvite({ inviteId: ana.id }, ctx())
    expect((await open(T.invitations)).map(n => n.title)).toEqual(['1 invitation unanswered'])

    expect(await acceptInviteToken({ token: 'token-lee', name: 'Lee', username: 'lee', password: 'a-long-password-1' })).toMatchObject({ success: true })
    expect(await open(T.invitations)).toEqual([])
  })
})

describe('a team the built-in agent proposed @SC-666', () => {
  it('is told as it arrives in review, clears as it leaves, and clears as it is deleted', async () => {
    const project = await createProject()
    const { typeId, inReviewColumnId } = await seedWorkforceAssembly(prisma, project.id)
    const done = await prisma.typeColumn.findFirstOrThrow({ where: { typeId, name: 'Done' } })
    const task = await createTestTask({ data: {
      title: 'Proposed: Solo Developer', projectId: project.id, typeId, columnId: inReviewColumnId, state: 'IN_PROGRESS', number: 1,
      onBehalfOfUserId: admin.id, applicationData: { templateId: 'wft-solo-dev' },
    } })
    const move = async (columnId: string, state: string) => {
      await prisma.task.update({ where: { id: task.id }, data: { columnId, state: state as never } })
      await notifyBoardsOfTasks([task.id])
    }

    await notifyBoardsOfTasks([task.id])
    expect((await open(T.teamProposed)).map(n => n.title)).toEqual(['The built-in agent proposed a team: Solo Developer'])
    await move(done.id, 'DONE')
    expect(await open(T.teamProposed)).toEqual([])
    await move(inReviewColumnId, 'IN_PROGRESS')
    expect(await open(T.teamProposed)).toHaveLength(1)
    await deleteTask(task.id)
    expect(await open(T.teamProposed)).toEqual([])
  })
})
