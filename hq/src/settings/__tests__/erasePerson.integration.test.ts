/**
 * Erase (adr-0100), against the real test DB, with the site's runtime store
 * replaced by its shared fake: only after Remove, confirmed by their name;
 * deletes the person's own data, found by what they own; keeps every
 * project's tasks, comments and task runs, which then name them "Former
 * member". A project task's session filed under an admin for
 * bookkeeping survives that admin's erase, on hq and on the site.
 */
import { afterEach, describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createUser, createUserWithRole, createSession, createProject, createAgent, createTestTask, ensureExecutionSite, createConversation } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { computersPass, type SiteAsk } from '../../computers/turns'
import { RESTORE_NOTIFICATION_TYPES } from '../../sites/restoreReconcile'
import { questionsOnReopen } from '../../questions/unseen'
import { erasePerson, getErasedProjectCount } from '../erasePerson'
import { WAITING_FOR_PERSON_REASON } from '../../agents/taskExecutionReasons'
import * as runner from '../../test/fakes/TaskRunner'
import * as siteStore from '../../test/fakes/siteRuntimeStore'
import { personById } from '../../server/identity/people'
import { FORMER_MEMBER } from '../../server/identity/personSummary'

const ctx = (userId: string) => ({ user: { id: userId } }) as any

let taskNumber = 0
const taskFor = (projectId: string, onBehalfOfUserId: string, data: Record<string, unknown> = {}) =>
  createTestTask({ data: { title: 'A task', projectId, number: ++taskNumber, onBehalfOfUserId, ...data } as any })

/** A person who has left, with a login named after their handle. */
async function leftPerson(handle = `dana${++taskNumber}`, role: 'ADMIN' | 'MEMBER' = 'MEMBER') {
  const user = await createUserWithRole(role, { deactivatedAt: new Date(), displayName: 'Dana Reyes' })
  await prisma.auth.create({ data: { userId: user.id, identities: { create: { providerName: 'username', providerUserId: handle } } } })
  return { user, handle }
}

describe('erasePerson — when it may run @SC-609 @SC-2277', () => {
  it('refuses someone who has not left, a wrong name, and a non-admin', async () => {
    const admin = await createUserWithRole('ADMIN')
    const here = await createUserWithRole('MEMBER', { displayName: 'Here' })
    const { user: left } = await leftPerson()
    await expect(erasePerson({ userId: here.id, confirm: 'Here' }, ctx(admin.id))).rejects.toMatchObject({ statusCode: 400 })
    await expect(erasePerson({ userId: left.id, confirm: 'Somebody' }, ctx(admin.id))).rejects.toMatchObject({ statusCode: 400 })
    await expect(erasePerson({ userId: left.id, confirm: 'Dana Reyes' }, ctx(here.id))).rejects.toMatchObject({ statusCode: 403 })
    expect((await prisma.user.findUniqueOrThrow({ where: { id: left.id } })).erasedAt).toBeNull()
  })

  it('takes the handle, with or without its @, as confirmation', async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user, handle } = await leftPerson()
    await expect(erasePerson({ userId: user.id, confirm: `@${handle}` }, ctx(admin.id))).resolves.toEqual({ ok: true, stays: [] })
  })
})

describe('erasePerson — what goes @SC-609', () => {
  it('their conversations, own project, memory, connections, workflows, logins, name, picture and sign-in', async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    await prisma.user.update({ where: { id: user.id }, data: { avatarUrl: '/people/x/images/a.png' } })
    const chat = await createSession({ userId: user.id })
    const personal = await createProject({ personalOwnerId: user.id })
    await taskFor(personal.id, user.id)
    const agent = await createAgent()
    const item = { title: 'Tea', body: 'Likes tea more than coffee.', kind: 'RULE' as const }
    await prisma.memoryItem.create({ data: { ...item, scopeKey: `person:${user.id}/agent:${agent.id}/place:*`, key: 'tea', userId: user.id, agentId: agent.id } })
    await prisma.memoryItem.create({ data: { ...item, scopeKey: `person:${user.id}/agent:${agent.id}/place:user:${user.id}`, key: 'tea', userId: user.id, agentId: agent.id, placeType: 'user', placeId: user.id } })
    await prisma.personConnection.create({
      data: { userId: user.id, name: 'Laptop', tokenHash: 'e'.repeat(64), tokenPrefix: 'pc_', expiresAt: new Date(Date.now() + 60_000) },
    })
    await prisma.aiProvider.create({ data: { name: 'Your Claude subscription', vendor: 'anthropic', credentialKind: 'subscription', ownerUserId: user.id, secret: 'x' } })
    for (const place of [{ placeType: 'user' as const, placeId: user.id }, { placeType: 'project' as const, placeId: personal.id }]) {
      await prisma.workflow.create({ data: { ...place, name: 'deploy', enabled: true } })
    }

    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(row).toMatchObject({ displayName: null, avatarUrl: null })
    expect(row.erasedAt).not.toBeNull()
    expect(await prisma.agentSession.findUnique({ where: { id: chat.id } })).toBeNull()
    expect(await prisma.project.findUnique({ where: { id: personal.id } })).toBeNull()
    // Their own space goes after the projects in it (spaces spec S5).
    expect(personal.spaceId).toBeTruthy()
    expect(await prisma.space.count({ where: { personOwnerId: user.id } })).toBe(0)
    expect(await prisma.memoryItem.count({ where: { OR: [{ userId: user.id }, { placeId: user.id }] } })).toBe(0)
    expect(await prisma.personConnection.count({ where: { userId: user.id } })).toBe(0)
    expect(await prisma.aiProvider.count({ where: { ownerUserId: user.id } })).toBe(0)
    expect(await prisma.workflow.count({ where: { placeId: { in: [user.id, personal.id] } } })).toBe(0)
    expect(await prisma.auth.count({ where: { userId: user.id } })).toBe(0)
    expect(await prisma.userSettings.count({ where: { userId: user.id } })).toBe(0)
    expect(await personById(user.id)).toMatchObject({ name: FORMER_MEMBER, handle: null, state: 'erased' })
  })

  it('the questions they were asked and what they wrote for agents; one they asked someone else stays and names no one', async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    const project = await createProject()
    const ask = (forUserId: string, askedByUserId: string) => prisma.question.create({
      data: { projectId: project.id, forUserId, askedByUserId, connectionId: 'c1', viaConnection: 'Dana’s laptop', title: 'Which plan?', why: 'It waits.' },
    })
    const [forThem, byThem] = [await ask(user.id, admin.id), await ask(admin.id, user.id)]
    const event = await prisma.projectEvent.create({ data: { projectId: project.id, kind: 'DECISION', title: 'Macs first', userId: user.id, viaConnection: 'Dana’s laptop', decidedById: user.id, decidedVia: 'Dana’s laptop' } })
    await prisma.userSettings.update({ where: { userId: user.id }, data: { aroundWhen: '9 to 5', howToWork: 'Briefly' } })
    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))
    expect(await prisma.question.findUnique({ where: { id: forThem.id } })).toBeNull()
    expect(await prisma.projectEvent.findUniqueOrThrow({ where: { id: event.id } })).toMatchObject({ title: 'Macs first', viaConnection: 'A removed connection', decidedVia: 'A removed connection' })
    const kept = await prisma.question.findUniqueOrThrow({ where: { id: byThem.id } })
    expect(kept).toMatchObject({ askedByUserId: null, connectionId: null, title: 'Which plan?' })
    expect(kept.viaConnection).not.toContain('Dana')
    expect(await prisma.userSettings.findUnique({ where: { userId: user.id } })).toBeNull()
  })

  it('what their connections were called, in every history that named one', async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    const project = await createProject()
    const named = { userId: user.id, viaConnection: 'Dana’s laptop' }
    const task = await taskFor(project.id, admin.id, { queuedByUserId: user.id, queuedViaConnection: 'Dana’s laptop' })
    const another = await prisma.taskActivity.create({ data: { taskId: task.id, kind: 'EDITED', userId: admin.id, viaConnection: 'Codex' } })
    await prisma.taskActivity.create({ data: { taskId: task.id, kind: 'EDITED', ...named } })
    await prisma.taskActivity.create({ data: { taskId: task.id, kind: 'ASSIGNED', userId: admin.id, detail: { fromAgentId: null, toAgentId: null, fromUserId: user.id, fromVia: 'Dana’s laptop', toUserId: admin.id, toVia: 'Codex' } } })
    await prisma.taskActivity.create({ data: { taskId: task.id, kind: 'ASSIGNED', userId: admin.id, detail: { fromAgentId: null, toAgentId: null, toUserId: user.id, toVia: 'Dana’s laptop' } } })
    await prisma.taskComment.create({ data: { taskId: task.id, authorType: 'USER', content: 'Done.', ...named } })
    await prisma.placeArtefact.create({ data: { id: 'art_1', projectId: project.id, title: 'Plan', kind: 'PAGE', entry: 'index.html', contentId: 'c', files: [], writtenById: user.id, viaConnection: 'Dana’s laptop', publishedAt: new Date() } })
    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))
    const kept = JSON.stringify([
      await prisma.task.findMany(), await prisma.taskActivity.findMany(), await prisma.taskComment.findMany(), await prisma.placeArtefact.findMany(),
    ])
    expect(kept).not.toContain('Dana’s laptop')
    expect(kept.split('A removed connection')).toHaveLength(7)
    expect((await prisma.taskActivity.findUniqueOrThrow({ where: { id: another.id } })).viaConnection).toBe('Codex')
    expect(await prisma.taskActivity.count({ where: { detail: { path: ['toVia'], equals: 'Codex' } } })).toBe(1)
  })

  it("blanks them as the actor of someone else's notification, which keeps its words and names no one", async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    const words = { type: 'conversation_agent_request', title: 'Add Kernel to Storefront?', body: 'Someone in a conversation asked for Kernel to work in Storefront.' }
    const theirs = await prisma.notification.create({ data: { userId: admin.id, ...words, actorId: user.id } })
    const another = await prisma.notification.create({ data: { userId: admin.id, ...words, actorId: admin.id } })

    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))

    expect(await prisma.notification.findUniqueOrThrow({ where: { id: theirs.id } })).toMatchObject({ ...words, actorId: null })
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: another.id } })).actorId).toBe(admin.id)
    expect(await prisma.notification.count({ where: { actorId: user.id } })).toBe(0)
  })
})

describe('erasePerson — every personal project they made @SC-1063', () => {
  it('deletes their space and every other personal project with its tasks, memory and files, and counts the others for the dialog', async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    const space = await createProject({ personalOwnerId: user.id, personalSpace: true, executionSiteId: null })
    const first = await createProject({ personalOwnerId: user.id })
    const second = await createProject({ personalOwnerId: user.id })
    const shared = await createProject()
    await taskFor(first.id, user.id)
    const agent = await createAgent()
    await prisma.memoryItem.create({
      data: { title: 'Tea', body: 'Likes tea.', kind: 'FACT', scopeKey: `person:${user.id}/agent:${agent.id}/place:project:${first.id}`, key: 'tea', userId: user.id, agentId: agent.id, placeType: 'project', placeId: first.id },
    })

    expect(await getErasedProjectCount({ userId: user.id }, ctx(admin.id))).toEqual({ count: 2 })
    await expect(getErasedProjectCount({ userId: user.id }, ctx(user.id))).rejects.toMatchObject({ statusCode: 403 })

    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))

    expect(await prisma.project.count({ where: { id: { in: [space.id, first.id, second.id] } } })).toBe(0)
    expect(await prisma.project.findUnique({ where: { id: shared.id } })).not.toBeNull()
    expect(await prisma.task.count({ where: { projectId: first.id } })).toBe(0)
    expect(await prisma.memoryItem.count({ where: { placeId: first.id } })).toBe(0)
  })
})

describe('erasePerson — their conversations in hq', () => {
  it('deletes the ones they opened in their own space and in projects, with what was said, and no one else\'s', async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    const project = await createProject()
    const own = await createConversation({ openedById: user.id })
    const inProject = await createConversation({ openedById: user.id, home: 'PROJECT', projectId: project.id })
    await prisma.conversationMessage.create({ data: { conversationId: own.id, seq: 1, role: 'PERSON', kind: 'TEXT', body: 'sealed' } })
    const someoneElses = await createConversation({ openedById: admin.id })

    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))

    expect(await prisma.conversation.count({ where: { id: { in: [own.id, inProject.id] } } })).toBe(0)
    expect(await prisma.conversationMessage.count({ where: { conversationId: own.id } })).toBe(0)
    expect(await prisma.conversation.findUnique({ where: { id: someoneElses.id } })).not.toBeNull()
  })
})

describe('erasePerson — their teams @SC-609', () => {
  it("closes the thread of each task of their own projects that goes", async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    const personal = await createProject({ personalOwnerId: user.id })
    const task = await taskFor(personal.id, user.id)
    const thread = await createConversation({ home: 'TASK', taskId: task.id, projectId: personal.id, openedById: user.id })

    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))

    expect(await prisma.task.count({ where: { id: task.id } })).toBe(0)
    expect(await prisma.conversation.findUniqueOrThrow({ where: { id: thread.id } })).toMatchObject({ status: 'CLOSED', closedReason: 'PROJECT_DELETED' })
  })

  it('takes them out of every team', async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    await prisma.team.create({ data: { name: 'Support', people: { create: [{ userId: user.id }] } } })

    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))

    expect(await prisma.teamPerson.count({ where: { userId: user.id } })).toBe(0)
  })
})

describe('erasePerson — what stays @SC-609', () => {
  it("keeps a project's tasks, comments and task runs, naming them a former member", async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    const project = await createProject()
    const task = await taskFor(project.id, user.id)
    const comment = await prisma.taskComment.create({ data: { taskId: task.id, authorType: 'USER', userId: user.id, content: 'Done.' } })

    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))

    expect(await prisma.task.findUnique({ where: { id: task.id } })).not.toBeNull()
    expect(await prisma.taskComment.findUnique({ where: { id: comment.id } })).not.toBeNull()
  })

  it("erasing an admin who is not a project's last leaves the project's task runs, filed under them, on hq and the site", async () => {
    const site = await ensureExecutionSite()
    const other = await createUserWithRole('ADMIN')
    const { user: bookkeeper } = await leftPerson(undefined, 'ADMIN')
    const project = await createProject({ executionSiteId: site.id })
    await prisma.projectMember.create({ data: { projectId: project.id, userId: other.id, role: 'ADMIN' } })
    const task = await taskFor(project.id, other.id)
    // dispatchService files a project task's session under an admin: bookkeeping, not ownership.
    const taskSession = await createSession({
      userId: bookkeeper.id, sessionType: 'task', taskId: task.id, primaryOwnerType: 'project', primaryOwnerId: project.id,
    })
    const ownChat = await createSession({ userId: bookkeeper.id, primaryOwnerType: 'project', primaryOwnerId: project.id })
    siteStore.addSession(site.siteId, { id: taskSession.id, userId: bookkeeper.id, sessionType: 'task', taskId: task.id })
    siteStore.addSession(site.siteId, { id: ownChat.id, userId: bookkeeper.id, sessionType: 'chat' })

    await erasePerson({ userId: bookkeeper.id, confirm: 'Dana Reyes' }, ctx(other.id))

    expect(await prisma.agentSession.findUnique({ where: { id: taskSession.id } })).not.toBeNull()
    expect(await siteStore.getSession(site.siteId, taskSession.id)).not.toBeNull()
    expect(await prisma.agentSession.findUnique({ where: { id: ownChat.id } })).toBeNull()
    expect(await siteStore.getSession(site.siteId, ownChat.id)).toBeNull()
    for (const call of siteStore.deleteSessionsBy.mock.calls) expect(call[1]).toEqual({ ids: [ownChat.id] })
  })

  it('never makes an erased person a new personal project', async () => {
    const { ensurePersonalProjectsForEveryone } = await import('../../projects/personalProject')
    const erased = await createUser({ deactivatedAt: new Date(), erasedAt: new Date() })
    await ensurePersonalProjectsForEveryone()
    expect(await prisma.project.count({ where: { personalOwnerId: erased.id } })).toBe(0)
  })
})

describe('erasePerson — a question an agent asked them in a run', () => {
  it('goes back to the task, whose agent carries on without the answer; one a connection asked them goes', async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    const project = await createProject({ accessLevel: 'PRIVATE' })
    const agent = await createAgent({ name: 'Writer' })
    const task = await taskFor(project.id, admin.id, {
      assignedAgentId: agent.id, runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_PERSON_REASON, runStartedBy: 'person', runOnBehalfOfUserId: admin.id,
    })
    const about = { projectId: project.id, taskId: task.id, forUserId: user.id, why: 'It waits.', options: [], holdsUpWork: true }
    const asked = await prisma.question.create({ data: { ...about, title: 'Which plan?', askedByAgentId: agent.id, viaConnection: 'Writer' } })
    await prisma.question.create({ data: { ...about, title: 'Which name?', askedByUserId: admin.id, viaConnection: 'Codex' } })
    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))
    expect(await prisma.question.findMany({ where: { taskId: task.id }, select: { id: true, state: true } })).toEqual([{ id: asked.id, state: 'NOT_THEIRS' }])
    expect(runner.startedTasks).toHaveLength(1)
    expect(await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ runState: 'RUN_QUEUED', queuedByUserId: admin.id })
  })

  it('in a closed project the task goes on waiting, and carries on once it is reopened', async () => {
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    const project = await createProject({ accessLevel: 'PRIVATE', closedAt: new Date() })
    const agent = await createAgent({ name: 'Writer' })
    const task = await taskFor(project.id, admin.id, {
      assignedAgentId: agent.id, runState: 'RUN_BLOCKED', runStateReason: WAITING_FOR_PERSON_REASON, runStartedBy: 'person', runOnBehalfOfUserId: admin.id,
    })
    await prisma.question.create({ data: { projectId: project.id, taskId: task.id, forUserId: user.id, why: 'It waits.', options: [], holdsUpWork: true, title: 'Which plan?', askedByAgentId: agent.id, viaConnection: 'Writer' } })
    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))
    expect(runner.startedTasks).toHaveLength(0)
    expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).runState).toBe('RUN_BLOCKED')
    await prisma.project.update({ where: { id: project.id }, data: { closedAt: null } })
    await questionsOnReopen(project.id)
    expect(runner.startedTasks).toHaveLength(1)
  })
})

describe('erasePerson — the Computers of their own projects @SC-609', () => {
  afterEach(() => { vi.unstubAllEnvs() })

  it('end on their site, on an hq restored from a backup too, which does not take them for ones it never knew', async () => {
    vi.stubEnv('HQ_RESTORED_FROM', '2026-12-20T02:00:00.000Z')
    const admin = await createUserWithRole('ADMIN')
    const { user } = await leftPerson()
    const site = await ensureExecutionSite()
    const project = await createProject({ personalOwnerId: user.id, executionSiteId: site.id } as any)
    const { id } = await prisma.computer.create({ data: { projectId: project.id, executionSiteId: site.id, askedForUserId: user.id, state: 'RUNNING', startedAt: new Date(), lastUsedAt: new Date() } })
    const there = new Set([id])
    const ask: SiteAsk = {
      online: () => true, start: async () => ({ started: false, why: 'full' }), save: async () => ({ saved: true, branches: [] }),
      list: async () => [...there].map(computerId => ({ computerId, state: 'running', machine: 'agenthix-1' })),
      end: async (_, gone) => { there.delete(gone) },
    }
    await erasePerson({ userId: user.id, confirm: 'Dana Reyes' }, ctx(admin.id))
    // A pass under way with the real site, which is away, is joined rather than begun again.
    await vi.waitFor(async () => { await computersPass(ask); expect(there.size).toBe(0) })
    expect(await prisma.notification.count({ where: { type: RESTORE_NOTIFICATION_TYPES.unrecognised } })).toBe(0)
  })
})
