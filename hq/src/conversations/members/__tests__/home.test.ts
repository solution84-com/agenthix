/** What a conversation's home decides (adr-0208): where work runs by default, and who pays for talk. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: Error }))
import { defaultWorkPlace, talkBilledTo, workPlaceFor } from '../home'

const storefront = { home: 'PROJECT' as const, projectId: 'storefront', openedById: 'sam' }
const samsSpace = { home: 'PERSON' as const, projectId: null, openedById: 'sam' }

describe("a conversation's home @SC-2276", () => {
  it('is where work with no place named runs, for an asker who can access it', () => {
    expect(defaultWorkPlace(storefront, 'mia', true)).toBe('project:storefront')
    expect(defaultWorkPlace(samsSpace, 'sam', true)).toBe('person:sam')
  })

  it("sends an asker who cannot access it to their own space, never to the home's", () => {
    expect(defaultWorkPlace(storefront, 'leo', false)).toBe('person:leo')
    expect(defaultWorkPlace(samsSpace, 'mia', false)).toBe('person:mia')
  })

  it('pays for talk, attributed to whoever asked', () => {
    expect(talkBilledTo(storefront, 'leo')).toEqual({ place: 'project:storefront', attributedTo: 'leo' })
    expect(talkBilledTo(samsSpace, 'mia')).toEqual({ place: 'person:sam', attributedTo: 'mia' })
  })

  it('is asked by every path that picks where work runs, for the asker as they stand now', async () => {
    const canAccess = (who: string) => async (_home: unknown, asker: string) => asker === who
    expect(await workPlaceFor(storefront, 'mia', canAccess('mia'))).toBe('project:storefront')
    expect(await workPlaceFor(storefront, 'leo', canAccess('mia'))).toBe('person:leo')
    expect(await workPlaceFor(samsSpace, 'mia', canAccess('sam'))).toBe('person:mia')
  })

  it("runs a task's conversation and work for no one in the home", async () => {
    const never = async () => false
    expect(await workPlaceFor({ home: 'TASK', projectId: 'storefront', openedById: 'sam' }, 'leo', never)).toBe('project:storefront')
    expect(await workPlaceFor(storefront, null, never)).toBe('project:storefront')
  })
})

