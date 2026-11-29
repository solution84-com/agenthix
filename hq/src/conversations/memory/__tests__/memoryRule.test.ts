/**
 * The one memory rule over known facts (collaboration safeguards, section 4; security rules 8 and 19): memory only
 * where its person is the only reader, by construction, and never with a comment others see.
 */
import { describe, it, expect } from 'vitest'
import { decideMemory, othersSeeComment, type MemoryFacts } from '../memoryRule'

const ART = '20261126T120000000Z-0a1b2c3d'
const facts = (over: Partial<MemoryFacts> = {}): MemoryFacts => ({ found: true, cut: true, people: ['sam'], partPlace: null, worker: false, sharedComment: false, ...over })

describe('decideMemory @SC-2286', () => {
  it('allows a conversation one person is in, in any part', () => {
    expect(decideMemory('sam', facts())).toEqual({ allowed: true })
    expect(decideMemory('sam', facts({ partPlace: 'project:payments' }))).toEqual({ allowed: true })
  })

  it('refuses a conversation of several, in the main part and in a place\'s channel one of them reads', () => {
    expect(decideMemory('sam', facts({ people: ['sam', 'mia'] }))).toEqual({ allowed: false, why: 'others-read' })
    expect(decideMemory('sam', facts({ people: ['sam', 'mia'], partPlace: 'project:payments' }))).toEqual({ allowed: false, why: 'others-read' })
  })

  it('allows the person\'s own Private channel, and nobody else\'s', () => {
    expect(decideMemory('sam', facts({ people: ['sam', 'mia'], partPlace: 'person:sam' }))).toEqual({ allowed: true })
    expect(decideMemory('mia', facts({ people: ['sam', 'mia'], partPlace: 'person:sam' })).allowed).toBe(false)
    expect(decideMemory('leo', facts({ people: ['sam', 'mia'], partPlace: 'person:leo' })).allowed).toBe(false)
  })

  it('gives a worker none in a conversation of several, even in the person\'s own space, and all of it when alone', () => {
    expect(decideMemory('sam', facts({ worker: true, people: ['sam', 'mia'], partPlace: 'person:sam' }))).toEqual({ allowed: false, why: 'others-read' })
    expect(decideMemory('sam', facts({ worker: true, partPlace: 'project:storefront' }))).toEqual({ allowed: true })
  })

  it('refuses whatever the part when something carried is a comment others see', () => {
    expect(decideMemory('sam', facts({ sharedComment: true }))).toEqual({ allowed: false, why: 'comment' })
    expect(decideMemory('sam', facts({ cut: false, sharedComment: true }))).toEqual({ allowed: false, why: 'comment' })
    expect(decideMemory('sam', facts({ people: ['sam', 'mia'], partPlace: 'person:sam', sharedComment: true })).allowed).toBe(false)
  })

  it('leaves a conversation membership does not cut to the callers\' rules, and refuses no person or no conversation', () => {
    expect(decideMemory('sam', facts({ cut: false, people: [] }))).toEqual({ allowed: true })
    expect(decideMemory(null, facts())).toEqual({ allowed: false, why: 'no-person' })
    expect(decideMemory('sam', facts({ found: false }))).toEqual({ allowed: false, why: 'gone' })
  })

  it('refuses someone not among a conversation\'s people', () => {
    expect(decideMemory('leo', facts({ people: ['sam'] })).allowed).toBe(false)
  })
})

describe('othersSeeComment', () => {
  const deps = (readers: string[] = ['sam'], owners: Record<string, string> = {}) => ({
    personalOwner: async (id: string) => owners[id] ?? null, partReaders: async () => readers,
  })

  it('a project\'s file is seen by its members; the person\'s own space, or their own personal project, by them alone', async () => {
    const onProject = (id: string) => ({ file: { loc: { ownerType: 'project', ownerId: id }, path: 'a.md' }, conversationId: null, channelId: null })
    expect(await othersSeeComment(onProject('storefront'), 'sam', deps())).toBe(true)
    expect(await othersSeeComment(onProject('sams-space'), 'sam', deps(['sam'], { 'sams-space': 'sam' }))).toBe(false)
    expect(await othersSeeComment({ file: { loc: { ownerType: 'user', ownerId: 'sam' }, path: 'a.md' }, conversationId: null, channelId: null }, 'sam', deps())).toBe(false)
    expect(await othersSeeComment({ file: { loc: { ownerType: 'user', ownerId: 'mia' }, path: 'a.md' }, conversationId: null, channelId: null }, 'sam', deps())).toBe(true)
  })

  it('an artefact\'s or attachment\'s is seen by the readers of its part', async () => {
    const onArtefact = { file: { artefact: ART, path: 'index.html' }, conversationId: 'c1', channelId: null }
    expect(await othersSeeComment(onArtefact, 'sam', deps(['sam']))).toBe(false)
    expect(await othersSeeComment(onArtefact, 'sam', deps(['sam', 'mia']))).toBe(true)
    expect(await othersSeeComment({ file: { attachment: ART }, conversationId: 'c1', channelId: null }, 'sam', deps(['mia']))).toBe(true)
  })

  it('what cannot be told is taken as seen by others', async () => {
    expect(await othersSeeComment({ file: null, conversationId: null, channelId: null }, 'sam', deps())).toBe(true)
    expect(await othersSeeComment({ file: { artefact: ART, path: 'x' }, conversationId: null, channelId: null }, 'sam', deps())).toBe(true)
    expect(await othersSeeComment({ file: { artefact: ART, path: 'x' }, conversationId: 'c1', channelId: null }, 'sam', deps([]))).toBe(true)
  })
})
