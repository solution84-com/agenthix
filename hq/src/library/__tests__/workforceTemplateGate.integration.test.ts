/**
 * A workforce template's projects go in the team space the person chose, General when none is named, so applying one
 * that makes projects goes through that space's gate (spaces spec S7, S9, S26a; SR7's create half), against the real
 * test database. Applying stays an org admin's act; of org admins, only one who is the chosen space's admin applies a
 * template that makes projects, and a refusal makes nothing at all: no agent, team, skill or project. A template that
 * makes no project is not a project's creation, so it is not gated.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createTeamSpace, createTestTask, createProject, createUserWithRole, ensureExecutionSite, joinSpaceAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../test/db')
  const { HttpError } = await vi.importActual<any>('wasp/server')
  return { prisma, HttpError }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../server/dashboard/activity', () => import('../../test/fakes/activity'))
vi.mock('../../sessions/siteRuntimeStore', () => import('../../test/fakes/siteRuntimeStore'))
// A project's first files are written on its site; the site is not under test here.
const site = vi.hoisted(() => ({ seedFilesOnSite: vi.fn(), ensureDirOnSite: vi.fn() }))
vi.mock('../../storage/locationFileStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../storage/locationFileStore')>()),
  ...site,
}))

import { applyWorkforceTemplate, confirmWorkforceTemplate } from '../actions'
import { getTeamTemplate } from '../workforceTemplateService'
import { buildInitialSelections, type ApplicationSelections } from '../workforceTemplateTypes'
import { GENERAL_SPACE_KEY, GENERAL_SPACE_NAME, ensurePersonSpace } from '../../spaces/defaultSpaces'
import { seedTemplate, teamPackage } from '../../assets/templates/__tests__/templateFixtures'

const as = (user: { id: string }) => ({ user, entities: {} }) as any

const AGENTS = [{ handle: 'dev', skills: ['review'] }, { handle: 'qa' }]

async function seedTeam(withProject: boolean) {
  return seedTemplate(prisma, 'TEAM', 'crew', teamPackage('crew', {
    agents: AGENTS, shared: [{ name: 'review', version: '1.0.0' }], ...(withProject ? { project: {} } : {}),
  }), { source: 'BUILT_IN' })
}

async function allOf(): Promise<ApplicationSelections> {
  return buildInitialSelections((await getTeamTemplate('crew'))!.content, new Set())
}

/** What applying makes, counted: none of it after a refusal. */
const made = async () => ({
  agents: await prisma.agent.count(), teams: await prisma.team.count(), projects: await prisma.project.count({ where: { name: { not: 'Ledger' } } }),
  skills: await prisma.asset.count({ where: { kind: 'SKILL' } }),
})

/** General with Sam, an org admin, as its one admin and a member beside; then an org admin who is not its admin (S9). */
async function org() {
  const sam = await createUserWithRole('ADMIN', { displayName: 'Sam' })
  const member = await createUserWithRole('MEMBER')
  const general = await createTeamSpace({ name: GENERAL_SPACE_NAME, key: GENERAL_SPACE_KEY })
  await joinSpaceAs(general.id, sam.id, 'ADMIN')
  await joinSpaceAs(general.id, member.id, 'MEMBER')
  const orgAdmin = await createUserWithRole('ADMIN')
  return { general, sam, member, orgAdmin }
}

beforeEach(async () => {
  vi.clearAllMocks()
  site.seedFilesOnSite.mockResolvedValue({ written: [], skipped: [] })
  site.ensureDirOnSite.mockResolvedValue({ created: true })
  await ensureExecutionSite()
})

describe('applying a workforce template that makes projects: General\'s admins only (S7, S9) @SR7 @SC-2309', () => {
  it("lets an org admin who is General's admin apply it, its project in General with them as its admin", async () => {
    const w = await org()
    await seedTeam(true)
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf() }, as(w.sam))).resolves.toMatchObject({ projectCount: 1 })
    const project = await prisma.project.findFirstOrThrow()
    expect(project.spaceId).toBe(w.general.id)
    expect(await prisma.projectMember.findMany({ where: { projectId: project.id }, select: { userId: true, role: true } }))
      .toEqual([{ userId: w.sam.id, role: 'ADMIN' }])
  })

  it("refuses an org admin who isn't General's admin, naming who to ask, and makes nothing", async () => {
    const w = await org()
    await seedTeam(true)
    const before = await made()
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf() }, as(w.orgAdmin)))
      .rejects.toMatchObject({ statusCode: 403, message: "Only General's admins create its projects. Ask Sam. Nothing was changed." })
    expect(await made()).toEqual(before)
  })

  it('refuses a member, by their organisation role, and makes nothing', async () => {
    const w = await org()
    await seedTeam(true)
    const before = await made()
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf() }, as(w.member))).rejects.toMatchObject({ statusCode: 403 })
    expect(await made()).toEqual(before)
  })

  it("refuses confirming a proposal of one to an org admin who isn't General's admin, leaving it unconfirmed", async () => {
    const w = await org()
    await seedTeam(true)
    const ledger = await createProject({ name: 'Ledger', spaceId: w.general.id })
    const task = await createTestTask({ data: { title: 'Propose crew', projectId: ledger.id, number: 1, onBehalfOfUserId: w.sam.id, applicationData: { templateId: 'crew' } } as any })
    const before = await made()
    await expect(confirmWorkforceTemplate({ taskId: task.id, selections: await allOf() }, as(w.orgAdmin)))
      .rejects.toMatchObject({ statusCode: 403, message: expect.stringMatching(/^Only General's admins create its projects/) })
    expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).applicationData).toEqual({ templateId: 'crew' })
    expect(await made()).toEqual(before)
  })

  it('applies a template that makes no project for any org admin, since it creates no project', async () => {
    const w = await org()
    await seedTeam(false)
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf() }, as(w.orgAdmin)))
      .resolves.toMatchObject({ agentCount: 2, teamCount: 1, projectCount: 0 })
  })
})

/**
 * Finance with Dana, an org admin, as its one admin (and not General's), Sam as General's admin, and Lee, an org admin
 * who is in Finance only as a member.
 */
async function finance() {
  const w = await org()
  const dana = await createUserWithRole('ADMIN', { displayName: 'Dana' })
  const lee = await createUserWithRole('ADMIN', { displayName: 'Lee' })
  const fin = await createTeamSpace({ name: 'Finance', key: 'finance' })
  await joinSpaceAs(fin.id, dana.id, 'ADMIN')
  await joinSpaceAs(fin.id, lee.id, 'MEMBER')
  return { ...w, fin, dana, lee }
}

describe('applying a workforce template into the space the person chose (owner\'s walk, 4 Dec) @SR7 @SC-2309 @SC-2323', () => {
  it("puts its projects in a space the person administers, though they aren't General's admin: Private, with them as its admin", async () => {
    const w = await finance()
    await seedTeam(true)
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf(), spaceId: w.fin.id }, as(w.dana)))
      .resolves.toMatchObject({ agentCount: 2, teamCount: 1, projectCount: 1 })
    const project = await prisma.project.findFirstOrThrow()
    expect(project.spaceId).toBe(w.fin.id)
    expect(project.accessLevel).toBe('PRIVATE')
    expect(await prisma.projectMember.findMany({ where: { projectId: project.id }, select: { userId: true, role: true } }))
      .toEqual([{ userId: w.dana.id, role: 'ADMIN' }])
  })

  it("puts its projects on the chosen space's default site, as New project does, and on hq's default when the space has none or it is revoked", async () => {
    const w = await finance()
    await seedTeam(true)
    const hqDefault = await ensureExecutionSite()
    const build = await prisma.executionSite.create({ data: { siteId: 'build-box', label: 'build-box', status: 'ONLINE', credentialHash: 'f'.repeat(64), isDefault: false } as any })
    await prisma.space.update({ where: { id: w.fin.id }, data: { defaultSiteId: build.id } })
    await applyWorkforceTemplate({ templateId: 'crew', selections: await allOf(), spaceId: w.fin.id }, as(w.dana))
    expect((await prisma.project.findFirstOrThrow()).executionSiteId).toBe(build.id)

    await prisma.executionSite.update({ where: { id: build.id }, data: { status: 'REVOKED' } })
    const again = buildInitialSelections((await getTeamTemplate('crew'))!.content, new Set(['dev', 'qa']))
    await applyWorkforceTemplate({ templateId: 'crew', selections: again, spaceId: w.fin.id }, as(w.dana))
    expect((await prisma.project.findFirstOrThrow({ orderBy: { createdAt: 'desc' } })).executionSiteId).toBe(hqDefault.id)
  })

  it("refuses a space the person is only a member of, naming its admins, and makes nothing: no agent, team, skill or project", async () => {
    const w = await finance()
    await seedTeam(true)
    const before = await made()
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf(), spaceId: w.fin.id }, as(w.lee)))
      .rejects.toMatchObject({ statusCode: 403, message: "Only Finance's admins create its projects. Ask Dana. Nothing was changed." })
    expect(await made()).toEqual(before)
  })

  it("refuses a space the person is not in at all, and makes nothing", async () => {
    const w = await finance()
    await seedTeam(true)
    const before = await made()
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf(), spaceId: w.fin.id }, as(w.orgAdmin)))
      .rejects.toMatchObject({ statusCode: 403, message: "Only Finance's admins create its projects. Ask Dana. Nothing was changed." })
    expect(await made()).toEqual(before)
  })

  it("refuses General's admin a space they don't administer, rather than putting the projects in General", async () => {
    const w = await finance()
    await seedTeam(true)
    const before = await made()
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf(), spaceId: w.fin.id }, as(w.sam)))
      .rejects.toMatchObject({ statusCode: 403 })
    expect(await made()).toEqual(before)
  })

  it("refuses the person's own space and another person's space alike, as a space that does not exist, and makes nothing", async () => {
    const w = await finance()
    await seedTeam(true)
    const before = await made()
    for (const spaceId of [await ensurePersonSpace(w.dana.id), await ensurePersonSpace(w.sam.id), 'no-such-space']) {
      await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf(), spaceId }, as(w.dana)))
        .rejects.toMatchObject({ statusCode: 400, message: 'That space does not exist. Choose a space for the project. Nothing was changed.' })
    }
    expect(await made()).toEqual(before)
  })

  it('refuses a space id that is not text, and makes nothing', async () => {
    const w = await finance()
    await seedTeam(true)
    const before = await made()
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf(), spaceId: 42 as any }, as(w.dana)))
      .rejects.toMatchObject({ statusCode: 400 })
    expect(await made()).toEqual(before)
  })

  it('refuses a person who administers no team space, with General\'s words, and makes nothing', async () => {
    const w = await finance()
    await seedTeam(true)
    const before = await made()
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf() }, as(w.lee)))
      .rejects.toMatchObject({ statusCode: 403, message: "Only General's admins create its projects. Ask Sam. Nothing was changed." })
    expect(await made()).toEqual(before)
  })

  it('applies a template that makes no project whatever space is named, since it creates no project', async () => {
    const w = await finance()
    await seedTeam(false)
    await expect(applyWorkforceTemplate({ templateId: 'crew', selections: await allOf(), spaceId: w.fin.id }, as(w.lee)))
      .resolves.toMatchObject({ agentCount: 2, teamCount: 1, projectCount: 0 })
  })

  it("confirms a proposal into the chosen space, setting it Done", async () => {
    const w = await finance()
    await seedTeam(true)
    const ledger = await createProject({ name: 'Ledger', spaceId: w.general.id })
    const task = await createTestTask({ data: { title: 'Propose crew', projectId: ledger.id, number: 1, onBehalfOfUserId: w.sam.id, applicationData: { templateId: 'crew' } } as any })
    await expect(confirmWorkforceTemplate({ taskId: task.id, selections: await allOf(), spaceId: w.fin.id }, as(w.dana)))
      .resolves.toMatchObject({ projectCount: 1 })
    expect((await prisma.project.findFirstOrThrow({ where: { name: { not: 'Ledger' } } })).spaceId).toBe(w.fin.id)
    expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).state).toBe('DONE')
  })

  it("refuses confirming into a space the person doesn't administer, leaving the proposal unconfirmed and nothing made", async () => {
    const w = await finance()
    await seedTeam(true)
    const ledger = await createProject({ name: 'Ledger', spaceId: w.general.id })
    const task = await createTestTask({ data: { title: 'Propose crew', projectId: ledger.id, number: 1, onBehalfOfUserId: w.sam.id, applicationData: { templateId: 'crew' } } as any })
    const before = await made()
    await expect(confirmWorkforceTemplate({ taskId: task.id, selections: await allOf(), spaceId: w.fin.id }, as(w.lee)))
      .rejects.toMatchObject({ statusCode: 403, message: expect.stringMatching(/^Only Finance's admins create its projects/) })
    expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).applicationData).toEqual({ templateId: 'crew' })
    expect(await made()).toEqual(before)
  })
})
