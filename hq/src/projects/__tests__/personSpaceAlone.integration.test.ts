/**
 * A person space is its person's alone (spaces spec S2, S13; SR4), against the real test DB. An org admin lists,
 * opens and searches: no person space, project or count of another person appears, even when a project there holds
 * an open level. The spaces lists themselves are tested with the operations that build them; these are the project
 * reads an org admin has today. Find a project searches `getProjects`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createUserWithRole, createProject, ensureExecutionSite } from '../../test/factories'

const channel = vi.hoisted(() => ({ isOnline: vi.fn(), request: vi.fn() }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: channel }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { getProjects, getProject, getProjectByKey } from '../queries'
import { getProjectCards } from '../projectCardQueries'
import { getProjectPreview, getProjectPanelRows } from '../projectPreview'
import { getOrgAdminProjectFacts, getProjectFacts } from '../orgAdminFacts'
import { joinProject } from '../memberActions'
import { getOrgPerson } from '../../settings/orgPeopleQueries'

const as = (user: { id: string }) => ({ user, entities: { Project: prisma.project } }) as any

beforeEach(async () => {
  channel.isOnline.mockReset().mockReturnValue(false)
  await ensureExecutionSite()
})

/** Dana's space: Personal, and two personal projects, one holding each open level as if it had been set. */
async function danasSpace() {
  const [dana, orgAdmin] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('ADMIN')])
  const personal = await createProject({ name: 'Dana personal', personalOwnerId: dana.id, personalSpace: true })
  const talk = await createProject({ name: 'Dana conference talk', personalOwnerId: dana.id, accessLevel: 'OPEN' })
  const notes = await createProject({ name: 'Dana notes', personalOwnerId: dana.id, accessLevel: 'SPACE' })
  const projects = [personal, talk, notes]
  await prisma.projectMember.createMany({ data: projects.map(p => ({ projectId: p.id, userId: dana.id, role: 'ADMIN' as const })) })
  const space = await prisma.space.findUniqueOrThrow({ where: { personOwnerId: dana.id } })
  return { dana, orgAdmin, space, projects }
}

function namesNone(answer: unknown, space: { id: string; key: string }, projects: Array<{ id: string; key: string; name: string }>) {
  const text = JSON.stringify(answer)
  for (const p of projects) for (const v of [p.id, p.key, p.name]) expect(text).not.toContain(v)
  expect(text).not.toContain(space.id)
  expect(text).not.toContain(space.key)
}

describe('a person space is its person\'s alone (S2) @SR4 @SC-2297', () => {
  it('an org admin lists and searches: no project of the person\'s space, and no count of it', async () => {
    const { dana, orgAdmin, space, projects } = await danasSpace()
    namesNone(await getProjects(undefined, as(orgAdmin)), space, projects)
    namesNone(await getProjectCards(undefined, as(orgAdmin)), space, projects)
    namesNone(await getOrgAdminProjectFacts(undefined, as(orgAdmin)), space, projects)
    const person = await getOrgPerson({ userId: dana.id }, as(orgAdmin))
    namesNone(person, space, projects)
    expect(person.privateProjectCount).toBe(0)
    expect(person.projectCount).toBe(0)
  })

  it('an org admin opens one by id or key: each answers as a missing project', async () => {
    const { orgAdmin, projects } = await danasSpace()
    for (const p of projects) {
      await expect(getProject({ projectId: p.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
      await expect(getProjectByKey({ key: p.key }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
      await expect(getProjectPreview({ key: p.key }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
      await expect(getProjectPanelRows({ projectId: p.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
      await expect(getProjectFacts({ key: p.key }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
      await expect(joinProject({ projectId: p.id }, as(orgAdmin))).rejects.toMatchObject({ statusCode: 404 })
    }
  })

  it('its person still lists every one of them', async () => {
    const { dana, projects } = await danasSpace()
    const listed = (await getProjects(undefined, as(dana))).map(p => p.id)
    for (const p of projects) expect(listed).toContain(p.id)
  })
})
