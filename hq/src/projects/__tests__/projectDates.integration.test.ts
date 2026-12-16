/**
 * A project's dates (spaces spec S17), against the real test database: set and cleared by its admins as calendar
 * days, a finish before the start refused with the reason (against the stored date when only one is sent), sent
 * with the project's fields, and, like everything else, not changed while the project is closed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUserWithRole, ensureExecutionSite } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../agents/TaskRunner', () => import('../../test/fakes/TaskRunner'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))

import { updateProject } from '../actions'
import { closeProject } from '../closeProject'
import { projectFields } from '../projectWire'

const as = (user: { id: string }) => ({ user }) as any
const day = (iso: string) => new Date(`${iso}T00:00:00Z`)

beforeEach(async () => {
  await ensureExecutionSite()
})

async function auditWithAdmin() {
  const [admin, member] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const project = await createProject({ name: '2027 audit' })
  await prisma.projectMember.createMany({ data: [
    { projectId: project.id, userId: admin.id, role: 'ADMIN' },
    { projectId: project.id, userId: member.id, role: 'MEMBER' },
  ] })
  return { admin, member, project }
}

const stored = (id: string) => prisma.project.findUniqueOrThrow({ where: { id } })

describe('project dates (S17) @SC-2308', () => {
  it('are set and cleared by its admins as calendar days, and sent with its fields', async () => {
    const { admin, project } = await auditWithAdmin()
    await updateProject({ projectId: project.id, startsOn: '2027-02-01', finishesOn: '2027-05-31' }, as(admin))
    expect(await stored(project.id)).toMatchObject({ startsOn: day('2027-02-01'), finishesOn: day('2027-05-31') })
    expect(projectFields({ ...await stored(project.id), products: [] }, true)).toMatchObject({ startsOn: day('2027-02-01'), finishesOn: day('2027-05-31'), closedAt: null })

    // A finish needs no start; null clears one.
    await updateProject({ projectId: project.id, startsOn: null }, as(admin))
    expect(await stored(project.id)).toMatchObject({ startsOn: null, finishesOn: day('2027-05-31') })
  })

  it('refuse a finish before the start with the reason, against the stored start when only the finish is sent', async () => {
    const { admin, project } = await auditWithAdmin()
    await expect(updateProject({ projectId: project.id, startsOn: '2027-03-01', finishesOn: '2027-02-03' }, as(admin)))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/finish, 3 Feb 2027, is before the start, 1 Mar 2027/) })
    await updateProject({ projectId: project.id, startsOn: '2027-03-01' }, as(admin))
    await expect(updateProject({ projectId: project.id, finishesOn: '2027-02-28' }, as(admin))).rejects.toMatchObject({ statusCode: 400 })
    await expect(updateProject({ projectId: project.id, startsOn: '2027-02-30' }, as(admin))).rejects.toMatchObject({ statusCode: 400 })
    await expect(updateProject({ projectId: project.id, startsOn: '1 March' }, as(admin))).rejects.toMatchObject({ statusCode: 400 })
    expect(await stored(project.id)).toMatchObject({ startsOn: day('2027-03-01'), finishesOn: null })
  })

  it('are refused to a member, and to its admins while it is closed', async () => {
    const { admin, member, project } = await auditWithAdmin()
    await expect(updateProject({ projectId: project.id, finishesOn: '2027-05-31' }, as(member))).rejects.toMatchObject({ statusCode: 403 })
    await closeProject({ projectId: project.id }, as(admin))
    await expect(updateProject({ projectId: project.id, finishesOn: '2027-05-31' }, as(admin))).rejects.toThrow(/closed/)
    expect((await stored(project.id)).finishesOn).toBeNull()
  })
})
