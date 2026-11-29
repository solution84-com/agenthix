/**
 * The newcomer's line (collaboration, section 8; safeguards rule 21): told to the person alone, once, naming a project
 * only where they may know its name, with no number, and never for someone's own space or Private channel.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {} }))

import { hiddenProjectsAmong, newcomerLineOf, newcomerLineText, tellNewcomer, type EarlierRecord, type NewcomerDeps } from '../newcomer'

const leoAccesses = (places: string[]) => async (place: string) => places.includes(place)

describe('which earlier records are hidden from the newcomer @SC-2282', () => {
  it('are those of a project they cannot access, in the main conversation or its channel', async () => {
    const records: EarlierRecord[] = [
      { sourcePlaces: ['project:shop'], channelPlace: null },
      { sourcePlaces: ['project:pay'], channelPlace: 'project:pay' },
      { sourcePlaces: ['project:lab'], channelPlace: null },
      { sourcePlaces: [], channelPlace: null },
    ]
    expect(await hiddenProjectsAmong(records, leoAccesses(['project:lab']))).toEqual(['pay', 'shop'])
  })

  it('never count someone’s own Private channel, nor a place of someone’s own space', async () => {
    const records: EarlierRecord[] = [
      { sourcePlaces: ['person:sam', 'project:shop'], channelPlace: 'person:sam' },
      { sourcePlaces: ['person:sam'], channelPlace: null },
    ]
    expect(await hiddenProjectsAmong(records, leoAccesses([]))).toEqual([])
  })
})

describe("the newcomer's words", () => {
  it('names the projects they may know, and folds the rest into a sentence with no name or number', () => {
    expect(newcomerLineText(newcomerLineOf([{ projectId: 'shop', name: 'Storefront' }])!)).toBe("Earlier messages from Storefront aren't shown to you.")
    expect(newcomerLineText(newcomerLineOf([{ projectId: 'shop', name: 'Storefront' }, { projectId: 'pay', name: 'Payments' }])!))
      .toBe("Earlier messages from Payments and Storefront aren't shown to you.")
    const folded = newcomerLineOf([{ projectId: 'shop', name: 'Storefront' }, { projectId: 'secret', name: null }])!
    expect(folded).toEqual({ places: [{ projectId: 'shop', name: 'Storefront' }], others: true })
    expect(newcomerLineText(folded)).toBe("Some earlier messages aren't shown to you, among them those from Storefront.")
    const unnamed = newcomerLineOf([{ projectId: 'a', name: null }, { projectId: 'b', name: null }])!
    expect(unnamed).toEqual({ places: [], others: true })
    expect(newcomerLineText(unnamed)).toBe("Some earlier messages aren't shown to you.")
    expect(JSON.stringify(unnamed)).not.toMatch(/\d/)
  })

  it('is not written when nothing is hidden', () => {
    expect(newcomerLineOf([])).toBeNull()
  })
})

function deps(records: EarlierRecord[], over: Partial<NewcomerDeps> = {}) {
  const written: Array<{ personId: string; memberId: string; body: unknown }> = []
  const before: Date[] = []
  const d: NewcomerDeps = {
    joined: async () => ({ memberId: 'm7', joinedAt: new Date(5) }),
    earlier: async (_c, b) => { before.push(b); return records },
    canAccess: async () => false,
    nameIfVisible: async projectId => (projectId === 'shop' ? 'Storefront' : null),
    write: async (_c, personId, memberId, body) => { written.push({ personId, memberId, body }) },
    ...over,
  }
  return { d, written, before }
}

describe('telling the newcomer', () => {
  it('writes once for them, from records before they joined, keyed by their member row', async () => {
    const { d, written, before } = deps([{ sourcePlaces: ['project:shop'], channelPlace: null }])
    await tellNewcomer('c1', 'leo', d)
    expect(before).toEqual([new Date(5)])
    expect(written).toEqual([{ personId: 'leo', memberId: 'm7', body: { text: "Earlier messages from Storefront aren't shown to you.", newcomer: { places: [{ projectId: 'shop', name: 'Storefront' }], others: false } } }])
  })

  it('writes nothing when everything earlier is theirs to read, or they are not in it', async () => {
    const shown = deps([{ sourcePlaces: ['project:shop'], channelPlace: null }], { canAccess: async () => true })
    await tellNewcomer('c1', 'leo', shown.d)
    const gone = deps([{ sourcePlaces: ['project:shop'], channelPlace: null }], { joined: async () => null })
    await tellNewcomer('c1', 'leo', gone.d)
    expect([...shown.written, ...gone.written]).toEqual([])
  })

  it('never throws: the add stands', async () => {
    const { d } = deps([{ sourcePlaces: ['project:shop'], channelPlace: null }], { write: async () => { throw new Error('down') } })
    await expect(tellNewcomer('c1', 'leo', d)).resolves.toBeNull()
  })
})
