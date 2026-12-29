/**
 * Where a turn acts (the unit's collaboration spec, section 3; adr-0208): the home for an asker who can act there,
 * otherwise the asker's own space. A member who cannot access the home never has work started there: the turn's
 * authority, the boundary of every operation it writes, and its scope in the control plane are all their own space.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const people = vi.hoisted(() => ({ here: new Set<string>(['sam', 'mia', 'leo']) }))
const standing = vi.hoisted(() => ({ of: new Map<string, 'works' | 'reads'>() }))
const home = vi.hoisted(() => ({ actsIn: async (_h: { home: string; projectId: string | null; openedById: string }, _p: string) => true }))

vi.mock('wasp/server', async importOriginal => ({
  ...(await importOriginal<typeof import('wasp/server')>()),
  prisma: {
    user: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (people.here.has(where.id) ? { deactivatedAt: null, settings: { role: 'MEMBER' } } : null)) },
    agent: { findUnique: vi.fn(async () => ({ id: 'kernel', approval: 'deferred', allowedTools: [], allowedBashPatterns: [] })) },
  },
}))
const permissionsAt = vi.hoisted(() => ({ boundaries: [] as unknown[] }))
vi.mock('../../../agents/overrides/agentOverrideService', () => ({
  runPermissions: vi.fn(async (_agent: unknown, boundary: unknown) => { permissionsAt.boundaries.push(boundary); return { approval: 'deferred', allowedTools: [], allowedBashPatterns: [] } }),
}))
vi.mock('../../../computers/settings', () => ({ withheldComputerTools: async () => [] }))
vi.mock('../../members/standing', () => ({ stillInConversation: async () => true }))
vi.mock('../../members/reading', async importOriginal => ({
  ...(await importOriginal<typeof import('../../members/reading')>()),
  actsInHome: (h: { home: string; projectId: string | null; openedById: string }, p: string) => home.actsIn(h, p),
}))
vi.mock('../../../projects/membership', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../projects/membership')>()),
  projectStanding: vi.fn(async (projectId: string, userId: string) => standing.of.get(`${projectId}:${userId}`) ?? 'none'),
}))

import type { ConversationHomeRef } from '../../contract'
import { asActedIn, turnPlaceFor, type TurnPlaceDeps } from '../turnPlace'
import { mintTurnCapability } from '../mintTurnCapability'
import { reachesOwnSpace, confinedProjectId } from '../../../server/controlplane/runPerson'
import { requireProjectEntitlement } from '../../../server/controlplane/authorize'
import { ControlPlaneError } from '../../../server/controlplane/types'

const storefrontConversation: ConversationHomeRef = { id: 'conv-1', home: 'PROJECT', projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'kernel' }
const samsSpace: ConversationHomeRef = { id: 'conv-2', home: 'PERSON', projectId: null, taskId: null, openedById: 'sam', agentId: 'kernel' }
/** Sam and Mia work in Storefront; Leo does not. In Sam's own space only Sam acts. */
const actsIn: TurnPlaceDeps['actsIn'] = async (h, person) => (h.home === 'PERSON' ? h.openedById === person : person !== 'leo')
const deps: TurnPlaceDeps = { actsIn, taskOwner: async () => ({ ownerType: 'project', ownerId: 'storefront', projectId: 'storefront' }) as never }

beforeEach(() => {
  home.actsIn = actsIn
  standing.of = new Map([['storefront:sam', 'works'], ['storefront:mia', 'works']])
  permissionsAt.boundaries = []
})

describe('the place a turn acts in @SC-2285', () => {
  it('is the home for an asker who can act there', async () => {
    expect(await turnPlaceFor(storefrontConversation, 'sam', deps)).toEqual({ home: 'PROJECT', boundary: { type: 'project', id: 'storefront' }, projectId: 'storefront', taskId: null })
    expect(await turnPlaceFor(samsSpace, 'sam', deps)).toEqual({ home: 'PERSON', boundary: { type: 'user', id: 'sam' }, projectId: null, taskId: null })
  })

  it("is the asker's own space where they cannot act in the home: never the home's project, never the opener's space", async () => {
    expect(await turnPlaceFor(storefrontConversation, 'leo', deps)).toEqual({ home: 'PERSON', boundary: { type: 'user', id: 'leo' }, projectId: null, taskId: null })
    expect(await turnPlaceFor(samsSpace, 'mia', deps)).toEqual({ home: 'PERSON', boundary: { type: 'user', id: 'mia' }, projectId: null, taskId: null })
  })

  it('is the home for a turn that answers no one, and in a task\'s conversation the task\'s place', async () => {
    expect((await turnPlaceFor(storefrontConversation, null, deps)).projectId).toBe('storefront')
    const task: ConversationHomeRef = { ...storefrontConversation, home: 'TASK', taskId: 't1' }
    expect(await turnPlaceFor(task, 'leo', deps)).toMatchObject({ home: 'TASK', projectId: 'storefront', taskId: 't1' })
  })

  it('is the home for everyone with the flag off, where every asker acts in it', async () => {
    const off: TurnPlaceDeps = { ...deps, actsIn: async () => true }
    expect((await turnPlaceFor(storefrontConversation, 'leo', off)).projectId).toBe('storefront')
    expect((await turnPlaceFor(samsSpace, 'mia', off)).boundary).toEqual({ type: 'user', id: 'sam' })
  })
})

describe('a member who cannot access the home never has work started there', () => {
  it("mints Leo's turn in his own space, with the agent's permissions there", async () => {
    const capability = await mintTurnCapability({ conversation: storefrontConversation, turnId: 't-1', agentId: 'kernel', actingUserId: 'leo' })
    expect(capability).toMatchObject({ home: 'PERSON', projectId: null, taskId: null, actingUserId: 'leo' })
    expect(permissionsAt.boundaries).toEqual([{ type: 'user', id: 'leo' }])
  })

  it("holds Leo's turn to his own reach in the control plane: Storefront is refused at the check, as anywhere he is not a member", async () => {
    const turn = await mintTurnCapability({ conversation: storefrontConversation, turnId: 't-1', agentId: 'kernel', actingUserId: 'leo' })
    const ctx = { kind: 'turn' as const, turn }
    expect(reachesOwnSpace(ctx)).toBe(true)
    expect(confinedProjectId(ctx)).toBeNull()
    const err = await requireProjectEntitlement(ctx, 'storefront', 'update_task', 'work').then(() => null, (e: unknown) => e)
    expect(err).toBeInstanceOf(ControlPlaneError)
    expect((err as ControlPlaneError).code).toBe('forbidden')
  })

  it("mints Mia's turn in Sam's space as her own, where before she was refused", async () => {
    const capability = await mintTurnCapability({ conversation: samsSpace, turnId: 't-2', agentId: 'kernel', actingUserId: 'mia' })
    expect(capability).toMatchObject({ home: 'PERSON', projectId: null, actingUserId: 'mia' })
    expect(permissionsAt.boundaries).toEqual([{ type: 'user', id: 'mia' }])
  })

  it('mints a turn for someone who can act in the home in the home, as before', async () => {
    const capability = await mintTurnCapability({ conversation: storefrontConversation, turnId: 't-3', agentId: 'kernel', actingUserId: 'mia' })
    expect(capability).toMatchObject({ home: 'PROJECT', projectId: 'storefront' })
  })

  it("with the flag off, refuses a turn for someone else in a person's own space, as before", async () => {
    home.actsIn = async () => true
    await expect(mintTurnCapability({ conversation: samsSpace, turnId: 't-4', agentId: 'kernel', actingUserId: 'mia' })).rejects.toThrow(/acts for that person alone/)
    await expect(mintTurnCapability({ conversation: storefrontConversation, turnId: 't-5', agentId: 'kernel', actingUserId: 'leo' })).rejects.toThrow(/not a member of the conversation's project/)
  })
})

describe('the conversation as a turn reads its place', () => {
  it("is Leo's own space for Leo, and the conversation itself for Sam, a report and with the flag off", async () => {
    expect(await asActedIn(storefrontConversation, 'leo', actsIn)).toMatchObject({ id: 'conv-1', home: 'PERSON', projectId: null, openedById: 'leo' })
    expect(await asActedIn(samsSpace, 'mia', actsIn)).toMatchObject({ home: 'PERSON', openedById: 'mia' })
    expect(await asActedIn(storefrontConversation, 'sam', actsIn)).toBe(storefrontConversation)
    expect(await asActedIn(storefrontConversation, null, actsIn)).toBe(storefrontConversation)
    expect(await asActedIn(storefrontConversation, 'leo', async () => true)).toBe(storefrontConversation)
  })
})
