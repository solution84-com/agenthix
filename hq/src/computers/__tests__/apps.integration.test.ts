/** An app on a Computer: offered by the agent that runs it, opened by the project's people alone. Against Postgres. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appHolder, COMPUTER_METHODS } from '@agenthix/core'
import { prisma } from '../../test/db'
import { createProject, createSession, createUserWithRole, joinProjectAs } from '../../test/factories'

const { asked, issued, site } = vi.hoisted(() => ({ asked: vi.fn(), issued: vi.fn(), site: { now: null as unknown } }))
vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: { request: asked } }))
vi.mock('../../relays', async original => ({
  ...await original<object>(), livePreviewsHaveAnAddress: () => true, appAddress: (id: string) => `https://p-${id}.preview.example.com`,
  siteAndRelay: async () => site.now, appTickets: { issue: issued },
}))

import { certificateAskDeps } from '../../relays/previewCertificateAskDeps'
import { offerApp } from '../apps'
import { openComputerApp } from '../operations'
import { joinComputer } from '../uses'

async function running() {
  const [person, member, outsider, viewer] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
  const project = await createProject({ name: 'Shop', accessLevel: 'PRIVATE' })
  for (const one of [person, member]) await joinProjectAs(project.id, one.id)
  await joinProjectAs(project.id, viewer.id, 'VIEWER')
  const session = await createSession({ userId: person.id })
  const computer = await prisma.computer.create({ data: { projectId: project.id, executionSiteId: project.executionSiteId!, askedForUserId: person.id, state: 'RUNNING', startedAt: new Date(), lastUsedAt: new Date(0) } })
  const at = { sessionId: session.id, agentId: session.agentId, person: person.id, projectId: project.id, may: { state: 'always' as const, approvedAt: null } }
  await joinComputer(computer, at)
  return { person, member, outsider, viewer, project, computer, at }
}
const appOf = (computerId: string) => prisma.computerApp.findFirstOrThrow({ where: { computerId } })
const as = (user: { id: string }) => ({ user })

beforeEach(async () => {
  asked.mockReset().mockResolvedValue({ ticket: 'the-sites-own' })
  issued.mockReset().mockResolvedValue({ token: 'signed', jti: 'j', expiresAt: 1 })
  site.now = { siteId: 'site', label: 'Office', relayId: 'relay', relayConnected: true }
  await prisma.org.create({ data: { name: 'Org', computersOn: true } })
})

describe('an app on a Computer @SC-2651', () => {
  it('has one address for its port, however often it is offered', async () => {
    const { at, computer, project } = await running()
    const { page } = await offerApp(at, '3000')
    expect(page).toContain(`/projects/${project.key}?tool=computers`)
    const { id } = await appOf(computer.id)
    await offerApp(at, '3000')
    expect(await prisma.computerApp.findMany()).toMatchObject([{ id, port: 3000 }])
    expect(await certificateAskDeps.appExists(id)).toBe(true)
    expect(await certificateAskDeps.appExists('another')).toBe(false)
  })

  it('is refused for what is no port, and by an agent with no Computer', async () => {
    const { at } = await running()
    for (const port of ['0', '70000', 'web', '3000.5', '']) await expect(offerApp(at, port)).rejects.toThrow(/number/)
    const other = await createSession({ userId: at.person })
    await expect(offerApp({ ...at, sessionId: other.id }, '3000')).rejects.toThrow(/no Computer/)
  })

  it('is opened by a member with a ticket for them, that app and that Computer', async () => {
    const { at, member, computer, project } = await running()
    await offerApp(at, '3000')
    const { id } = await appOf(computer.id)
    expect(await openComputerApp({ appId: id }, as(member))).toMatchObject({ ticket: 'signed', target: 'tab', origin: `https://p-${id}.preview.example.com` })
    expect(asked).toHaveBeenCalledWith('site', COMPUTER_METHODS.openApp, { computerId: computer.id, appId: id, port: 3000, personId: member.id }, expect.any(Number))
    expect(issued).toHaveBeenCalledWith(expect.objectContaining({ person: member.id, appId: id, livePreviewId: appHolder(computer.id), workspaceId: project.id, siteTicket: 'the-sites-own' }))
    expect((await prisma.computer.findUniqueOrThrow({ where: { id: computer.id } })).lastUsedAt!.getTime()).toBeGreaterThan(0)
  })

  it('is not opened by a Viewer or someone outside the project, nor asked about', async () => {
    const { at, outsider, viewer, computer } = await running()
    await offerApp(at, '3000')
    for (const one of [outsider, viewer]) await expect(openComputerApp({ appId: (await appOf(computer.id)).id }, as(one))).rejects.toThrow()
    expect(asked).not.toHaveBeenCalled()
  })

  it('says what stands in the way, and signs nothing', async () => {
    const { at, member, computer } = await running()
    await offerApp(at, '3000')
    const opening = async () => openComputerApp({ appId: (await appOf(computer.id)).id }, as(member))
    asked.mockResolvedValueOnce({ refused: 'not-answering' })
    await expect(opening()).rejects.toThrow(/Nothing answers on port 3000/)
    asked.mockRejectedValueOnce(new Error('timeout'))
    await expect(opening()).rejects.toThrow(/Office did not answer/)
    site.now = { siteId: 'site', label: 'Office', relayId: 'relay', relayConnected: false }
    await expect(opening()).rejects.toThrow(/relay/)
    await prisma.computer.update({ where: { id: computer.id }, data: { state: 'ENDING' } })
    await expect(opening()).rejects.toThrow(/has been released/)
    expect(issued).not.toHaveBeenCalled()
  })
})
