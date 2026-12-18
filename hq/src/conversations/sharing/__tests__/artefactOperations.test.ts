/**
 * Sharing an artefact (artefacts spec section 9; security rules 6 and 11): the snapshot is a new artefact of the main
 * conversation, with no source place, and the share is the sharer's own message carrying its id; nothing is half-copied
 * when the preview no longer holds, the artefact was published again, the store fails part-way or the write fails.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const s = vi.hoisted(() => ({
  key: 'k1',
  keyUnderLock: null as string | null,
  still: true as boolean,
  member: true as boolean,
  created: [] as Array<Record<string, unknown>>,
  appended: [] as Array<Record<string, unknown>>,
  failAppend: false,
  events: [] as string[],
  live: null as { id: string; contentId: string | null } | null,
  liveInTx: undefined as { id: string; contentId: string | null } | null | undefined,
  updated: [] as Array<{ where: Record<string, unknown>; data: Record<string, unknown> }>,
  updateCount: 1,
}))
vi.mock('wasp/server', () => {
  const tx = {
    $queryRaw: async () => [],
    conversationArtefact: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => 'sharedFromArtefactId' in where
        ? (s.liveInTx === undefined ? s.live : s.liveInTx)
        : (s.still ? { id: 'page' } : null),
      create: async ({ data }: { data: Record<string, unknown> }) => { s.created.push(data) },
      updateMany: async (q: { where: Record<string, unknown>; data: Record<string, unknown> }) => { s.updated.push(q); return { count: s.updateCount } },
    },
    conversationMember: { findFirst: async () => (s.member ? { id: 'm' } : null) },
    conversationMessage: { findUnique: async () => null },
  }
  return {
    HttpError: class extends Error { constructor(public statusCode: number, message?: string) { super(message) } },
    prisma: {
      conversationMessage: { findUnique: async () => null },
      conversationArtefact: { findFirst: async () => s.live },
      // As Postgres would: a failed callback leaves nothing it wrote.
      $transaction: async (fn: (t: typeof tx) => unknown) => {
        const before = [s.created.length, s.updated.length]
        try { return await fn(tx) } catch (err) { s.created.length = before[0]!; s.updated.length = before[1]!; throw err }
      },
    },
  }
})
vi.mock('../../readingRule', () => ({ requireConversationReader: async (id: string) => ({ id, home: 'PROJECT' }), requireConversationSpeaker: async (id: string) => ({ id, home: 'PROJECT' }) }))
vi.mock('../post', () => ({
  postShareIn: async (_tx: unknown, post: Record<string, unknown>) => {
    if (s.failAppend) throw new Error('the database went away')
    s.appended.push(post)
    return { message: { id: 'shared', createdAt: new Date(5).toISOString() }, duplicate: false }
  },
}))
vi.mock('../operations', () => ({ PREVIEW_CHANGED: 'changed' }))
vi.mock('../../store/timeline', () => ({ inTimeline: () => ({ seq: 5 }) }))
vi.mock('../../coordinator/events', () => ({ conversationEvents: { message: () => { s.events.push('message') } } }))
vi.mock('../../../artefacts/rows', () => ({ emitArtefactChange: (_c: string, _id: string, change: string) => { s.events.push(`artefact:${change}`) } }))
vi.mock('../../sealing', () => ({ openJson: (v: string) => JSON.parse(v) }))
vi.mock('../artefactSource', () => ({
  ARTEFACT_SHARE_NOT_FOUND: 'not found',
  artefactShareSourceFor: async () => ({
    row: { id: 'page', conversationId: 'conv', title: 'Refunds by device', kind: 'page', entry: 'index.html', contentId: 'page_c1', madeByAgentId: 'kernel' },
    channelPlace: 'project:payments', from: { kind: 'project', name: 'Payments' },
    files: [{ path: 'index.html', size: 1, sha256: 'a' }, { path: 'style.css', size: 1, sha256: 'b' }],
    bytes: [{ path: 'index.html', bytes: new Uint8Array([1]) }, { path: 'style.css', bytes: new Uint8Array([2]) }],
    places: ['project:payments'],
  }),
  artefactPreviewOf: async () => ({ previewKey: s.key }),
  artefactPreviewKeyOf: () => s.keyUnderLock ?? s.key,
}))
vi.mock('../shareSource', () => ({ cannotAccessOf: async () => [] }))

import { shareArtefactWith } from '../artefactOperations'
import type { ContentStore } from '../../../artefacts/content'

type Item = { itemId: string }
let files: Map<string, Set<string>>
let failWriteAt: string | null
const store: ContentStore = {
  write: async (item, path) => {
    if (path === failWriteAt) throw new Error('disk full')
    const at = (item as Item).itemId
    files.set(at, (files.get(at) ?? new Set()).add(path))
  },
  read: async () => null,
  remove: async (item) => { files.delete((item as Item).itemId) },
}

const sam = { user: { id: 'sam' } }
const args = { conversationId: 'conv', artefactId: 'page', previewKey: 'k1', clientMessageId: 'c1' }
beforeEach(() => {
  Object.assign(s, { key: 'k1', keyUnderLock: null, still: true, member: true, failAppend: false, live: null, liveInTx: undefined, updateCount: 1 })
  s.created.length = 0; s.appended.length = 0; s.events.length = 0; s.updated.length = 0
  files = new Map(); failWriteAt = null
})

describe('sharing an artefact @SC-2283', () => {
  it('copies every file into a snapshot of the main conversation, with no source place, posted under Sam\'s name', async () => {
    const result = await shareArtefactWith(args, sam, store)
    expect(s.created).toHaveLength(1)
    const snap = s.created[0]!
    expect(snap).toMatchObject({
      conversationId: 'conv', channelId: null, sourcePlaces: [], title: 'Refunds by device', kind: 'page', entry: 'index.html',
      madeByAgentId: null, madeInPlace: 'project:payments', madeForUserId: 'sam', shownAfterSeq: null, sharedFromArtefactId: 'page',
    })
    expect(snap.id).not.toBe('page')
    expect(String(snap.contentId).startsWith(`${String(snap.id)}_`)).toBe(true)
    expect([...files.get(String(snap.contentId))!]).toEqual(['index.html', 'style.css'])
    expect(s.appended).toEqual([{ conversationId: 'conv', userId: 'sam', clientMessageId: 'c1', text: 'Refunds by device', from: { kind: 'project', name: 'Payments' }, artefactId: snap.id }])
    expect(result).toEqual({ messageId: 'shared', seq: 5, duplicate: false, artefactId: snap.id })
    expect(s.events).toEqual(['artefact:shown', 'message'])
  })

  it('is refused with nothing written when the preview no longer holds', async () => {
    s.key = 'k2'
    await expect(shareArtefactWith(args, sam, store)).rejects.toMatchObject({ statusCode: 409 })
    expect([s.created, s.appended, [...files.keys()], s.events]).toEqual([[], [], [], []])
  })

  it('leaves nothing when the artefact was published again, or Sam left, before the write', async () => {
    s.still = false
    await expect(shareArtefactWith(args, sam, store)).rejects.toMatchObject({ statusCode: 409 })
    s.still = true; s.member = false
    await expect(shareArtefactWith({ ...args, clientMessageId: 'c2' }, sam, store)).rejects.toMatchObject({ statusCode: 404 })
    expect([s.created, s.appended, [...files.keys()], s.events]).toEqual([[], [], [], []])
  })

  it('leaves nothing when the store fails part-way through the files', async () => {
    failWriteAt = 'style.css'
    await expect(shareArtefactWith(args, sam, store)).rejects.toThrow('disk full')
    expect([s.created, s.appended, [...files.keys()], s.events]).toEqual([[], [], [], []])
  })

  it('leaves nothing when the message cannot be written', async () => {
    s.failAppend = true
    await expect(shareArtefactWith(args, sam, store)).rejects.toThrow('the database went away')
    expect([s.created, [...files.keys()], s.events]).toEqual([[], [], []])
  })

  it('refuses someone signed out, and a share with no client id', async () => {
    await expect(shareArtefactWith(args, {}, store)).rejects.toMatchObject({ statusCode: 401 })
    await expect(shareArtefactWith({ ...args, clientMessageId: '' }, sam, store)).rejects.toMatchObject({ statusCode: 400 })
  })

  it('again replaces the live snapshot: the new set under a new content id, one conditional write, the old set removed after, a new message', async () => {
    const SNAP = '20261127T103100000Z-0a0b0c0d'
    s.live = { id: SNAP, contentId: `${SNAP}_00000001` }
    files.set(`${SNAP}_00000001`, new Set(['index.html']))
    const result = await shareArtefactWith(args, sam, store)
    expect(s.created).toEqual([])
    expect(s.updated).toHaveLength(1)
    const { where, data } = s.updated[0]!
    expect(where).toEqual({ id: SNAP, contentId: `${SNAP}_00000001`, deletedAt: null, removedAt: null })
    expect(String(data.contentId).startsWith(`${SNAP}_`)).toBe(true)
    expect(data.contentId).not.toBe(`${SNAP}_00000001`)
    expect([...files.keys()]).toEqual([data.contentId])
    expect(s.appended[0]).toMatchObject({ artefactId: SNAP })
    expect(result.artefactId).toBe(SNAP)
    expect(s.events).toEqual(['artefact:updated', 'message'])
  })

  it('again leaves the live snapshot as it was when another share replaced it meanwhile', async () => {
    const SNAP = '20261127T103100000Z-0a0b0c0d'
    s.live = { id: SNAP, contentId: `${SNAP}_00000001` }
    files.set(`${SNAP}_00000001`, new Set(['index.html']))
    s.liveInTx = { id: SNAP, contentId: `${SNAP}_00000002` }
    await expect(shareArtefactWith(args, sam, store)).rejects.toMatchObject({ statusCode: 409 })
    s.liveInTx = undefined; s.updateCount = 0
    await expect(shareArtefactWith({ ...args, clientMessageId: 'c2' }, sam, store)).rejects.toMatchObject({ statusCode: 409 })
    expect([s.created, s.updated, s.appended, s.events]).toEqual([[], [], [], []])
    expect([...files.keys()]).toEqual([`${SNAP}_00000001`])
  })
})
