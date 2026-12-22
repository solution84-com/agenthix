/**
 * What a site's connect reconciles where several sites are connected, against the real test database and the real rule
 * of which site a run is on: every operation of its own, those with no site written yet too, and none of another's.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const read = vi.hoisted(() => ({ operations: 0 }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../../test/db')
  return { ...actual, prisma: prisma.$extends({ query: { operation: { findMany: async ({ args, query }) => {
    const rows = await query(args)
    read.operations += rows.length
    return rows
  } } } }) }
})
vi.mock('../../../../agents/dispatchService', () => import('../../../../test/fakes/dispatchService'))
vi.mock('../../../../sessions/siteRuntimeStore', () => import('../../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../../agents/TaskRunner', () => import('../../../../test/fakes/TaskRunner'))
vi.mock('../../../../server/dashboard/debouncedPush', () => import('../../../../test/fakes/debouncedPush'))
vi.mock('../../workers/queue', () => ({ schedulePump: vi.fn(), dispatchAccepted: vi.fn(async () => true) }))
vi.mock('../../../coordinator/mailbox', async () => {
  const { createSettleOperation } = await import('../../settle')
  const mailbox = { operationSettled() {}, async operationEnded() {}, async approvalRequested() {} }
  return { mailbox, settleOperation: createSettleOperation(() => mailbox) }
})

import { prisma } from '../../../../test/db'
import { createAgent, createProject, createSession, createTestTask, createUserWithRole, ensureExecutionSite, withOpener } from '../../../../test/factories'
import * as dispatch from '../../../../test/fakes/dispatchService'
import { resolveSiteIdForSession, resolveSiteIdForTask } from '../../../../agents/dispatchSiteResolution'
import { dispatchAccepted, schedulePump } from '../../workers/queue'
import { taskOperationsFor, workerOperationsFor } from '../onSite'
import { reconcileTasksOn } from '../tasks'
import { reconcileWorkersOn } from '../workers'

const SITES = ['north', 'south', 'east'] as const
type Site = (typeof SITES)[number]
let rowOf: Record<Site, string>
let conversationId: string, personId: string, agentId: string
let made = 0

beforeEach(async () => {
  dispatch.resolveSiteIdForSession.mockImplementation(resolveSiteIdForSession)
  dispatch.resolveSiteIdForTask.mockImplementation(resolveSiteIdForTask)
  vi.mocked(schedulePump).mockClear()
  vi.mocked(dispatchAccepted).mockClear()
  // North is the default: where a person's files go when nothing says yet.
  rowOf = {
    north: (await ensureExecutionSite({ siteId: 'north' })).id,
    south: (await connected('south')).id,
    east: (await connected('east')).id,
  }
  personId = (await createUserWithRole('MEMBER')).id
  agentId = (await createAgent()).id
  conversationId = (await prisma.conversation.create({ data: withOpener({ home: 'PERSON', openedById: personId, agentId }) })).id
})
const connected = (siteId: string) =>
  prisma.executionSite.create({ data: { siteId, label: siteId, status: 'ONLINE', credentialHash: siteId.padEnd(64, '0') } })

const operation = (kind: 'WORKER' | 'TASK', data: Record<string, unknown>) => prisma.operation.create({ data: {
  conversationId, kind, mode: 'BACKGROUND', toolName: 'start_work', idempotencyKey: `k${++made}`, state: 'QUEUED', title: 't', authorisedById: personId, ...data,
} as never })
const taskIn = (projectId: string) => createTestTask({ data: { title: 'T', projectId, number: ++made, onBehalfOfUserId: personId } })
const person = async (site: Site | null) => {
  const { id } = await createUserWithRole('MEMBER')
  if (site) await prisma.userStoragePlacement.create({ data: { userId: id, siteId: rowOf[site] } })
  return id
}
const projectOn = (site: Site | null, more: Record<string, unknown> = {}) => createProject({ executionSiteId: site && rowOf[site], ...more })
/** A live preview of a branch: its runs go to its site where it has a copy of its own there, and stay where they are else. */
async function preview(site: Site, branch: Record<string, unknown>, more: Record<string, unknown> = {}) {
  const workspaceId = `w${++made}`
  const row = await prisma.workspaceBranch.create({ data: { workspaceId, ownerType: 'project', ownerId: 'p', name: 'b', userId: personId, ...branch } as never })
  await prisma.livePreview.create({ data: {
    executionSiteId: rowOf[site], workspaceId: row.workspaceId, ownerType: 'project', ownerId: 'p', branchId: row.id, branch: 'b', copyKind: 'BUNDLE', copyId: 'c', userId: personId, state: 'RUNNING', ...more,
  } as never })
}

/** A worker's session in every kind of place, each with the site its runs are on; null where none can be told. */
async function sessions(): Promise<{ id: string; site: Site | null }[]> {
  const out: { id: string; site: Site | null }[] = []
  const add = async (site: Site | null, data: Record<string, unknown>) => {
    const { id } = await createSession({ userId: personId, agentId, ...data })
    out.push({ id, site })
    return id
  }
  for (const site of SITES) {
    await add(site, { primaryOwnerType: 'project', primaryOwnerId: (await projectOn(site)).id })
    await add(site, { primaryOwnerType: 'user', primaryOwnerId: await person(site) })
    await add(site, { userId: await person(site) })
    // A workspace is where it was placed, whatever its project's own files are on.
    await prisma.workspacePlacement.create({ data: { workspaceId: `placed-${site}`, siteId: rowOf[site] } })
    await add(site, { primaryOwnerType: 'project', primaryOwnerId: (await projectOn('north')).id, primaryWorkspaceId: `placed-${site}` })
  }
  await add('north', { primaryOwnerType: 'user', primaryOwnerId: await person(null) })
  await add('north', { userId: await person(null) })
  await add(null, { primaryOwnerType: 'project', primaryOwnerId: (await projectOn(null)).id })
  await add(null, { primaryOwnerType: 'project', primaryOwnerId: 'gone' })
  await add(null, { primaryOwnerType: 'project', primaryOwnerId: (await projectOn('south')).id, primaryWorkspaceId: 'never-placed' })
  for (const [site, more] of [['south', {}], ['south', { state: 'PAUSED' }], ['north', { state: 'STARTING' }], ['north', { copyKind: 'BRANCH' }], ['north', { state: 'STOPPED' }]] as const) {
    const workspaceId = `previewed-${++made}`, conversation = `c${made}`
    await prisma.workspacePlacement.create({ data: { workspaceId, siteId: rowOf.north } })
    await prisma.conversation.create({ data: { ...withOpener({ home: 'PERSON', openedById: personId, agentId }), id: conversation } as never })
    await add(site, { primaryOwnerType: 'project', primaryOwnerId: (await projectOn('north')).id, primaryWorkspaceId: workspaceId, conversationId: conversation })
    await preview('south', { workspaceId, conversationId: conversation }, more)
  }
  const task = await taskIn((await projectOn('east')).id)
  await add('south', { primaryOwnerType: 'project', primaryOwnerId: (await projectOn('east')).id, taskId: task.id })
  await preview('south', { taskId: task.id })
  return out
}

async function tasks(): Promise<{ id: string; site: Site | null }[]> {
  const out: { id: string; site: Site | null }[] = []
  const add = async (site: Site | null, projectId: string) => {
    const { id } = await taskIn(projectId)
    out.push({ id, site })
    return id
  }
  const space = (owner: string) => projectOn(null, { personalOwnerId: owner, personalSpace: true })
  for (const site of SITES) {
    await add(site, (await projectOn(site)).id)
    await add(site, (await space(await person(site))).id)
    await add(site, (await projectOn(site, { personalOwnerId: await person('north') })).id)
  }
  await add('north', (await space(await person(null))).id)
  await add(null, (await projectOn(null)).id)
  await preview('south', { taskId: await add('south', (await projectOn('north')).id) })
  await preview('south', { taskId: await add('north', (await projectOn('north')).id), state: 'MERGED' })
  await preview('south', { taskId: await add('north', (await projectOn('north')).id) }, { state: 'STOPPED' })
  return out
}

const changed = async (ids: readonly string[], state: string) =>
  (await prisma.operation.findMany({ where: { id: { in: [...ids] }, state: { not: state as never } }, select: { id: true } })).map(o => o.id).sort()

describe('a site that connects, of several @SC-966', () => {
  it('has every brief its workers may have there, by the rule that says where a run is, and no other site’s', async () => {
    const all = await sessions(), ops: { id: string; worker: string; site: Site | null }[] = []
    for (const s of all) {
      // The table above says what the rule itself says of each.
      expect(await resolveSiteIdForSession(await prisma.agentSession.findUniqueOrThrow({ where: { id: s.id } })).catch(() => null)).toBe(s.site)
      ops.push({ id: (await operation('WORKER', { workerSessionId: s.id })).id, worker: s.id, site: s.site })
      ops.push({ id: (await operation('WORKER', { workerSessionId: s.id, state: 'RUNNING', runId: `half-${s.id}` })).id, worker: s.id, site: s.site })
    }
    await operation('WORKER', { workerSessionId: 'gone' })
    await operation('WORKER', { workerSessionId: null })
    await operation('WORKER', { workerSessionId: all[0]!.id, state: 'COMPLETED' })
    for (const site of SITES) {
      const mine = ops.filter(o => o.site === site)
      expect(await workerOperationsFor(site)).toEqual(expect.arrayContaining(mine.map(o => o.id)))
      vi.mocked(schedulePump).mockClear()
      await reconcileWorkersOn(site)
      expect(vi.mocked(schedulePump).mock.calls.map(([id]) => id).sort()).toEqual([...new Set(mine.map(o => o.worker))].sort())
    }
  })

  it('follows a brief on a run by the site the run is on, wherever its session works now', async () => {
    const north = await createSession({ userId: personId, agentId, primaryOwnerType: 'project', primaryOwnerId: (await projectOn('north')).id })
    const on = await Promise.all(SITES.map(siteId => operation('WORKER', { workerSessionId: north.id, state: 'RUNNING', siteId, runId: `run-${siteId}` })))
    const ids = on.map(o => o.id)
    // The stand-in site has none of these runs, so each that is followed ends failed.
    await reconcileWorkersOn('south')
    expect(await changed(ids, 'RUNNING')).toEqual([ids[1]])
    await reconcileWorkersOn('north')
    expect(await changed(ids, 'RUNNING')).toEqual([ids[0], ids[1]].sort())
  })

  it('starts again the brief hq stopped while starting, on its own site alone', async () => {
    const accepted = async (site: Site) => (await operation('WORKER', { state: 'ACCEPTED', workerSessionId: (await createSession({ userId: await person(site), agentId })).id })).id
    const north = await accepted('north'), south = await accepted('south')
    const restarted = new Date(Date.now() + 60_000)
    await reconcileWorkersOn('south', restarted)
    expect(vi.mocked(dispatchAccepted).mock.calls.map(([id]) => id)).toEqual([south])
    await reconcileWorkersOn('north', restarted)
    expect(vi.mocked(dispatchAccepted).mock.calls.map(([id]) => id)).toEqual([south, north])
  })

  it('has every task operation whose task runs there, and no other site’s', async () => {
    const all = await tasks(), ops: { id: string; site: Site | null }[] = []
    for (const t of all) {
      expect(await resolveSiteIdForTask(t.id).catch(() => null)).toBe(t.site)
      // Its task has nothing queued, so an operation that is reconciled ends cancelled.
      ops.push({ id: (await operation('TASK', { taskId: t.id })).id, site: t.site })
      if (!t.site) continue
      ops.push({ id: (await operation('TASK', { taskId: t.id, state: 'QUEUED', siteId: t.site, runId: `run-${t.id}` })).id, site: t.site })
      // On a run another site had: neither follows it.
      ops.push({ id: (await operation('TASK', { taskId: t.id, state: 'QUEUED', siteId: 'elsewhere', runId: `old-${t.id}` })).id, site: null })
    }
    await operation('TASK', { taskId: 'gone' })
    await operation('TASK', { taskId: null })
    const done: string[] = []
    for (const site of SITES) {
      const mine = ops.filter(o => o.site === site).map(o => o.id)
      expect(await taskOperationsFor(site)).toEqual(expect.arrayContaining(mine))
      await reconcileTasksOn(site)
      done.push(...mine)
      expect(await changed(ops.map(o => o.id), 'QUEUED')).toEqual([...done].sort())
    }
  })

  it('reads none of what other sites have outstanding', async () => {
    const south = (await projectOn('south')).id, north = (await projectOn('north')).id
    const worker = async (projectId: string) => (await createSession({ userId: personId, agentId, primaryOwnerType: 'project', primaryOwnerId: projectId })).id
    const task = async (projectId: string) => (await taskIn(projectId)).id
    const [busyWorker, busyTask] = [await worker(south), await task(south)]
    for (let n = 0; n < 20; n++) {
      await operation('WORKER', { workerSessionId: busyWorker })
      await operation('WORKER', { workerSessionId: busyWorker, state: 'RUNNING', siteId: 'south', runId: `r${n}` })
      await operation('TASK', { taskId: busyTask })
    }
    await operation('WORKER', { workerSessionId: await worker(north) })
    await operation('TASK', { taskId: await task(north) })
    read.operations = 0
    await reconcileWorkersOn('north')
    await reconcileTasksOn('north')
    expect(read.operations).toBe(2)
  })
})
