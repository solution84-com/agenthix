/** The scope rules every artefact tool call and Copy to… is held to (artefacts spec security rules 2 and 14; R3). */
import { describe, expect, it } from 'vitest'
import { agentMayCopy, copyPlacesOf, personMayCopyInto, workerReaches, workerWrites, type ArtefactWorker } from '../scope'

const LAB = 'project:lab'
const PAY = 'project:payments'
const inMain: ArtefactWorker = { conversationId: 'c1', channelId: null, place: LAB }
const inChannel: ArtefactWorker = { conversationId: 'c1', channelId: 'ch-lab', place: LAB }
const row = (over: Partial<{ conversationId: string; channelId: string | null; sourcePlaces: string[] }> = {}) =>
  ({ conversationId: 'c1', channelId: null, sourcePlaces: [LAB], ...over })

describe('a worker reaches its own channel and, of the main conversation, only what is its place\'s or no place\'s @SC-2248', () => {
  it("reaches the main conversation's artefacts of its own place, or of none", () => {
    expect(workerReaches(inMain, row())).toBe(true)
    expect(workerReaches(inMain, row({ sourcePlaces: [] }))).toBe(true)
    expect(workerReaches(inChannel, row())).toBe(true)
  })

  it("never another place's, even in the main conversation, nor one that mixes places", () => {
    expect(workerReaches(inMain, row({ sourcePlaces: [PAY] }))).toBe(false)
    expect(workerReaches(inMain, row({ sourcePlaces: [LAB, PAY] }))).toBe(false)
  })

  it("never another channel's, nor another conversation's", () => {
    expect(workerReaches(inMain, row({ channelId: 'ch-lab' }))).toBe(false)
    expect(workerReaches(inChannel, row({ channelId: 'ch-pay', sourcePlaces: [PAY] }))).toBe(false)
    expect(workerReaches(inMain, row({ conversationId: 'c2' }))).toBe(false)
  })

  it('writes (show, delete) only in its own channel', () => {
    expect(workerWrites(inChannel, row({ channelId: 'ch-lab' }))).toBe(true)
    expect(workerWrites(inChannel, row())).toBe(false)
    expect(workerWrites(inMain, row())).toBe(true)
  })

  it('never writes a Share snapshot, which it reaches: it has no source place', () => {
    const snapshot = row({ sourcePlaces: [] })
    expect(workerReaches(inMain, snapshot)).toBe(true)
    expect(workerWrites(inMain, snapshot)).toBe(false)
    expect(workerWrites(inChannel, snapshot)).toBe(false)
    expect(agentMayCopy(inMain, snapshot)).toBe(true)
  })
})

describe('copies stay in the source place (R3) @SC-2250', () => {
  it('an agent copies only into its own place, and only what came from it or from no place', () => {
    expect(agentMayCopy(inMain, row())).toBe(true)
    expect(agentMayCopy(inMain, row({ sourcePlaces: [] }))).toBe(true)
    expect(agentMayCopy(inMain, row({ sourcePlaces: [PAY] }))).toBe(false)
    expect(agentMayCopy(inMain, row({ sourcePlaces: [LAB, PAY] }))).toBe(false)
  })

  it('a person copies into its one source place, any place for a snapshot, and nowhere for several', () => {
    expect(personMayCopyInto(LAB, row())).toBe(true)
    expect(personMayCopyInto(PAY, row())).toBe(false)
    expect(personMayCopyInto(PAY, row({ sourcePlaces: [] }))).toBe(true)
    expect(personMayCopyInto(LAB, row({ sourcePlaces: [LAB, PAY] }))).toBe(false)
    expect(copyPlacesOf(row({ sourcePlaces: [LAB, PAY] }))).toEqual({ none: [LAB, PAY] })
  })
})
