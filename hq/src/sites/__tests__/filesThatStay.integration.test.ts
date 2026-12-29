/** What deleting a project, or erasing a person, leaves on a site's machines, as its last health report has them. */
import { describe, expect, it, vi } from 'vitest'
import { Prisma } from '@prisma/client'
import { prisma } from '../../test/db'
import { createProject, createUserWithRole, ensureExecutionSite } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { getFilesThatStay, staysWords } from '../filesThatStay'

const ctx = (userId: string) => ({ user: { id: userId } }) as any
const report = async (olderCopies?: object) => {
  const site = await ensureExecutionSite()
  await prisma.executionSite.update({ where: { id: site.id }, data: { health: {
    takenAt: new Date().toISOString(), runs: { running: 0, maxAtOnce: 4 }, disk: null, docker: { running: true, version: null },
    agentImage: { name: 'agent', present: true, version: null }, ceilings: null, memoryNearlyFull: false, ...(olderCopies ? { olderCopies } : {}),
  } } })
  return site.id
}

describe('what stays when a project goes @SC-2681', () => {
  it('names the machines that keep an older copy, and those that may, to an admin', async () => {
    const executionSiteId = await report()
    const admin = await createUserWithRole('ADMIN')
    const [mine, other] = [await createProject({ executionSiteId }), await createProject({ executionSiteId })]
    expect(await getFilesThatStay({ projectId: mine.id }, ctx(admin.id))).toEqual([])
    await report({ on: [{ machine: 'office-2', projectIds: [mine.id] }], silent: ['office-2', 'office-3'] })
    expect(await getFilesThatStay({ projectId: mine.id }, ctx(admin.id))).toEqual([
      expect.stringMatching(/^Older copies of the project's files stay on office-2\./), expect.stringMatching(/^office-3 isn't answering, and may keep a copy/),
    ])
    expect(await getFilesThatStay({ projectId: other.id }, ctx(admin.id))).toEqual([expect.stringMatching(/^office-2 and office-3 aren't answering/)])
  })

  it("tells a personal project's owner without the names, and an admin who erases them with", async () => {
    const executionSiteId = await report()
    const [admin, owner] = [await createUserWithRole('ADMIN'), await createUserWithRole('MEMBER')]
    const own = await createProject({ personalOwnerId: owner.id, executionSiteId })
    await report({ on: [{ machine: 'office-2', projectIds: [own.id] }], silent: [] })
    const [said] = await getFilesThatStay({ projectId: own.id }, ctx(owner.id))
    expect(said).toMatch(/stay on one or more of the site's machines/)
    expect(said).not.toContain('office-2')
    expect(await getFilesThatStay({ userId: owner.id }, ctx(admin.id))).toEqual([expect.stringMatching(/their projects' files stay on office-2/)])
    await expect(getFilesThatStay({ userId: owner.id }, ctx(owner.id))).rejects.toMatchObject({ statusCode: 403 })
    await expect(getFilesThatStay({ projectId: own.id }, ctx(admin.id))).rejects.toMatchObject({ statusCode: 404 })
  })

  it('says that it is not known for certain while the site is away, or has not reported', async () => {
    const executionSiteId = await report()
    const admin = await createUserWithRole('ADMIN')
    const { id: projectId } = await createProject({ executionSiteId })
    const unsure = [expect.stringMatching(/^The site isn't connected to HQ, so it can't be said for certain/)]
    await prisma.executionSite.update({ where: { id: executionSiteId }, data: { status: 'OFFLINE' } })
    expect(await getFilesThatStay({ projectId }, ctx(admin.id))).toEqual(unsure)
    await prisma.executionSite.update({ where: { id: executionSiteId }, data: { status: 'ONLINE', health: Prisma.DbNull } })
    expect(await getFilesThatStay({ projectId }, ctx(admin.id))).toEqual(unsure)
  })

  it('says nothing when nothing stays', () => {
    expect(staysWords({ on: [], silent: [] }, "the project's", true)).toEqual([])
    expect(staysWords({ on: [], silent: ['a'] }, "the project's", false)[0]).toMatch(/^One or more of the site's machines aren't answering/)
  })
})
