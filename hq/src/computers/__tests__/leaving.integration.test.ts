/** The Computers of a machine a fleet admin takes out of its site, against Postgres and a site that saves what it is told to. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUserWithRole, ensureExecutionSite } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import type { ComputerSaveResult } from '@agenthix/core'
import { computersAbout, computersRelease } from '../../fleet/fleetRecord'
import { computersOfProjects } from '../leaving'
import { computersPass, type SiteAsk } from '../turns'

const there = new Set<string>()
let saves: ComputerSaveResult
let tried = 0
const site: SiteAsk = {
  online: () => true,
  start: async () => ({ started: false, why: 'full' }),
  list: async () => [...there].map(computerId => ({ computerId, state: 'running', machine: 'agenthix-2' })),
  save: async () => { tried++; return saves },
  end: async (_, id) => { there.delete(id) },
}
const pass = () => computersPass(site)
const NO: ComputerSaveResult = { saved: false, branches: [], why: 'app: the push was refused' }

let admin: { id: string }
let projectId: string
const running = async (over: object = {}) => {
  const { executionSiteId } = await prisma.project.findUniqueOrThrow({ where: { id: projectId } })
  const { id } = await prisma.computer.create({
    data: { projectId, executionSiteId: executionSiteId!, askedForUserId: admin.id, state: 'RUNNING', machine: 'agenthix-2', secretHash: 'x', startedAt: new Date(), lastUsedAt: new Date(), ...over },
  })
  there.add(id)
  return id
}
const release = async (ids: string[], since = new Date()) => (await computersRelease(admin.id, ids, since.toISOString())).computers
const problems = async (ids: string[], since?: Date) => (await release(ids, since)).map(c => c.problem)

beforeEach(async () => {
  there.clear()
  ;[saves, tried] = [{ saved: true, branches: [{ folder: 'app', branch: 'computer/shop-1' }] }, 0]
  await prisma.org.create({ data: { name: 'Org', computersOn: true } })
  admin = await createUserWithRole('MEMBER', { fleetAdmin: true, displayName: 'Ana' })
  projectId = (await createProject({ name: 'Storefront', executionSiteId: (await ensureExecutionSite()).id } as any)).id
})

describe('the Computers of a machine that leaves its site @SC-2673', () => {
  it('are named, and released, for a fleet admin only', async () => {
    const id = await running()
    const other = await createUserWithRole('ADMIN', {})
    await expect(computersAbout(other.id, [id])).rejects.toMatchObject({ code: 'not_allowed' })
    await expect(computersRelease(other.id, [id], new Date().toISOString())).rejects.toMatchObject({ code: 'not_allowed' })
    expect((await computersAbout(admin.id, [id, 'gone'])).computers).toEqual([{ id, project: 'Storefront', person: expect.any(String), problem: null }])
    await prisma.project.update({ where: { id: projectId }, data: { personalOwnerId: other.id } })
    expect((await computersAbout(admin.id, [id])).computers[0].project).toMatch(/^A personal project of /)
    expect((await prisma.computer.findUniqueOrThrow({ where: { id } })).state).toBe('RUNNING')
  })

  it('end once their work is saved, and one on another machine stays', async () => {
    const [id, elsewhere] = [await running(), await running({ machine: 'agenthix-1' })]
    expect(await problems([id])).toEqual([null])
    await pass()
    await vi.waitFor(async () => { await pass(); expect(there.has(id)).toBe(false) })
    expect(await prisma.computer.findUniqueOrThrow({ where: { id } })).toMatchObject({ state: 'ENDED', endedWhy: 'machineLeaves', savedAs: [{ branch: 'computer/shop-1' }] })
    expect((await prisma.computer.findUniqueOrThrow({ where: { id: elsewhere } })).state).toBe('RUNNING')
  })

  it("say why their work can't be saved, and stay; what failed before the machine was asked to leave is tried again", async () => {
    saves = NO
    const id = await running()
    const since = new Date()
    expect(await problems([id], since)).toEqual([null])
    await pass()
    await vi.waitFor(async () => expect(await problems([id], since)).toEqual(['app: the push was refused']))
    expect([there.has(id), tried]).toEqual([true, 1])
    // Asked again later, once its cause may have been put right: no longer held against it, and tried at once.
    await new Promise(r => setTimeout(r, 5))
    expect(await problems([id], new Date())).toEqual([null])
    await pass()
    await vi.waitFor(() => expect(tried).toBe(2))
  })

  it('end on their site when their project is deleted, whose rows of them go with it', async () => {
    const id = await running()
    const end = await computersOfProjects([projectId])
    await prisma.project.delete({ where: { id: projectId } })
    expect([await prisma.computer.count(), there.has(id)]).toEqual([0, true])
    await end(site)
    expect(there.has(id)).toBe(false)
  })
})
