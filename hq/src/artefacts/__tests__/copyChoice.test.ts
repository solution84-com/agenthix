import { describe, expect, it } from 'vitest'
import { copyChoiceOf, copyItemLabel, type CopyFacts } from '../copyChoice'

const facts: CopyFacts = {
  me: 'u1',
  project: (id) => ({ p1: { name: 'Storefront', mayWork: true }, p2: { name: 'Payments', mayWork: false } } as Record<string, { name: string; mayWork: boolean }>)[id] ?? null,
  conversationPlaces: [{ kind: 'project', projectId: 'p1', name: 'Storefront' }, { kind: 'project', projectId: 'p2', name: 'Payments' }, { kind: 'user', name: 'Your space' }],
}

describe('where Copy to… may copy an artefact (R3) @SC-2250', () => {
  it("with no source place, any place the person may add files to: the conversation's, then their own space", () => {
    const choice = copyChoiceOf({ any: true }, facts)
    expect(choice).toEqual({ places: [{ ownerType: 'project', ownerId: 'p1', name: 'Storefront' }, { ownerType: 'user', ownerId: 'u1', name: 'Your space' }] })
    expect(copyItemLabel(choice)).toBe('Copy to…')
  })

  it('with one source place, only there', () => {
    const choice = copyChoiceOf({ only: 'project:p1' }, facts)
    expect(choice).toEqual({ places: [{ ownerType: 'project', ownerId: 'p1', name: 'Storefront' }] })
    expect(copyItemLabel(choice)).toBe('Copy to Storefront…')
    expect(copyChoiceOf({ only: 'person:u1' }, facts)).toEqual({ places: [{ ownerType: 'user', ownerId: 'u1', name: 'Your space' }] })
  })

  it('refuses with the reason: a source place the person cannot add to, or several', () => {
    expect(copyChoiceOf({ only: 'project:p2' }, facts)).toEqual({ refused: "This came from Payments, and you can't add files there. Ask one of its admins, or share it first." })
    expect(copyChoiceOf({ none: ['project:p1', 'project:p2'] }, facts)).toEqual({ refused: "This came from Storefront and Payments; it can't be copied until it is shared." })
    expect(copyChoiceOf({ only: 'person:u9' }, facts)).toEqual({ refused: "This came from someone's own space; copy it there, or share it first." })
  })

  it('never offers a closed project, and says it is closed when it is the only place', () => {
    const closed: CopyFacts = { ...facts, project: () => ({ name: 'Storefront', mayWork: true, closed: true }) }
    expect(copyChoiceOf({ any: true }, closed)).toEqual({ places: [{ ownerType: 'user', ownerId: 'u1', name: 'Your space' }] })
    expect(copyChoiceOf({ only: 'project:p1' }, closed)).toEqual({ refused: 'This came from Storefront, which is closed: nothing can be added there until one of its admins reopens it.' })
  })
})
