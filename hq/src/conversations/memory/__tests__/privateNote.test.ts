/**
 * The memory note in the asker's Private channel (collaboration section 9; security rules 8, 10 and 19): written only
 * where the one memory rule kept memory out because others read, once per item, from the certain tier alone, and
 * never into the turn.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('wasp/server', async () => (await import('./memoryWorld')).waspServer)
vi.mock('../../members/reading', async () => (await import('./memoryWorld')).reading)
vi.mock('../../../projects/personalProject', async () => (await import('./memoryWorld')).personalProject)
vi.mock('../../../comments/readers', async () => (await import('./memoryWorld')).readers)
vi.mock('../../store/messages', () => ({ appendMessage: async () => { throw new Error('the live writer is not used here') } }))
vi.mock('../../coordinator/events', () => ({ conversationEvents: { message: () => {} } }))

import { noteWords, offerInPrivate, storedNoteOf, NOTE_MAX_CHARS, type PrivateNoteDeps, type PrivateNoteInput } from '../privateNote'

const item = (itemId: string) => ({ itemId, key: itemId, title: 'Ships on Tuesdays', body: "Sam's orders go out on Tuesdays only.", kind: 'FACT' as const, tags: [], writtenAt: '' })

const input = (over: Partial<PrivateNoteInput['turn']> = {}): PrivateNoteInput => ({
  conversation: { id: 'c1', home: 'PROJECT', projectId: 'storefront', taskId: null, openedById: 'sam', agentId: 'kernel' },
  agentId: 'kernel',
  turn: { turnId: 't1', trigger: 'MESSAGE', actingUserId: 'sam', inputIds: ['m1'], channelId: null, ...over },
  history: [{ id: 'm1', role: 'PERSON', kind: 'TEXT', body: { text: 'when does my order ship?' } } as never],
})

function deps(over: Partial<PrivateNoteDeps> = {}) {
  const written: Parameters<PrivateNoteDeps['write']>[] = []
  const d: PrivateNoteDeps = {
    keptOutForOthers: async () => true,
    title: async () => null,
    agentName: async () => 'Kernel',
    probe: vi.fn(async () => ({ certain: [item('i1'), item('i2')], probable: [{ itemId: 'i3', key: 'i3', title: 'x', similarity: 0.5 }], scores: new Map() })),
    offered: async () => new Set<string>(),
    write: async (...args) => { written.push(args); return { id: 'note1' } as never },
    ...over,
  }
  return { d, written }
}

describe('offerInPrivate @SC-2286', () => {
  it('writes one note, of the best item not yet offered, in the asker\'s Private channel, for Sam alone', async () => {
    const { d, written } = deps({ offered: async () => new Set(['i1']) })
    await offerInPrivate(input(), d)
    expect(written).toHaveLength(1)
    const [conversationId, personId, body] = written[0]!
    expect([conversationId, personId]).toEqual(['c1', 'sam'])
    expect(body.text).toBe("Kernel remembers: Ships on Tuesdays. Sam's orders go out on Tuesdays only.")
    expect(body.memoryNote).toEqual({ state: 'offered', title: 'Ships on Tuesdays', text: "Shared from memory: Ships on Tuesdays. Sam's orders go out on Tuesdays only.", itemId: 'i2' })
  })

  it('probes for the asker, with the agent and the conversation\'s place', async () => {
    const { d } = deps()
    await offerInPrivate(input(), d)
    expect(d.probe).toHaveBeenCalledWith({ personId: 'sam', agentId: 'kernel', place: { type: 'project', id: 'storefront' } }, expect.any(String))
  })

  it('writes nothing where memory was not kept out for others: alone, a comment others see, or no rule\'s refusal', async () => {
    const { d, written } = deps({ keptOutForOthers: async () => false })
    await offerInPrivate(input(), d)
    expect(written).toHaveLength(0)
    expect(d.probe).not.toHaveBeenCalled()
  })

  it('writes nothing for a report, a continuation or a turn that answers no one', async () => {
    for (const turn of [{ trigger: 'REPORT' as const }, { trigger: 'CONTINUATION' as const }, { actingUserId: null }]) {
      const { d, written } = deps()
      await offerInPrivate(input(turn), d)
      expect(written).toHaveLength(0)
    }
  })

  it('writes nothing when only probable items were found, or every certain one was offered before', async () => {
    const onlyProbable = deps({ probe: async () => ({ certain: [], probable: [{ itemId: 'i3', key: 'i3', title: 'x', similarity: 0.5 }], scores: new Map() }) })
    await offerInPrivate(input(), onlyProbable.d)
    expect(onlyProbable.written).toHaveLength(0)
    const offered = deps({ offered: async () => new Set(['i1', 'i2']) })
    await offerInPrivate(input(), offered.d)
    expect(offered.written).toHaveLength(0)
  })
})

describe('the note\'s words', () => {
  it('say what is remembered, cut to a length', () => {
    const long = noteWords('Kernel', { title: 'T', body: 'x'.repeat(2_000) })
    expect(long.share.length).toBeLessThanOrEqual(NOTE_MAX_CHARS + 'Shared from memory: '.length)
    expect(long.share.endsWith('…')).toBe(true)
  })

  it('a NOTICE is read as a note only with a whole memory note', () => {
    expect(storedNoteOf({ text: 'x' })).toBeNull()
    expect(storedNoteOf({ text: 'x', memoryNote: { state: 'offered', text: 'y', title: 't' } })).toBeNull()
    expect(storedNoteOf({ text: 'x', memoryNote: { state: 'odd', text: 'y', title: 't', itemId: 'i' } })).toBeNull()
    expect(storedNoteOf({ text: 'x', memoryNote: { state: 'used', text: 'y', title: 't', itemId: 'i' } })?.state).toBe('used')
  })
})
