/**
 * The agent and MCP tool `create_project` goes through the space's gate (spaces spec S7, S9, S26a; SR7's create
 * half), as its callers see it through hq's MCP server, against the real test database. With a person behind the
 * call it takes an optional space, General when none is named, and only that space's admins create there: a General
 * member, a guest in one of its projects, someone in nothing there and an org admin who is not its admin are refused,
 * with who to ask; its admin creates one and becomes its first admin. A person's own space is refused as a missing one.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { prisma } from '../../../test/db'
import {
  createProject as seedProject, createTeamSpace, createUserWithRole, ensureExecutionSite, joinProjectAs, joinSpaceAs,
} from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../../test/db')
  const { HttpError } = await vi.importActual<typeof import('wasp/server')>('wasp/server')
  return { prisma, HttpError, Prisma: (await import('@prisma/client')).Prisma }
})
vi.mock('../../dashboard/debouncedPush', () => import('../../../test/fakes/debouncedPush'))
vi.mock('../../dashboard/activity', () => import('../../../test/fakes/activity'))
vi.mock('../../../agents/TaskRunner', () => import('../../../test/fakes/TaskRunner'))
vi.mock('../../../sessions/siteRuntimeStore', () => import('../../../test/fakes/siteRuntimeStore'))
vi.mock('../../../agents/dispatchService', () => import('../../../test/fakes/dispatchService'))
// A new project's files are seeded on its site; the site answers as one would.
vi.mock('../../../sites/channel', async () => {
  const { ChannelRequestFailed } = await import('../../../sites/channel/pendingRequests')
  return { siteChannelRegistry: { request: vi.fn(async () => ({})), isOnline: () => true }, ChannelRequestFailed }
})

import { createMcpServer } from '../../mcp/mcpServer'
import { GENERAL_SPACE_KEY, GENERAL_SPACE_NAME, ensurePersonSpace } from '../../../spaces/defaultSpaces'
import { chatCtx, chatSession, connCtx } from './controlPlaneFixtures'
import type { CallerContext } from '../types'

const saved = process.env.HQ_STORAGE_ROOT
let storageRoot: string
beforeAll(async () => {
  storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'create-project-gate-'))
  process.env.HQ_STORAGE_ROOT = storageRoot
})
afterAll(async () => {
  if (saved === undefined) delete process.env.HQ_STORAGE_ROOT
  else process.env.HQ_STORAGE_ROOT = saved
  await fs.rm(storageRoot, { recursive: true, force: true })
})

type ToolResult = { content: Array<{ type: string; text: string }>; isError?: boolean }
async function callTool(caller: CallerContext, args: Record<string, unknown>): Promise<ToolResult> {
  // The SDK keeps its registered tools on a field it does not type.
  const tool = (createMcpServer({ caller }) as unknown as { _registeredTools: Record<string, { handler: (a: unknown) => Promise<ToolResult> }> })._registeredTools.create_project
  return tool.handler(args)
}

const made = (name: string) => prisma.project.findMany({ where: { name }, select: { id: true, spaceId: true } })

/**
 * General, made before the org admin exists so they are not appointed its admin (S9), with Sam as its one admin and
 * a member; Finance beside it with Priya as its admin. A guest is in one General project only; a neither is in
 * nothing.
 */
async function org() {
  const [sam, member, guest, neither, priya] = await Promise.all([
    createUserWithRole('MEMBER', { displayName: 'Sam' }), createUserWithRole('MEMBER'), createUserWithRole('MEMBER'),
    createUserWithRole('MEMBER'), createUserWithRole('MEMBER', { displayName: 'Priya' }),
  ])
  const general = await createTeamSpace({ name: GENERAL_SPACE_NAME, key: GENERAL_SPACE_KEY })
  await joinSpaceAs(general.id, sam.id, 'ADMIN')
  await joinSpaceAs(general.id, member.id, 'MEMBER')
  const ledger = await seedProject({ name: 'Ledger', accessLevel: 'PRIVATE', spaceId: general.id })
  await joinProjectAs(ledger.id, guest.id, 'ADMIN')
  const finance = await createTeamSpace({ name: 'Finance', key: 'finance' })
  await joinSpaceAs(finance.id, priya.id, 'ADMIN')
  const orgAdmin = await createUserWithRole('ADMIN')
  return { general, finance, sam, member, guest, neither, priya, orgAdmin }
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  await ensureExecutionSite()
})

describe('create_project through MCP, with no space named: General, its admins only (S7, S9) @SR7 @SC-2309 @SC-2307', () => {
  it("refuses a General member, a guest, someone in nothing and an org admin who isn't its admin, naming who to ask", async () => {
    const w = await org()
    for (const [who, role] of [[w.member, 'MEMBER'], [w.guest, 'MEMBER'], [w.neither, 'MEMBER'], [w.orgAdmin, 'ADMIN']] as const) {
      const r = await callTool(connCtx(who.id, { role }), { name: 'Refused' })
      expect(r.isError).toBe(true)
      expect(r.content[0].text).toBe("Only General's admins create its projects. Ask Sam. Nothing was changed.")
    }
    expect(await made('Refused')).toEqual([])
  })

  it("lets General's admin create one there, through their connection and their own chat, as its first admin", async () => {
    const w = await org()
    const r = await callTool(connCtx(w.sam.id), { name: 'By connection' })
    expect(r.isError).toBeFalsy()
    await chatSession(w.sam.id)
    expect((await callTool(chatCtx(w.sam.id), { name: 'By chat' })).isError).toBeFalsy()
    for (const name of ['By connection', 'By chat']) {
      const [project] = await made(name)
      expect(project.spaceId).toBe(w.general.id)
      expect(await prisma.projectMember.findMany({ where: { projectId: project.id }, select: { userId: true, role: true } }))
        .toEqual([{ userId: w.sam.id, role: 'ADMIN' }])
    }
  })

  it("refuses a member's own chat as it refuses their connection", async () => {
    const w = await org()
    await chatSession(w.member.id)
    const r = await callTool(chatCtx(w.member.id), { name: 'Refused' })
    expect(r.content[0].text).toMatch(/^Only General's admins create its projects/)
    expect(await made('Refused')).toEqual([])
  })

  it('an org admin appointed General\'s admin creates there like anyone appointed', async () => {
    const w = await org()
    await joinSpaceAs(w.general.id, w.orgAdmin.id, 'ADMIN')
    expect((await callTool(connCtx(w.orgAdmin.id, { role: 'ADMIN' }), { name: 'Appointed' })).isError).toBeFalsy()
    expect(await made('Appointed')).toEqual([{ id: expect.any(String), spaceId: w.general.id }])
  })
})

describe('create_project through MCP, naming a team space @SC-2309 @SC-2307', () => {
  it("lets that space's admin create there, and refuses General's admin and an org admin there", async () => {
    const w = await org()
    expect((await callTool(connCtx(w.priya.id), { name: 'Close the books', spaceId: w.finance.id })).isError).toBeFalsy()
    expect(await made('Close the books')).toEqual([{ id: expect.any(String), spaceId: w.finance.id }])
    for (const [who, role] of [[w.sam, 'MEMBER'], [w.orgAdmin, 'ADMIN']] as const) {
      const r = await callTool(connCtx(who.id, { role }), { name: 'Refused', spaceId: w.finance.id })
      expect(r.content[0].text).toBe("Only Finance's admins create its projects. Ask Priya. Nothing was changed.")
    }
    expect(await made('Refused')).toEqual([])
  })

  it("refuses a person's own space and a missing one alike, changing nothing", async () => {
    const w = await org()
    const own = await ensurePersonSpace(w.sam.id)
    for (const spaceId of [own, 'no-such-space']) {
      const r = await callTool(connCtx(w.sam.id), { name: 'Refused', spaceId })
      expect(r.isError).toBe(true)
      expect(r.content[0].text).toBe('That space does not exist. Choose a space for the project. Nothing was changed.')
    }
    expect(await made('Refused')).toEqual([])
  })

  it("starts the project on the space's default site", async () => {
    const w = await org()
    const other = await prisma.executionSite.create({
      data: { siteId: 'finance-site', label: 'Finance site', status: 'ONLINE', credentialHash: 'e'.repeat(64), isDefault: false },
    })
    await prisma.space.update({ where: { id: w.finance.id }, data: { defaultSiteId: other.id } })
    expect((await callTool(connCtx(w.priya.id), { name: 'On its site', spaceId: w.finance.id })).isError).toBeFalsy()
    expect((await prisma.project.findFirstOrThrow({ where: { name: 'On its site' } })).executionSiteId).toBe(other.id)
  })
})

describe('create_project through MCP: who may find the project it makes (owner\'s walk, 4 Dec) @SC-2322', () => {
  const accessOf = async (name: string) => (await prisma.project.findFirstOrThrow({ where: { name }, select: { accessLevel: true } })).accessLevel

  it('starts Private when no access is named, with the creator as its one member and admin', async () => {
    const w = await org()
    expect((await callTool(connCtx(w.sam.id), { name: 'Quiet' })).isError).toBeFalsy()
    expect(await accessOf('Quiet')).toBe('PRIVATE')
    const [project] = await made('Quiet')
    expect(await prisma.projectMember.findMany({ where: { projectId: project.id }, select: { userId: true, role: true } }))
      .toEqual([{ userId: w.sam.id, role: 'ADMIN' }])
  })

  it.each(['PRIVATE', 'SPACE', 'OPEN'] as const)('gives %s when asked for it', async (level) => {
    const w = await org()
    expect((await callTool(connCtx(w.sam.id), { name: `Asked ${level}`, access: level })).isError).toBeFalsy()
    expect(await accessOf(`Asked ${level}`)).toBe(level)
  })

  it('refuses an access it does not know, changing nothing', async () => {
    const w = await org()
    const r = await callTool(connCtx(w.sam.id), { name: 'Odd', access: 'EVERYONE' })
    expect(r.isError).toBe(true)
    expect(await made('Odd')).toEqual([])
  })
})
