/** Computers a site runs and hq has no row for, or an older one: hq was restored from a backup, or their project is gone. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUser, createUserWithRole, ensureExecutionSite, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import type { ComputerKept, ComputerOnSite } from '@agenthix/core'
import { deleteProject } from '../../projects/projectService'
import { RESTORE_NOTIFICATION_TYPES } from '../../sites/restoreReconcile'
import { releaseComputer } from '../line'
import { computersPass, siteInStep, type SiteAsk } from '../turns'
import { answerComputer, sha256 } from '../computerApi'

const secretHash = sha256('its own secret')
const RESTORED = '2026-12-20T02:00:00.000Z'
let site: { id: string; siteId: string }
let has: Map<string, ComputerOnSite>
let calls: string[]
const ask: SiteAsk = {
  online: () => true,
  start: async () => ({ started: false, why: 'full' }),
  list: async () => [...has.values()],
  save: async (_, id) => { calls.push(`save ${id}`); return { saved: true, branches: [] } },
  end: async (_, id) => { calls.push(`end ${id}`); has.delete(id) },
}
const runs = (computerId: string, of?: Partial<ComputerKept>) => has.set(computerId, {
  computerId, state: 'running', machine: 'agenthix-1',
  ...(of ? { of: { projectId: 'none', projectName: 'Shop', forUserId: 'someone', environment: null, secretHash, startedAt: '2026-12-20T09:00:00.000Z', ...of } } : {}),
})
const connects = () => siteInStep(site, ask)
const row = (id: string) => prisma.computer.findUnique({ where: { id } })
const notices = () => prisma.notification.findMany({ where: { type: RESTORE_NOTIFICATION_TYPES.unrecognised } })
const projectHere = () => createProject({ executionSiteId: site.id } as any)

beforeEach(async () => {
  await prisma.org.create({ data: { name: 'Org', computersOn: true } })
  await createUserWithRole('ADMIN')
  site = await ensureExecutionSite()
  ;[has, calls] = [new Map(), []]
})
afterEach(() => { vi.unstubAllEnvs() })

describe('a Computer hq has no row for, in a project it has @SC-928', () => {
  it('is taken back as it is, and its work is saved before it ends', async () => {
    vi.stubEnv('HQ_RESTORED_FROM', RESTORED)
    const { id: projectId } = await projectHere()
    const person = await createUser()
    await joinProjectAs(projectId, person.id, 'MEMBER')
    runs('c1', { projectId, forUserId: person.id, environment: 'Development' })
    await connects()
    expect(calls).toEqual([])
    expect(await row('c1')).toMatchObject({ projectId, state: 'RUNNING', askedForUserId: person.id, secretHash, environment: 'Development', machine: 'agenthix-1' })
    expect(await answerComputer(site.id, { ask: 'push', computerId: 'c1', workspaceId: 'w1', secretHash })).toMatchObject({ ok: true })
    await releaseComputer('c1', 'released')
    await connects()
    await vi.waitFor(async () => expect((await row('c1'))?.savedAt).not.toBeNull())
    await connects()
    expect(calls).toEqual(['save c1', 'end c1'])
    expect(await notices()).toHaveLength(0)
  })
  it('is nobody\'s where the person is unknown or no longer works there', async () => {
    const { id: projectId } = await projectHere()
    const left = await createUser()
    runs('c1', { projectId, forUserId: left.id })
    runs('c2', { projectId, forUserId: 'unknown' })
    await connects()
    expect([await row('c1'), await row('c2')]).toMatchObject([{ askedForUserId: '' }, { askedForUserId: '' }])
  })
  it('is saved and ended where that project is closed', async () => {
    const { id: projectId } = await projectHere()
    await prisma.project.update({ where: { id: projectId }, data: { closedAt: new Date(Date.now() - 3_600_000) } })
    runs('c1', { projectId })
    await connects()
    await vi.waitFor(() => expect(calls).toEqual(['save c1']))
  })
  it('is not given to a project whose files are on another site', async () => {
    const other = await prisma.executionSite.create({ data: { siteId: 'elsewhere', label: 'elsewhere', status: 'ONLINE', credentialHash: 'a'.repeat(64) } as any })
    const { id: projectId } = await createProject({ executionSiteId: other.id } as any)
    runs('c1', { projectId })
    await connects()
    expect([await row('c1'), calls]).toEqual([null, ['end c1']])
  })
})

describe('a Computer hq can place in no project @SC-928', () => {
  it('is left running by a restored hq, which tells the organisation\'s admins once, and ended by any other', async () => {
    vi.stubEnv('HQ_RESTORED_FROM', RESTORED)
    runs('unknown', {})
    // One started before a Computer said whose it is.
    runs('says-nothing')
    await connects()
    await connects()
    expect([calls, has.size]).toEqual([[], 2])
    expect(await notices()).toMatchObject([{ title: expect.stringContaining('2 Computers HQ does not recognise') }])
    vi.unstubAllEnvs()
    await connects()
    expect(calls.sort()).toEqual(['end says-nothing', 'end unknown'])
  })
  it('is ended where its project was deleted, by a restored hq too, and where no other Computer is left there', async () => {
    vi.stubEnv('HQ_RESTORED_FROM', RESTORED)
    const { id: projectId } = await projectHere()
    runs('c1', { projectId })
    await connects()
    await deleteProject(projectId)
    await computersPass(ask)
    expect([calls, await notices()]).toEqual([['end c1'], []])
  })
  it('is cleared away once it has ended by itself', async () => {
    vi.stubEnv('HQ_RESTORED_FROM', RESTORED)
    has.set('c1', { computerId: 'c1', state: 'ended', machine: null })
    await connects()
    expect([calls, await notices()]).toEqual([['end c1'], []])
  })
})

describe('a Computer a restored hq has an older row of @SC-928', () => {
  const older = async (data: object) => {
    vi.stubEnv('HQ_RESTORED_FROM', RESTORED)
    const { id: projectId } = await projectHere()
    await prisma.computer.create({ data: { id: 'c1', projectId, executionSiteId: site.id, askedForUserId: 'x', ...data } })
    runs('c1', { projectId })
    await connects()
  }
  it.each(['WAITING', 'STARTING'] as const)('is known by the secret it made since, where it was %s then, so its work is saved', async (state) => {
    await older({ state, startingAt: new Date('2026-12-20T01:59:00Z') })
    expect(await row('c1')).toMatchObject({ state: 'RUNNING', secretHash })
    await releaseComputer('c1', 'released')
    await connects()
    await vi.waitFor(() => expect(calls).toEqual(['save c1']))
  })
  it('is not released for a use hq no longer knows of', async () => {
    await older({ state: 'RUNNING', secretHash, lastUsedAt: new Date('2026-12-20T01:00:00Z') })
    expect((await row('c1'))?.state).toBe('RUNNING')
  })
  it('is ended as before where it had been released', async () => {
    await older({ state: 'ENDED', endedAt: new Date('2026-12-20T01:00:00Z') })
    expect(calls).toEqual(['end c1'])
  })
})
