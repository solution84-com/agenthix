/**
 * The New project dialog's choices reach the project in the one write that makes it (spaces screens N14; spec S14,
 * S17): who can find it (private, open to the space, open to the organisation) and its optional dates. A project is
 * never made open and then narrowed, so nobody outside it can list it in between. A finish before the start, a
 * level that does not exist and a day that is not one are refused, and nothing is made. Leaving the level out keeps
 * the column's default, which the paths nobody chooses on (an agent's action, a template) rely on. A personal project
 * takes dates and stays private.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SITE_PROTOCOL_VERSION } from '@agenthix/core'
import { prisma } from '../../test/db'
import { createTeamSpace, createUserWithRole, ensureExecutionSite, joinSpaceAs } from '../../test/factories'

const files = vi.hoisted(() => ({ seedFilesOnSite: vi.fn(), ensureDirOnSite: vi.fn() }))
vi.mock('../../storage/locationFileStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../storage/locationFileStore')>()),
  ...files,
}))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))

import { createProject } from '../actions'
import { createPersonalProject } from '../personalProjectActions'

const as = (user: { id: string } | undefined) =>
  ({ user, entities: { Project: prisma.project, UserSettings: prisma.userSettings } }) as any

beforeEach(async () => {
  files.seedFilesOnSite.mockReset().mockResolvedValue({ written: [], skipped: [] })
  files.ensureDirOnSite.mockReset().mockResolvedValue({ created: true })
  await ensureExecutionSite({ siteId: 's1', protocolVersion: SITE_PROTOCOL_VERSION })
})

async function financeAdmin() {
  const sam = await createUserWithRole('MEMBER', { displayName: 'Sam' })
  const space = await createTeamSpace({ name: 'Finance', key: `finance-${Math.random().toString(36).slice(2, 8)}` })
  await joinSpaceAs(space.id, sam.id, 'ADMIN')
  return { sam, space }
}

const stored = (id: string) => prisma.project.findUniqueOrThrow({ where: { id }, select: { accessLevel: true, startsOn: true, finishesOn: true } })

describe('New project: who can find it and its dates, in the one write (N14, S14, S17) @SC-2311 @SC-2308', () => {
  it.each(['PRIVATE', 'SPACE', 'OPEN'] as const)('makes it %s from the start', async (accessLevel) => {
    const { sam, space } = await financeAdmin()
    const made = await createProject({ spaceId: space.id, name: `Audit ${accessLevel}`, siteId: 's1', accessLevel }, as(sam))
    expect((await stored(made.id)).accessLevel).toBe(accessLevel)
    // Nothing else wrote the level afterwards: the row was created with it.
    expect(await prisma.projectChange.count({ where: { projectId: made.id } })).toBe(0)
  })

  it('is private when no level is chosen, for the paths nobody chooses on', async () => {
    const { sam, space } = await financeAdmin()
    const made = await createProject({ spaceId: space.id, name: 'Operations', siteId: 's1' }, as(sam))
    expect((await stored(made.id)).accessLevel).toBe('PRIVATE')
  })

  it('stores a start and a finish as calendar days, either alone, or none for an ongoing project', async () => {
    const { sam, space } = await financeAdmin()
    const both = await createProject({ spaceId: space.id, name: '2027 audit', siteId: 's1', startsOn: '2027-02-01', finishesOn: '2027-05-31' }, as(sam))
    expect(await stored(both.id)).toMatchObject({ startsOn: new Date('2027-02-01T00:00:00Z'), finishesOn: new Date('2027-05-31T00:00:00Z') })
    const finishOnly = await createProject({ spaceId: space.id, name: 'Launch', siteId: 's1', finishesOn: '2027-01-15' }, as(sam))
    expect(await stored(finishOnly.id)).toMatchObject({ startsOn: null, finishesOn: new Date('2027-01-15T00:00:00Z') })
    const ongoing = await createProject({ spaceId: space.id, name: 'Operations', siteId: 's1', startsOn: null, finishesOn: null }, as(sam))
    expect(await stored(ongoing.id)).toMatchObject({ startsOn: null, finishesOn: null })
  })

  it('refuses a finish before the start, a level that is not one and a day that is not a day, making nothing', async () => {
    const { sam, space } = await financeAdmin()
    const before = await prisma.project.count()
    await expect(createProject({ spaceId: space.id, name: 'Audit', siteId: 's1', startsOn: '2027-05-01', finishesOn: '2027-02-01' }, as(sam)))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('is before the start') })
    await expect(createProject({ spaceId: space.id, name: 'Audit', siteId: 's1', accessLevel: 'EVERYONE' as never }, as(sam)))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('Nothing was changed') })
    await expect(createProject({ spaceId: space.id, name: 'Audit', siteId: 's1', startsOn: '2027-02-30' }, as(sam)))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('YYYY-MM-DD') })
    expect(await prisma.project.count()).toBe(before)
    expect(files.seedFilesOnSite).not.toHaveBeenCalled()
  })

  it("asks the space's gate before it reads the choices, so someone refused learns nothing from them", async () => {
    const { space } = await financeAdmin()
    const member = await createUserWithRole('MEMBER')
    await joinSpaceAs(space.id, member.id, 'MEMBER')
    await expect(createProject({ spaceId: space.id, name: 'Audit', siteId: 's1', startsOn: '2027-05-01', finishesOn: '2027-02-01' }, as(member)))
      .rejects.toMatchObject({ statusCode: 403 })
  })

  it('a personal project takes its dates and stays private, whatever level is sent', async () => {
    const dana = await createUserWithRole('MEMBER')
    const made = await createPersonalProject({ name: 'Conference talk', startsOn: '2027-03-01', finishesOn: '2027-03-20', accessLevel: 'OPEN' } as never, as(dana))
    expect(await stored(made.id)).toMatchObject({
      accessLevel: 'PRIVATE', startsOn: new Date('2027-03-01T00:00:00Z'), finishesOn: new Date('2027-03-20T00:00:00Z'),
    })
    await expect(createPersonalProject({ name: 'Backwards', startsOn: '2027-03-20', finishesOn: '2027-03-01' }, as(dana)))
      .rejects.toMatchObject({ statusCode: 400 })
  })
})

describe('New project takes only the fields it names', () => {
  it('refuses a posted personal owner with a clear 400, making nothing', async () => {
    const { sam, space } = await financeAdmin()
    const posted = { spaceId: space.id, name: 'Audit', siteId: 's1', personalOwnerId: sam.id } as Parameters<typeof createProject>[0]
    await expect(createProject(posted, as(sam))).rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/personal project/) })
    expect(await prisma.project.count({ where: { name: 'Audit' } })).toBe(0)
  })

  it('passes nothing else posted through to the project', async () => {
    const { sam, space } = await financeAdmin()
    const posted = { spaceId: space.id, name: 'Audit', siteId: 's1', defaultAgentId: 'not-an-agent' } as Parameters<typeof createProject>[0]
    const made = await createProject(posted, as(sam))
    expect((await prisma.project.findUniqueOrThrow({ where: { id: made.id } })).defaultAgentId).toBeNull()
  })
})
