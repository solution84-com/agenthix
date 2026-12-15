/** Who a person may ask for a higher role in a project, for the line at the top of a task's details (tasks.md T5a; access.md A3, A5). */
import { describe, it, expect, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUser, createUserWithRole, joinProjectAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { addTeamToProject } from '../../org/teams/projectTeamActions'
import { createTeam } from '../../org/teams/teamActions'
import { getRoleToAsk } from '../roleToAsk'

const as = (user: { id: string }) => ({ user }) as never
const ask = (projectId: string, user: { id: string }) => getRoleToAsk({ projectId }, as(user))
const person = (displayName: string) => createUser({ displayName })

async function withAdmin() {
  const project = await createProject({ accessLevel: 'PRIVATE' })
  const admin = await createUserWithRole('ADMIN', { displayName: 'Avery Chen' })
  await joinProjectAs(project.id, admin.id, 'ADMIN')
  return { project, admin }
}

describe('who a Viewer or a Planner is told to ask @T5a @A5 @SC-2490', () => {
  it('one admin is named', async () => {
    const { project, admin } = await withAdmin()
    const viewer = await person('Leader')
    await joinProjectAs(project.id, viewer.id, 'VIEWER')
    expect(await ask(project.id, viewer)).toEqual({ role: 'VIEWER', closed: false, from: 'project', admins: [{ userId: admin.id, name: 'Avery Chen' }] })
  })

  it('several are all given, one an admin through a team, by name', async () => {
    const { project, admin } = await withAdmin()
    const throughTeam = await person('Blair Okafor')
    const team = await createTeam({ name: 'Leads', userIds: [throughTeam.id], agentIds: [] }, as(admin))
    await addTeamToProject({ projectId: project.id, teamId: team.id, role: 'ADMIN' }, as(admin))
    const planner = await person('Grower')
    await joinProjectAs(project.id, planner.id, 'PLANNER')
    expect(await ask(project.id, planner)).toEqual({
      role: 'PLANNER', closed: false, from: 'project',
      admins: [{ userId: admin.id, name: 'Avery Chen' }, { userId: throughTeam.id, name: 'Blair Okafor' }],
    })
  })

  it("with none who has not left, the organisation's admins who have not are named instead @T5b", async () => {
    const { project, admin } = await withAdmin()
    await prisma.user.update({ where: { id: admin.id }, data: { deactivatedAt: new Date() } })
    const [casey, gone] = [await createUserWithRole('ADMIN', { displayName: 'Casey Lin' }), await createUserWithRole('ADMIN', { displayName: 'Gone' })]
    await prisma.user.update({ where: { id: gone.id }, data: { deactivatedAt: new Date() } })
    await createUserWithRole('MEMBER', { displayName: 'Not an admin' })
    const viewer = await person('Leader')
    await joinProjectAs(project.id, viewer.id, 'VIEWER')
    expect(await ask(project.id, viewer)).toEqual({ role: 'VIEWER', closed: false, from: 'organisation', admins: [{ userId: casey.id, name: 'Casey Lin' }] })
  })

  it('someone the project is only open to is a Viewer there (A6a)', async () => {
    const { project, admin } = await withAdmin()
    await prisma.project.update({ where: { id: project.id }, data: { accessLevel: 'OPEN' } })
    const passer = await createUserWithRole('MEMBER', { displayName: 'Passer' })
    expect(await ask(project.id, passer)).toEqual({ role: 'VIEWER', closed: false, from: 'project', admins: [{ userId: admin.id, name: 'Avery Chen' }] })
  })
})

describe('who is told nothing of the kind @T5a @SC-2490', () => {
  it.each(['MEMBER', 'ADMIN'] as const)('a %s may do everything, so has no line', async (role) => {
    const { project } = await withAdmin()
    const someone = await person('Mobiler')
    await joinProjectAs(project.id, someone.id, role)
    expect(await ask(project.id, someone)).toEqual({ role: null, closed: false, from: 'project', admins: [] })
  })

  it("the owner of their own project", async () => {
    const owner = await person('Owner')
    const project = await createProject({ personalOwnerId: owner.id, accessLevel: 'PRIVATE' })
    expect(await ask(project.id, owner)).toEqual({ role: null, closed: false, from: 'project', admins: [] })
  })

  it.each(['VIEWER', 'ADMIN'] as const)('a closed project says it is closed to its %s, and names nobody', async (role) => {
    const { project } = await withAdmin()
    await prisma.project.update({ where: { id: project.id }, data: { closedAt: new Date() } })
    const someone = await person('Leader')
    await joinProjectAs(project.id, someone.id, role)
    expect(await ask(project.id, someone)).toEqual({ role: null, closed: true, from: 'project', admins: [] })
  })
})

describe('nothing new about a project they cannot see @A3 @SC-2490', () => {
  it('answers as for one that does not exist', async () => {
    const { project } = await withAdmin()
    const outsider = await person('Outsider')
    const refused = (p: Promise<unknown>) => p.then(() => null, (e: { statusCode: number; message: string }) => [e.statusCode, e.message])
    const missing = await refused(ask('no-such-project', outsider))
    expect(missing).toEqual([404, 'Project not found'])
    expect(await refused(ask(project.id, outsider))).toEqual(missing)
  })
})
