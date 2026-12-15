/**
 * How many people another choice of who can see a project's tasks changes (access.md A6a), against the real test
 * database: people not added to it, who have not left; its admins' alone to ask.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUser } from '../../test/factories'
import { makeTask } from './projectsHarness'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { getProjectAccessPreview } from '../accessPreview'

const as = (user: { id: string }) => ({ user }) as any

/** A private project with an admin, a member and a Viewer, in a space with the member and two more; two outside it; one who left. */
async function world() {
  const [admin, member, viewer, inSpace1, inSpace2, outside1] = await Promise.all(Array.from({ length: 6 }, () => createUser()))
  const left = await createUser()
  await prisma.user.update({ where: { id: left.id }, data: { deactivatedAt: new Date() } })
  const project = await createProject({ accessLevel: 'PRIVATE' })
  for (const [user, role] of [[admin, 'ADMIN'], [member, 'MEMBER'], [viewer, 'VIEWER']] as const) {
    await prisma.projectMember.create({ data: { projectId: project.id, userId: user.id, role } })
  }
  for (const user of [member, inSpace1, inSpace2, left]) await prisma.spaceMember.create({ data: { spaceId: project.spaceId, userId: user.id, role: 'MEMBER' } })
  await makeTask(project.id, { onBehalfOfUserId: member.id })
  await makeTask(project.id, { onBehalfOfUserId: member.id, archived: true })
  return { project, admin, member, viewer, inSpace1, outside1 }
}
type World = Awaited<ReturnType<typeof world>>
const ask = (w: World, accessLevel: string, who: { id: string } = w.admin) => getProjectAccessPreview({ projectId: w.project.id, accessLevel } as any, as(who))
const set = (w: World, accessLevel: 'OPEN' | 'SPACE' | 'PRIVATE') => prisma.project.update({ where: { id: w.project.id }, data: { accessLevel } })

let w: World
let everyone: number
beforeEach(async () => {
  w = await world()
  // Everyone active but the project's three.
  everyone = (await prisma.user.count({ where: { deactivatedAt: null } })) - 3
})

describe('who a wider or narrower choice changes @SC-2406', () => {
  it('counts who starts to see its tasks: its space, the organisation, or only those beyond its space', async () => {
    expect(await ask(w, 'SPACE')).toEqual({ gain: 2, lose: 0, tasks: 1 })
    expect(await ask(w, 'OPEN')).toEqual({ gain: everyone, lose: 0, tasks: 1 })
    await set(w, 'SPACE')
    expect(await ask(w, 'OPEN')).toEqual({ gain: everyone - 2, lose: 0, tasks: 1 })
  })

  it('counts who stops, and nobody for the choice it has', async () => {
    await set(w, 'OPEN')
    expect(await ask(w, 'SPACE')).toEqual({ gain: 0, lose: everyone - 2, tasks: 1 })
    expect(await ask(w, 'PRIVATE')).toEqual({ gain: 0, lose: everyone, tasks: 1 })
    expect(await ask(w, 'OPEN')).toEqual({ gain: 0, lose: 0, tasks: 1 })
  })

  it('is refused to everyone but its admins, and in a closed project', async () => {
    await set(w, 'OPEN')
    for (const who of [w.member, w.viewer, w.inSpace1, w.outside1]) await expect(ask(w, 'PRIVATE', who)).rejects.toMatchObject({ statusCode: 403 })
    await prisma.project.update({ where: { id: w.project.id }, data: { closedAt: new Date() } })
    await expect(ask(w, 'PRIVATE')).rejects.toMatchObject({ statusCode: 403 })
  })

  it('refuses a level there is none of', async () => {
    await expect(ask(w, 'toString')).rejects.toMatchObject({ statusCode: 400 })
  })
})
