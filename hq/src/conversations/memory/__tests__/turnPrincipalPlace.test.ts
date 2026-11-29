/**
 * The memory probe's place is the turn's place (the unit's collaboration spec, section 3; tools/turnPlace.ts): for a
 * member alone in a conversation whose home they cannot act in, the turn acts in their own space, and so does the
 * probe, never the home's project. Whether memory is used at all is still the one memory rule's (memoryRule.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetWorld, world } from './memoryWorld'

vi.mock('wasp/server', async () => (await import('./memoryWorld')).waspServer)
vi.mock('../../members/reading', async () => (await import('./memoryWorld')).reading)
vi.mock('../../../projects/personalProject', async () => (await import('./memoryWorld')).personalProject)
vi.mock('../../../comments/readers', async () => (await import('./memoryWorld')).readers)

import { turnPrincipal } from '../turnPrincipal'

const storefront = { id: 'c1', home: 'PROJECT' as const, projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'kernel' }
const ask = (actingUserId: string) =>
  turnPrincipal({ conversation: storefront, agentId: 'kernel', trigger: 'MESSAGE', actingUserId, operationIds: [], turnId: 't1', channelId: null })

beforeEach(() => resetWorld())

describe("the memory probe's place", () => {
  it("is Leo's own space when Leo, alone in a Storefront conversation, cannot act in Storefront", async () => {
    world.people = ['leo']
    world.outsideHome = new Set(['leo'])
    expect(await ask('leo')).toMatchObject({ personId: 'leo', place: { type: 'user', id: 'leo' } })
  })

  it('is the home for someone who can act in it, as before', async () => {
    expect(await ask('sam')).toMatchObject({ personId: 'sam', place: { type: 'project', id: 'storefront' } })
  })

  it('gives no memory where others read, wherever the place is: the one memory rule still decides', async () => {
    world.people = ['leo', 'sam']
    world.outsideHome = new Set(['leo'])
    expect(await ask('leo')).toMatchObject({ personId: null, place: { type: 'user', id: 'leo' } })
  })
})
