/**
 * A session's metadata is changed one key at a time, so a writer that read it earlier never drops a key another wrote
 * since (the mark that a worker holds a person's memory: conversations/memory/heldMemoryMark.ts). Against the real
 * test database: the dangling sweep's and a scheduled change's marks are set and taken off while the memory mark is on.
 */
import { describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createWorkerSession } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { dropSessionMetadataKey, mergeSessionMetadata } from '../sessionMetadata'
import { heldMemory, noteHeldMemory } from '../../conversations/memory/heldMemoryMark'

const metadataOf = async (id: string) => (await prisma.agentSession.findUniqueOrThrow({ where: { id } })).metadata as Record<string, unknown>

describe('a session\'s metadata, one key at a time', () => {
  it('keeps the memory mark when another writer, which read the metadata before it was set, sets and takes off its own key', async () => {
    const session = await createWorkerSession({ metadata: { agentId: 'a1', partReaders: ['sam'] } })
    const readEarlier = await metadataOf(session.id)
    await noteHeldMemory(session.id)
    expect(readEarlier.heldMemory).toBeUndefined()

    await mergeSessionMetadata(session.id, { dangling: true })
    expect(await metadataOf(session.id)).toEqual({ agentId: 'a1', partReaders: ['sam'], heldMemory: true, dangling: true })
    await dropSessionMetadataKey(session.id, 'dangling')
    await mergeSessionMetadata(session.id, { pausedForScheduledChange: true })
    await dropSessionMetadataKey(session.id, 'pausedForScheduledChange')
    expect(await metadataOf(session.id)).toEqual({ agentId: 'a1', partReaders: ['sam'], heldMemory: true })
    expect(heldMemory(await metadataOf(session.id))).toBe(true)
  })

  it('merges into a session whose metadata is empty', async () => {
    const session = await createWorkerSession()
    await mergeSessionMetadata(session.id, { dangling: true })
    expect((await metadataOf(session.id)).dangling).toBe(true)
  })
})
