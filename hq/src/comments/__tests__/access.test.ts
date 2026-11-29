import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))

import { readsAgentWords, readsConversation, seesTarget } from '../access'
import { fitRefusal, NOT_HERE_PLACE, NOT_HERE_RECORD } from '../fitting'
import { ART, ATT, accessOf, placeFile, readersOf, type World } from './fixtures'

const world: World = {
  places: { sam: ['project:store'], kim: ['project:store', 'project:pay'], lee: [] },
  viewers: { val: ['project:store'] },
  parts: { 'launch|': { sam: true }, 'thread|': { sam: true, kim: true }, 'kimsown|': { kim: true }, 'viewers|': { val: false } },
  hiddenRecords: [ATT],
}
const access = accessOf(world)

describe('who sees a comment (security rules 1, 2 and 10) @SC-2253', () => {
  it("on a place's file: its members read and post, its viewers read only, anyone else sees nothing", async () => {
    const on = { file: placeFile('store'), conversationId: null, channelId: null }
    expect(await seesTarget(on, 'sam', access)).toEqual({ mayPost: true })
    expect(await seesTarget(on, 'val', access)).toEqual({ mayPost: false })
    expect(await seesTarget(on, 'lee', access)).toBeNull()
  })

  it("on an artefact: only readers of the part of the conversation it is in", async () => {
    const on = { file: { artefact: ART, path: 'index.html' }, conversationId: 'launch', channelId: null }
    expect(await seesTarget(on, 'sam', access)).toEqual({ mayPost: true })
    expect(await seesTarget(on, 'kim', access)).toBeNull()
    expect(await seesTarget({ ...on, conversationId: null }, 'sam', access)).toBeNull()
  })

  it('on an attachment its reader may not see (unsent, or another channel): nothing', async () => {
    expect(await seesTarget({ file: { attachment: ATT }, conversationId: 'launch', channelId: null }, 'sam', access)).toBeNull()
  })
})

describe("an agent's reply's words (security rule 9)", () => {
  const reply = { writtenInConversationId: 'launch', writtenInChannelId: null, readPlaces: ['project:store'] }

  it('are read by a reader of the part it was written in who can access every place its turn read @SC-2261', async () => {
    expect(await readsAgentWords(reply, 'sam', access)).toBe(true)
  })

  it("are not read by a place member outside the conversation", async () => {
    expect(await readsAgentWords(reply, 'kim', access)).toBe(false)
  })

  it('are not read by a reader of the conversation who cannot access a place its turn read', async () => {
    expect(await readsAgentWords({ ...reply, readPlaces: ['project:store', 'project:pay'] }, 'sam', access)).toBe(false)
  })

  it('a conversation is named only to its readers (rule 3)', async () => {
    expect(await readsConversation('launch', null, 'sam', access)).toBe(true)
    expect(await readsConversation('launch', null, 'kim', access)).toBe(false)
  })
})

describe('where a comment may be sent (security rule 4)', () => {
  const deps = { ...readersOf(world), location: access.location }

  it("a place's file goes into a part only if every reader of it can read the place", async () => {
    const c = { file: placeFile('store'), conversationId: null, channelId: null }
    expect(await fitRefusal(c, 'launch', null, deps)).toBeNull()
    expect(await fitRefusal(c, 'thread', null, deps)).toBeNull()
    expect(await fitRefusal({ ...c, file: placeFile('pay') }, 'thread', null, deps)).toBe(NOT_HERE_PLACE)
    expect(await fitRefusal(c, 'nobody', null, deps)).toBe(NOT_HERE_PLACE)
  })

  it("an artefact's or attachment's goes only to its own conversation, in its own part", async () => {
    const c = { file: { artefact: ART, path: 'a.md' }, conversationId: 'launch', channelId: null }
    expect(await fitRefusal(c, 'launch', null, deps)).toBeNull()
    expect(await fitRefusal(c, 'thread', null, deps)).toBe(NOT_HERE_RECORD)
    expect(await fitRefusal(c, 'launch', 'chan', deps)).toBe(NOT_HERE_RECORD)
  })
})
