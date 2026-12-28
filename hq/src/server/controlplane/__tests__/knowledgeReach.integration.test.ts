/**
 * What a run's knowledge call reaches, against real projects (agent knowledge spec, part 4, *Who reaches what*; @SC-1408):
 * a shared project's own storage, a person's own space, another personal project's own storage, and nothing for a
 * project that is gone. Built from the run's capability alone.
 */
import { describe, it, expect, vi } from 'vitest'
import type { CapabilityClaims } from '@agenthix/core'
import { createProject, createUser } from '../../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { connectionReach, runPlaces, runReach } from '../knowledgeReach'
import { projectsVisibleToRun } from '../runProjectScope'
import { connCtx, seedWorld, setProjectRole } from './controlPlaneFixtures'
import type { ConnectionGrant } from '../types'

const claims = (over: Partial<CapabilityClaims>): CapabilityClaims => ({
  tokenType: 'capability', userId: 'u', runner: { kind: 'person', userId: 'u' }, startedBy: 'person', agentId: 'a', sessionId: 's',
  projectId: null, workspaceId: null, taskId: null, role: null, siteId: 'site-1',
  permissions: { bypassed: false, allowedTools: [], allowedBashPatterns: [], neverTools: [] }, ...over,
})

describe("a run's reach against real projects @SC-1408", () => {
  it("a shared project's run reaches the project's own storage under its slug", async () => {
    const shop = await createProject({ name: 'Shop', slug: 'shop' })
    expect(await runPlaces(claims({ projectId: shop.id }))).toEqual([{ level: 'shop', owner: { ownerType: 'project', ownerId: shop.id } }])
  })

  it("a run in a person's own space reaches their own storage, as personal", async () => {
    const me = await createUser()
    const space = await createProject({ name: 'Your space', personalOwnerId: me.id, personalSpace: true })
    expect(await runPlaces(claims({ projectId: space.id, userId: me.id }))).toEqual([{ level: 'personal', owner: { ownerType: 'user', ownerId: me.id } }])
  })

  it("a chat outside any project reaches the runner's own space, and a task's run with no project reaches nothing", async () => {
    const me = await createUser()
    expect(await runPlaces(claims({ runner: { kind: 'person', userId: me.id } }))).toEqual([{ level: 'personal', owner: { ownerType: 'user', ownerId: me.id } }])
    expect(await runPlaces(claims({ taskId: 't1', runner: { kind: 'person', userId: me.id } }))).toEqual([])
  })

  it("another personal project (not the space) reaches its own storage under its slug, never the person's space", async () => {
    const owner = await createUser()
    const side = await createProject({ name: 'Side', slug: 'side', personalOwnerId: owner.id, personalSpace: false })
    expect(await runPlaces(claims({ projectId: side.id }))).toEqual([{ level: 'side', owner: { ownerType: 'project', ownerId: side.id } }])
  })

  it("a run's whole reach is its one real place, its person and agent, and may change only with a write tool", async () => {
    const shop = await createProject({ name: 'Shop', slug: 'shop' })
    const reach = await runReach(claims({ projectId: shop.id, agentId: 'agent-7' }), 'u1', 'run-1')
    expect(reach).toMatchObject({
      places: [{ level: 'shop', owner: { ownerType: 'project', ownerId: shop.id } }],
      userId: 'u1', agent: { agentId: 'agent-7', runId: 'run-1' }, callerKey: 'run-1', mayChange: false,
    })
    const writes = { bypassed: true, allowedTools: [], allowedBashPatterns: [], neverTools: [] }
    expect((await runReach(claims({ projectId: shop.id, permissions: writes }), 'u1', 'run-2')).mayChange).toBe(true)
  })

  it('a project that is gone reaches no place', async () => {
    expect(await runPlaces(claims({ projectId: '00000000-0000-4000-8000-000000000000' }))).toEqual([])
  })
})

describe("a connection's reach is its person's projects, of those it is limited to", () => {
  const reachOf = async (userId: string, over: Partial<ConnectionGrant> = {}, named: string | null = null) => {
    const ctx = connCtx(userId, over)
    if (ctx.kind !== 'connection') throw new Error('not a connection')
    return connectionReach(ctx.connection, await projectsVisibleToRun(ctx, 'read_knowledge'), named)
  }

  it('reaches a project its person works in, and not one they are not in', async () => {
    const w = await seedWorld()
    const other = await createProject({ name: 'Other', slug: 'other' })
    const ids = (await reachOf(w.member.id)).places.map(p => p.owner.ownerId)
    expect(ids).toContain(w.project.id)
    expect(ids).not.toContain(other.id)
    expect((await reachOf(w.outsider.id)).places.map(p => p.owner.ownerId)).not.toContain(w.project.id)
  })

  it('reaches nothing outside its project list, nor a level named that it does not hold', async () => {
    const w = await seedWorld()
    expect((await reachOf(w.member.id, { projectIds: [] })).places).toEqual([])
    const other = await createProject({ name: 'Other', slug: 'other' })
    expect((await reachOf(w.member.id, {}, 'other')).places.map(p => p.owner.ownerId)).not.toContain(other.id)
  })

  it("holds no project whose work its person no longer sees", async () => {
    const w = await seedWorld()
    await setProjectRole(w.project.id, w.member.id, 'VIEWER')
    expect((await reachOf(w.member.id)).places.map(p => p.owner.ownerId)).not.toContain(w.project.id)
  })
})
