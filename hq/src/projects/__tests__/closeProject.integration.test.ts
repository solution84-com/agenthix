/**
 * Close and Reopen (spaces spec S18, S19; SR6), against the real test database with the shared fake site. A closed
 * project is read-only for everyone, its admins included: a task write, a run start, a member change and a rename
 * are refused. Close stops its running runs, takes its waiting tasks out of line and switches its routines off;
 * Reopen restores every standing and leaves the routines off. Each is recorded with who and when.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createProject, createSession, createTeamSpace, createUserWithRole, ensureExecutionSite } from '../../test/factories'
import { makeTask } from './projectsHarness'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn(), emitTasksToHq: vi.fn() }))

import { closeProject, reopenProject, getProjectClosing } from '../closeProject'
import { createTask, updateTask, runTask, updateProject } from '../actions'
import { addProjectMember, setProjectMemberRole, setProjectAccessLevel, joinProject } from '../memberActions'
import { projectStanding, requireMayWorkInProject } from '../membership'
import { taskStanding } from '../taskAccess'
import * as siteStore from '../../test/fakes/siteRuntimeStore'
import { taskRunner } from '../../test/fakes/TaskRunner'

let SITE: string
const as = (user: { id: string }) => ({ user }) as any
const ROUTINE = { cron: '0 9 * * *', timezone: 'UTC' }

beforeEach(async () => {
  SITE = (await ensureExecutionSite()).siteId
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

/** A project with an admin, a member and a viewer; a running task, a queued one, an open one; a routine. */
async function busyProject() {
  const [admin, member, viewer, outsider] = await Promise.all([
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
  ])
  const project = await createProject({ name: '2027 audit', accessLevel: 'OPEN' })
  await prisma.projectMember.createMany({ data: [
    { projectId: project.id, userId: admin.id, role: 'ADMIN' },
    { projectId: project.id, userId: member.id, role: 'MEMBER' },
    { projectId: project.id, userId: viewer.id, role: 'VIEWER' },
  ] })
  const agent = await createAgent()
  const running = await makeTask(project.id, { title: 'Reconcile the ledger', runState: 'RUN_ACTIVE', executionState: 'RUNNING', runId: 'r-task', assignedAgentId: agent.id })
  const queued = await makeTask(project.id, { runState: 'RUN_QUEUED', runStartedBy: 'person', executionState: 'WAITING', assignedAgentId: agent.id })
  const open = await makeTask(project.id, { state: 'TODO' })
  const taskSession = await createSession({ userId: admin.id, agentId: agent.id, sessionType: 'task', taskId: running.id })
  const theirChat = await createSession({ userId: member.id, agentId: agent.id, primaryOwnerType: 'project', primaryOwnerId: project.id })
  siteStore.addRun(SITE, { id: 'r-task', sessionId: taskSession.id, status: 'RUNNING' })
  siteStore.addRun(SITE, { id: 'r-chat', sessionId: theirChat.id, status: 'RUNNING' })
  const routine = await prisma.routine.create({ data: {
    projectId: project.id, title: 'Weekly summary', agentId: agent.id, onBehalfOfUserId: member.id, ...ROUTINE,
    enabled: true, nextDueAt: new Date(Date.now() + 3_600_000),
  } })
  return { admin, member, viewer, outsider, project, agent, running, queued, open, routine }
}

/** A task with a Run at… time still to come, set by the project's member. */
async function withStartTime(c: Awaited<ReturnType<typeof busyProject>>) {
  const at = new Date(Date.now() + 3_600_000)
  return makeTask(c.project.id, { scheduleAt: at, scheduleNextDueAt: at, scheduleSetByUserId: c.member.id })
}

/** What Close takes out of line, for every task of the project, to compare before and after. */
function linesOf(projectId: string) {
  return prisma.task.findMany({
    where: { projectId }, orderBy: { id: 'asc' },
    select: {
      id: true, runState: true, runStateReason: true, executionState: true, runId: true, runStartedBy: true,
      scheduleAt: true, scheduleNextDueAt: true, scheduleSetByUserId: true, scheduleSetByAgentId: true,
    },
  })
}

/** SR6's acts, from this person: each refused, nothing changed. */
async function everyWriteRefused(c: Awaited<ReturnType<typeof busyProject>>, userId: string) {
  const ctx = as({ id: userId })
  await expect(createTask({ projectId: c.project.id, title: 'One more' } as any, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(updateTask({ taskId: c.open.id, title: 'Renamed' }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(runTask({ taskId: c.open.id }, { ...ctx, entities: { Task: prisma.task } })).rejects.toMatchObject({ statusCode: 403 })
  await expect(addProjectMember({ projectId: c.project.id, userId: c.outsider.id, role: 'MEMBER' }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(setProjectMemberRole({ projectId: c.project.id, userId: c.viewer.id, role: 'MEMBER' }, ctx)).rejects.toMatchObject({ statusCode: 403 })
  await expect(updateProject({ projectId: c.project.id, name: 'Audit 2027' }, ctx)).rejects.toMatchObject({ statusCode: 403 })
}

describe('Close caps every standing at reading (S18) @SR6 @SC-2315', () => {
  it('refuses a task write, a run start, a member change and a rename, admins included, and says it is closed', async () => {
    const c = await busyProject()
    await closeProject({ projectId: c.project.id }, as(c.admin))

    for (const person of [c.admin, c.member]) await everyWriteRefused(c, person.id)
    await expect(requireMayWorkInProject(c.project.id, c.admin.id, 'Writing a task')).rejects.toThrow(/closed/)
    await expect(setProjectAccessLevel({ projectId: c.project.id, accessLevel: 'PRIVATE' }, as(c.admin))).rejects.toThrow(/closed/)
    // Nobody joins by themselves, closed or not.
    await expect(joinProject({ projectId: c.project.id }, as(c.outsider))).rejects.toMatchObject({ statusCode: 403 })

    // Who did its work still reads it; its Viewer still sees its tasks, and has none of the work.
    for (const person of [c.admin, c.member]) expect(await projectStanding(c.project.id, person.id)).toBe('reads')
    expect([await taskStanding(c.project.id, c.viewer.id), await projectStanding(c.project.id, c.viewer.id)]).toEqual(['views', 'none'])
    expect(await prisma.task.count({ where: { projectId: c.project.id } })).toBe(3)
    expect(await prisma.projectMember.count({ where: { projectId: c.project.id } })).toBe(3)
    expect((await prisma.project.findUniqueOrThrow({ where: { id: c.project.id } })).name).toBe('2027 audit')
  })

  it('stops its running runs, everyone\'s, takes its waiting tasks out of line, and switches its routines off', async () => {
    const c = await busyProject()
    const result = await closeProject({ projectId: c.project.id }, as(c.admin))

    expect(result).toMatchObject({ ok: true, stopped: 2, withdrawn: 2, routinesOff: 1 })
    expect(siteStore.cancelledRuns.map(r => r.runId).sort()).toEqual(['r-chat', 'r-task'])
    for (const t of [c.running, c.queued]) expect((await prisma.task.findUniqueOrThrow({ where: { id: t.id } })).runState).toBe('RUN_NONE')
    // An open task stays as it is.
    expect(await prisma.task.findUniqueOrThrow({ where: { id: c.open.id } })).toMatchObject({ state: 'TODO', runState: 'RUN_NONE' })
    expect(await prisma.routine.findUniqueOrThrow({ where: { id: c.routine.id } })).toMatchObject({ enabled: false, nextDueAt: null })
  })

  it('is recorded with who and when; Reopen clears it, restores every standing and leaves the routines off @SC-2316', async () => {
    const c = await busyProject()
    const { closedAt } = await closeProject({ projectId: c.project.id }, as(c.admin))
    expect(await prisma.project.findUniqueOrThrow({ where: { id: c.project.id } })).toMatchObject({ closedAt, closedById: c.admin.id })

    await reopenProject({ projectId: c.project.id }, as(c.admin))

    expect(await prisma.project.findUniqueOrThrow({ where: { id: c.project.id } })).toMatchObject({ closedAt: null, closedById: null })
    const changes = await prisma.projectChange.findMany({ where: { projectId: c.project.id }, orderBy: { at: 'asc' } })
    expect(changes.map(ch => [ch.kind, ch.byId])).toEqual([['CLOSED', c.admin.id], ['REOPENED', c.admin.id]])
    expect(await projectStanding(c.project.id, c.admin.id)).toBe('works')
    expect(await projectStanding(c.project.id, c.member.id)).toBe('works')
    await updateProject({ projectId: c.project.id, name: 'Audit 2027' }, as(c.admin))
    await createTask({ projectId: c.project.id, title: 'After reopening' } as any, as(c.member))
    expect((await prisma.routine.findUniqueOrThrow({ where: { id: c.routine.id } })).enabled).toBe(false)
  })

  it('opens it again exactly as it was when its runs cannot be confirmed stopped: running, queued and start times put back', async () => {
    const c = await busyProject()
    await withStartTime(c)
    const before = await linesOf(c.project.id)
    siteStore.makeSiteUnreachable(SITE)
    await expect(closeProject({ projectId: c.project.id }, as(c.admin))).rejects.toThrow(/was not closed/)
    siteStore.makeSiteReachable(SITE)

    expect((await prisma.project.findUniqueOrThrow({ where: { id: c.project.id } })).closedAt).toBeNull()
    expect(await linesOf(c.project.id)).toEqual(before)
    // Its queued task's agent goes on with its line, in case its run ended in between.
    expect(taskRunner.triggerNext).toHaveBeenCalledWith(expect.objectContaining({ id: c.agent.id }), c.project.id)
    expect(await prisma.projectChange.count({ where: { projectId: c.project.id } })).toBe(0)
    expect((await prisma.routine.findUniqueOrThrow({ where: { id: c.routine.id } })).enabled).toBe(true)
  })

  it('is still opened again, telling why the close failed, when putting its tasks back fails too', async () => {
    const c = await busyProject()
    siteStore.makeSiteUnreachable(SITE)
    // The first transaction takes the tasks out of line; the second, putting them back, fails.
    const real = prisma.$transaction.bind(prisma)
    let calls = 0
    vi.spyOn(prisma, '$transaction').mockImplementation(((...args: Parameters<typeof prisma.$transaction>) => {
      calls += 1
      return calls === 2 ? Promise.reject(new Error('the database went away')) : real(...args)
    }) as typeof prisma.$transaction)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await expect(closeProject({ projectId: c.project.id }, as(c.admin))).rejects.toThrow(/was not closed/)
    siteStore.makeSiteReachable(SITE)

    expect(calls).toBe(2)
    expect((await prisma.project.findUniqueOrThrow({ where: { id: c.project.id } })).closedAt).toBeNull()
  })

  it('opens it again exactly as it was when taking its tasks out of line fails, and stops nothing', async () => {
    const c = await busyProject()
    await withStartTime(c)
    const before = await linesOf(c.project.id)
    vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('the database went away'))
    await expect(closeProject({ projectId: c.project.id }, as(c.admin))).rejects.toThrow(/went away/)

    expect((await prisma.project.findUniqueOrThrow({ where: { id: c.project.id } })).closedAt).toBeNull()
    expect(await linesOf(c.project.id)).toEqual(before)
    expect(siteStore.cancelledRuns).toEqual([])
    expect(await prisma.projectChange.count({ where: { projectId: c.project.id } })).toBe(0)
  })
})

/** A private project in Finance; Finance's admin, in none of its projects; a guest in another Finance project. */
async function privateInFinance() {
  const space = await createTeamSpace({ name: 'Finance', key: `finance-${Math.random().toString(36).slice(2, 8)}` })
  const [admin, member, spaceAdmin, guest, orgAdmin] = await Promise.all([
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('ADMIN'),
  ])
  const project = await createProject({ name: '2027 audit', accessLevel: 'PRIVATE', spaceId: space.id })
  const other = await createProject({ name: 'Launch costing', accessLevel: 'PRIVATE', spaceId: space.id })
  await prisma.projectMember.createMany({ data: [
    { projectId: project.id, userId: admin.id, role: 'ADMIN' },
    { projectId: project.id, userId: member.id, role: 'MEMBER' },
    { projectId: other.id, userId: guest.id, role: 'ADMIN' },
  ] })
  await prisma.spaceMember.create({ data: { spaceId: space.id, userId: spaceAdmin.id, role: 'ADMIN' } })
  return { admin, member, spaceAdmin, guest, orgAdmin, project }
}

describe('who closes and reopens', () => {
  it('in a private project: a space admin, a guest in another of its projects, an org admin and a member are refused, either way', async () => {
    const c = await privateInFinance()
    // Those who can't see it learn nothing; a member is refused.
    for (const person of [c.spaceAdmin, c.guest, c.orgAdmin]) {
      await expect(closeProject({ projectId: c.project.id }, as(person))).rejects.toMatchObject({ statusCode: 404 })
      await expect(getProjectClosing({ projectId: c.project.id }, as(person))).rejects.toMatchObject({ statusCode: 404 })
    }
    await expect(closeProject({ projectId: c.project.id }, as(c.member))).rejects.toMatchObject({ statusCode: 403 })
    expect((await prisma.project.findUniqueOrThrow({ where: { id: c.project.id } })).closedAt).toBeNull()

    await closeProject({ projectId: c.project.id }, as(c.admin))
    for (const person of [c.spaceAdmin, c.guest, c.orgAdmin]) {
      await expect(reopenProject({ projectId: c.project.id }, as(person))).rejects.toMatchObject({ statusCode: 404 })
    }
    await expect(reopenProject({ projectId: c.project.id }, as(c.member))).rejects.toMatchObject({ statusCode: 403 })
    expect((await prisma.project.findUniqueOrThrow({ where: { id: c.project.id } })).closedAt).not.toBeNull()
    expect(await prisma.projectChange.count({ where: { projectId: c.project.id } })).toBe(1)
  })

  it('only its admins: a member, a viewer, someone outside and an org admin are refused; twice records once', async () => {
    const c = await busyProject()
    const orgAdmin = await createUserWithRole('ADMIN')
    for (const person of [c.member, c.viewer, c.outsider, orgAdmin]) {
      await expect(closeProject({ projectId: c.project.id }, as(person))).rejects.toMatchObject({ statusCode: 403 })
    }
    await closeProject({ projectId: c.project.id }, as(c.admin))
    await expect(closeProject({ projectId: c.project.id }, as(c.admin))).rejects.toMatchObject({ statusCode: 409 })
    for (const person of [c.member, orgAdmin]) {
      await expect(reopenProject({ projectId: c.project.id }, as(person))).rejects.toMatchObject({ statusCode: 403 })
    }
    expect(await prisma.projectChange.count({ where: { projectId: c.project.id, kind: 'CLOSED' } })).toBe(1)
  })

  it("a personal project's owner closes it; a person's Personal project can't be closed @SC-2314", async () => {
    const owner = await createUserWithRole('MEMBER')
    const personal = await createProject({ name: 'Personal', personalOwnerId: owner.id, personalSpace: true, accessLevel: 'PRIVATE' })
    const talk = await createProject({ name: 'Conference talk', personalOwnerId: owner.id, accessLevel: 'PRIVATE' })

    await expect(closeProject({ projectId: personal.id }, as(owner))).rejects.toMatchObject({ statusCode: 409 })
    await closeProject({ projectId: talk.id }, as(owner))
    expect(await projectStanding(talk.id, owner.id)).toBe('reads')
    await reopenProject({ projectId: talk.id }, as(owner))
    expect(await projectStanding(talk.id, owner.id)).toBe('works')
  })
})

describe("Close's confirm (S19) @SC-2314", () => {
  it('names the runs that stop and the routines that switch off, to its admins only; its members read who closed it, its Viewer nothing', async () => {
    const c = await busyProject()
    await prisma.routineRun.create({ data: { routineId: c.routine.id, number: 1, state: 'RUNNING', onBehalfOfUserId: c.member.id } })

    const preview = await getProjectClosing({ projectId: c.project.id }, as(c.admin))
    expect(preview).toMatchObject({ closed: null, mayClose: true, mayReopen: false, refusal: null, tasksWithdrawn: 1 })
    expect(preview.runsThatStop).toEqual([
      { kind: 'task', name: `${c.project.key}-${c.running.number} Reconcile the ledger` },
      { kind: 'routine', name: 'Weekly summary' },
    ])
    expect(preview.routinesThatSwitchOff).toEqual([{ id: c.routine.id, title: 'Weekly summary' }])

    const asMember = await getProjectClosing({ projectId: c.project.id }, as(c.member))
    expect(asMember).toMatchObject({ mayClose: false, runsThatStop: [], routinesThatSwitchOff: [] })
    await expect(getProjectClosing({ projectId: c.project.id }, as(c.outsider))).rejects.toMatchObject({ statusCode: 403 })

    await closeProject({ projectId: c.project.id }, as(c.admin))
    await expect(getProjectClosing({ projectId: c.project.id }, as(c.viewer))).rejects.toMatchObject({ statusCode: 403 })
    const closed = await getProjectClosing({ projectId: c.project.id }, as(c.member))
    expect(closed.closed?.by?.userId).toBe(c.admin.id)
    expect(closed).toMatchObject({ mayClose: false, mayReopen: false })
    expect((await getProjectClosing({ projectId: c.project.id }, as(c.admin))).mayReopen).toBe(true)
  })
})
