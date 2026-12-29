/** The Computers page and settings against Postgres: what each person sees and may do. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createProject, createUser, createUserWithRole, ensureExecutionSite, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
const asked = vi.hoisted(() => vi.fn())
vi.mock('../../sites/channel', async () => ({ ...(await vi.importActual<any>('../../sites/channel')), siteChannelRegistry: { request: asked, isOnline: () => true } }))

import {
  getComputerSettings, getComputersHere, getProjectComputers, keepComputer, releaseComputer, releaseComputerAnyway, startComputer, updateComputerSettings,
} from '../operations'

const as = (user: { id: string }) => ({ user })
let projectId: string
let member: { id: string }
let admin: { id: string }

beforeEach(async () => {
  await prisma.org.create({ data: { name: 'Org', computersOn: true, computersPerProject: 2 } })
  projectId = (await createProject({ executionSiteId: (await ensureExecutionSite()).id } as any)).id
  member = await createUser()
  admin = await createUser()
  await joinProjectAs(projectId, member.id)
  await joinProjectAs(projectId, admin.id, 'ADMIN')
})

const running = async (data: Record<string, unknown> = {}) => {
  const { id } = await startComputer({ projectId }, as(member))
  await prisma.computer.update({ where: { id }, data: { state: 'RUNNING', startedAt: new Date(), lastUsedAt: new Date(), secretHash: 'x', ...data } })
  return id
}
const page = (user = member) => getProjectComputers({ projectId }, as(user))

describe('the Computers page @SC-2649', () => {
  it('says each one\'s state, who asked and its place, and refuses one more at the limit', async () => {
    const agent = await createAgent({ name: 'Builder' })
    const first = await running({ askedByAgentId: agent.id })
    await startComputer({ projectId }, as(admin))
    const { on, most, computers } = await page()
    expect({ on, most }).toEqual({ on: true, most: 2 })
    expect(computers).toMatchObject([
      { id: first, state: 'RUNNING', place: null, byAgent: 'Builder', releasedAt: null, forPerson: expect.any(String) }, { state: 'WAITING', place: 1, byAgent: null },
    ])
    await expect(startComputer({ projectId }, as(member))).rejects.toMatchObject({ statusCode: 409 })
  })

  it('tells of a release ten minutes before, and Keep it puts it off', async () => {
    const id = await running({ lastUsedAt: new Date(Date.now() - 51 * 60_000) })
    expect((await page()).computers[0]!.releasedAt).toBeInstanceOf(Date)
    await keepComputer({ id }, as(member))
    expect((await page()).computers[0]!.releasedAt).toBeNull()
  })

  it('lets anyone who works there release one, and only an admin lose its work, in a closed project too', async () => {
    const id = await running()
    await releaseComputer({ id }, as(member))
    await prisma.computer.update({ where: { id }, data: { saveProblem: 'shop: no room' } })
    expect(await page()).toMatchObject({ mayEndAnyway: false, computers: [{ state: 'ENDING', problem: 'shop: no room' }] })
    await expect(releaseComputerAnyway({ id }, as(member))).rejects.toMatchObject({ statusCode: 403 })
    await prisma.project.update({ where: { id: projectId }, data: { closedAt: new Date() } })
    expect(await page(admin)).toMatchObject({ mayWork: false, mayEndAnyway: true })
    await releaseComputerAnyway({ id }, as(admin))
    expect(await prisma.computer.findUnique({ where: { id } })).toMatchObject({ endAnyway: true, endedByUserId: admin.id })
  })

  it('says where the work of one that ended is', async () => {
    const id = await running()
    await prisma.computer.update({ where: { id }, data: { state: 'ENDED', endedAt: new Date(), endedWhy: 'idle', savedAs: [{ folder: 'shop', branch: 'one' }] } })
    expect((await page()).ended).toMatchObject([{ id, why: 'idle', by: null, saved: [{ folder: 'shop', branch: 'one' }], gaveUpWork: false }])
    await prisma.computer.update({ where: { id }, data: { endAnyway: true } })
    expect((await page()).ended).toMatchObject([{ gaveUpWork: true }])
    await prisma.computer.update({ where: { id }, data: { savedAt: new Date() } })
    expect((await page()).ended).toMatchObject([{ gaveUpWork: false }])
  })

  it('is refused to someone outside the project and to a Viewer, with everything on it', async () => {
    const id = await running()
    const outside = await createUserWithRole('ADMIN')
    const viewer = await createUser()
    await joinProjectAs(projectId, viewer.id, 'VIEWER')
    for (const who of [outside, viewer]) {
      const refused = { statusCode: 403 }
      await expect(getProjectComputers({ projectId }, as(who))).rejects.toMatchObject(refused)
      await expect(getComputersHere({ projectId }, as(who))).rejects.toMatchObject(refused)
      await expect(startComputer({ projectId }, as(who))).rejects.toMatchObject(refused)
      await expect(keepComputer({ id }, as(who))).rejects.toMatchObject(refused)
      await expect(releaseComputer({ id }, as(who))).rejects.toMatchObject(refused)
      await expect(releaseComputerAnyway({ id }, as(who))).rejects.toMatchObject(refused)
    }
  })

  it('says whether its site could run one, or that the site did not answer', async () => {
    const here = async () => (await getComputersHere({ projectId }, as(member))).here
    asked.mockResolvedValueOnce({ room: true }).mockResolvedValueOnce({ room: false, why: 'none' }).mockRejectedValueOnce(new Error('away'))
    expect([await here(), await here(), await here()]).toEqual(['yes', 'none', 'unknown'])
  })
})

describe('the organisation\'s settings @SC-2647', () => {
  it('are an admin\'s to change, within bounds, and anyone\'s to read', async () => {
    const orgAdmin = await createUserWithRole('ADMIN')
    const wanted = { on: false, perProject: 3, idleMinutes: 30, memoryGb: 12 as const }
    await expect(updateComputerSettings(wanted, as(member))).rejects.toMatchObject({ statusCode: 403 })
    await expect(updateComputerSettings({ ...wanted, idleMinutes: 5 }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 400 })
    await expect(updateComputerSettings({ ...wanted, memoryGb: 5 as never }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 400 })
    await updateComputerSettings(wanted, as(orgAdmin))
    expect(await getComputerSettings(undefined, as(member))).toEqual(wanted)
  })
})
