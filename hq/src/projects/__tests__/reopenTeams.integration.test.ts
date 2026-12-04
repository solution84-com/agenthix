/**
 * Reopen brings a project back into step with its teams (adr-0103; spaces spec S18), against the real test database.
 * A team's change while the project was closed leaves it as it was; Reopen then writes it through, as the change would
 * have in an open project: someone taken off the team leaves and cannot work there, someone added joins, and the
 * team's agents follow likewise.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prisma } from '../../test/db'
import { createAgent, createUser, ensureExecutionSite } from '../../test/factories'
import { as, setting, makeTeam, rowOf, agentRowOf } from '../../org/teams/__tests__/teamHarness'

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
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn(), emitTasksToHq: vi.fn() }))

import { addTeamToProject } from '../../org/teams/projectTeamActions'
import { updateTeam } from '../../org/teams/teamActions'
import { reopenProject } from '../closeProject'
import { projectStanding } from '../membership'

beforeEach(async () => {
  channel.isOnline.mockReset().mockReturnValue(false)
  await ensureExecutionSite({ siteId: 'site-1' })
})

/** A team with Dana and the Kernel agent in a project, closed by its column. */
async function closedWithTeam() {
  const { projectAdmin, orgAdmin, project } = await setting()
  const dana = await createUser()
  const kernel = await createAgent()
  const team = await makeTeam(orgAdmin, [dana], [kernel])
  await addTeamToProject({ projectId: project.id, teamId: team.id }, as(projectAdmin))
  await prisma.project.update({ where: { id: project.id }, data: { closedAt: new Date() } })
  return { projectAdmin, orgAdmin, project, team, dana, kernel }
}

describe("Reopen writes the team changes made while the project was closed through to it @SC-2316", () => {
  it('someone taken off the team while it was closed has no row and cannot work there after Reopen', async () => {
    const { projectAdmin, orgAdmin, project, team, dana } = await closedWithTeam()
    await updateTeam({ id: team.id, userIds: [] }, as(orgAdmin))
    expect(await rowOf(project.id, dana.id)).not.toBeNull()

    await expect(reopenProject({ projectId: project.id }, as(projectAdmin))).resolves.toEqual({ ok: true })
    expect(await rowOf(project.id, dana.id)).toBeNull()
    expect(await projectStanding(project.id, dana.id)).toBe('none')
  })

  it('someone added to the team while it was closed joins it on Reopen', async () => {
    const { projectAdmin, orgAdmin, project, team, dana } = await closedWithTeam()
    const sam = await createUser()
    await updateTeam({ id: team.id, userIds: [dana.id, sam.id] }, as(orgAdmin))
    expect(await rowOf(project.id, sam.id)).toBeNull()

    await reopenProject({ projectId: project.id }, as(projectAdmin))
    expect(await rowOf(project.id, sam.id)).toEqual({ role: 'MEMBER', direct: false, ownRole: null })
    expect(await projectStanding(project.id, sam.id)).toBe('works')
  })

  it("the team's agents follow: one taken off leaves, one added joins", async () => {
    const { projectAdmin, orgAdmin, project, team, kernel } = await closedWithTeam()
    const scout = await createAgent()
    await updateTeam({ id: team.id, agentIds: [scout.id] }, as(orgAdmin))
    expect(await agentRowOf(project.id, kernel.id)).not.toBeNull()

    await reopenProject({ projectId: project.id }, as(projectAdmin))
    expect(await agentRowOf(project.id, kernel.id)).toBeNull()
    expect(await agentRowOf(project.id, scout.id)).toEqual({ direct: false })
  })

  it('leaves people who are members in their own right as they are', async () => {
    const { projectAdmin, orgAdmin, project, team } = await closedWithTeam()
    await updateTeam({ id: team.id, userIds: [] }, as(orgAdmin))
    await reopenProject({ projectId: project.id }, as(projectAdmin))
    expect(await rowOf(project.id, projectAdmin.id)).toMatchObject({ role: 'ADMIN' })
    expect(await rowOf(project.id, orgAdmin.id)).toMatchObject({ role: 'MEMBER' })
  })
})
