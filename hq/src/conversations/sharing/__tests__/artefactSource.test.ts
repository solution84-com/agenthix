/**
 * Who may share an artefact, and what its preview names (artefacts spec section 9; security rules 6 and 11), with the
 * records in memory: Sam and Mia in a Storefront conversation; only Sam can access Payments, where Kernel made a page.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import type { ArtefactFile } from '@agenthix/core'

type Row = Record<string, unknown> & { id: string; conversationId: string; channelId: string | null; sourcePlaces: string[] }
const s = vi.hoisted(() => ({
  rows: [] as Row[],
  people: ['sam', 'mia'],
  sees: { sam: true, mia: false } as Record<string, boolean>,
  bytes: new Map<string, Uint8Array>(),
}))
const channels = [{ id: 'ch-pay', conversationId: 'conv', place: 'project:payments' }, { id: 'ch-sam', conversationId: 'conv', place: 'person:sam' }, { id: 'ch-mia', conversationId: 'conv', place: 'person:mia' }]

vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(public statusCode: number, message: string) { super(message) } },
  prisma: {
    conversationChannel: { findFirst: async ({ where }: { where: { id: string } }) => channels.find(c => c.id === where.id) ?? null },
    project: { findUnique: async ({ where }: { where: { id: string } }) => ({ name: where.id === 'payments' ? 'Payments' : 'Storefront' }) },
  },
}))
vi.mock('../../members/reading', () => ({ isPersonIn: async (_c: string, userId: string) => s.people.includes(userId) }))
vi.mock('../../../artefacts/access', () => ({ seesArtefact: async (_row: unknown, userId: string) => (s.sees[userId] ? { mayPost: true } : null) }))
vi.mock('../../../artefacts/rows', () => ({ findArtefact: async (id: string) => s.rows.find(r => r.id === id) ?? null }))
vi.mock('../shareSource', () => ({
  NOT_A_MEMBER: 'not a member',
  cannotAccessOf: async (_c: string, _places: string[], sharer: string) => s.people.filter(p => p !== sharer && !s.sees[p]),
}))
vi.mock('../../../server/identity/people', () => ({ peopleByIds: async (ids: string[]) => new Map(ids.map(id => [id, { name: id === 'mia' ? 'Mia' : 'Leo' }])) }))

import { artefactPreviewOf, artefactShareSourceFor, notShownOf, ARTEFACT_FILES_MISSING, ARTEFACT_SHARE_NOT_FOUND } from '../artefactSource'
import type { ContentStore } from '../../../artefacts/content'

const enc = (t: string) => new TextEncoder().encode(t)
const store: ContentStore = { write: async () => {}, read: async (_item, path) => s.bytes.get(path) ?? null, remove: async () => {} }
const fileOf = (path: string, text: string): ArtefactFile => ({ path, size: enc(text).length, sha256: createHash('sha256').update(enc(text)).digest('hex') })
const PAGE = {
  'index.html': '<link href="style.css"><script src="data.json"></script>',
  'style.css': 'body{}',
  'data.json': '{}',
  'old-draft.png': 'png',
}

function add(over: Partial<Row> & { id: string }) {
  s.rows.push({
    conversationId: 'conv', channelId: 'ch-pay', sourcePlaces: ['project:payments'], title: 'Refunds by device', kind: 'page', entry: 'index.html',
    madeByAgentId: 'kernel', contentId: `${over.id}_c1`, files: Object.entries(PAGE).map(([p, t]) => fileOf(p, t)),
    publishedAt: new Date('2026-11-27T10:27:00Z'), deletedAt: null, removedAt: null, ...over,
  })
}

beforeEach(() => {
  s.rows.length = 0
  s.people = ['sam', 'mia']
  s.sees = { sam: true, mia: false }
  s.bytes = new Map(Object.entries(PAGE).map(([p, t]) => [p, enc(t)]))
  add({ id: 'page' })
})

describe('what sharing an artefact copies, and who may share it @SC-2283', () => {
  it('names every file, where it came from, who cannot access it, and the file the page does not show', async () => {
    const source = await artefactShareSourceFor('conv', 'page', 'sam', store)
    expect(source).toMatchObject({ from: { kind: 'project', name: 'Payments' }, channelPlace: 'project:payments', places: ['project:payments'] })
    expect(source.bytes.map(b => b.path)).toEqual(['index.html', 'style.css', 'data.json', 'old-draft.png'])
    const preview = await artefactPreviewOf(source, 'sam')
    expect(preview).toMatchObject({
      title: 'Refunds by device', kind: 'page', madeByAgentId: 'kernel', from: { kind: 'project', name: 'Payments' },
      notShown: ['old-draft.png'], cannotAccess: [{ personId: 'mia', name: 'Mia' }],
    })
    expect(preview.files.map(f => f.path)).toEqual(['index.html', 'style.css', 'data.json', 'old-draft.png'])
  })

  it('the preview\'s key changes when the artefact is published again, or someone who cannot access it joins', async () => {
    const before = (await artefactPreviewOf(await artefactShareSourceFor('conv', 'page', 'sam', store), 'sam')).previewKey
    s.rows[0]!.contentId = 'page_c2'
    const republished = (await artefactPreviewOf(await artefactShareSourceFor('conv', 'page', 'sam', store), 'sam')).previewKey
    expect(republished).not.toBe(before)
    s.people = ['sam', 'mia', 'leo']
    const joined = (await artefactPreviewOf(await artefactShareSourceFor('conv', 'page', 'sam', store), 'sam')).previewKey
    expect(joined).not.toBe(republished)
  })

  it('refuses, as not found, an artefact the sharer cannot see', async () => {
    s.people = ['sam', 'mia']
    await expect(artefactShareSourceFor('conv', 'page', 'mia', store)).rejects.toMatchObject({ statusCode: 404, message: ARTEFACT_SHARE_NOT_FOUND })
  })

  it('refuses someone not in the conversation before reading anything', async () => {
    await expect(artefactShareSourceFor('conv', 'page', 'leo', store)).rejects.toMatchObject({ statusCode: 403 })
  })

  it('refuses an artefact of the main conversation, of another conversation, a draft, deleted or removed', async () => {
    add({ id: 'main', channelId: null, sourcePlaces: [] })
    add({ id: 'elsewhere', conversationId: 'other' })
    add({ id: 'draft', contentId: null })
    add({ id: 'deleted', deletedAt: new Date() })
    add({ id: 'removed', removedAt: new Date() })
    for (const id of ['main', 'elsewhere', 'draft', 'deleted', 'removed', 'missing']) {
      await expect(artefactShareSourceFor('conv', id, 'sam', store)).rejects.toMatchObject({ statusCode: 404 })
    }
  })

  it('shares Sam\'s own Private channel as "own space", and never someone else\'s', async () => {
    add({ id: 'mine', channelId: 'ch-sam', sourcePlaces: ['person:sam'] })
    add({ id: 'hers', channelId: 'ch-mia', sourcePlaces: ['person:mia'] })
    expect((await artefactShareSourceFor('conv', 'mine', 'sam', store)).from).toEqual({ kind: 'own_space' })
    await expect(artefactShareSourceFor('conv', 'hers', 'sam', store)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('refuses, with nothing to copy, when a file is missing from the store or changed', async () => {
    s.bytes.delete('old-draft.png')
    await expect(artefactShareSourceFor('conv', 'page', 'sam', store)).rejects.toMatchObject({ statusCode: 409, message: ARTEFACT_FILES_MISSING })
    s.bytes.set('old-draft.png', enc('PNG'))
    await expect(artefactShareSourceFor('conv', 'page', 'sam', store)).rejects.toMatchObject({ statusCode: 409 })
  })

  it('holds the store\'s limits: too many files, or a path an artefact cannot hold', async () => {
    add({ id: 'many', files: Array.from({ length: 5000 }, (_, i) => ({ path: `f${i}.txt`, size: 1, sha256: 'x' })) })
    await expect(artefactShareSourceFor('conv', 'many', 'sam', store)).rejects.toMatchObject({ statusCode: 409, message: expect.stringMatching(/more than/) })
    add({ id: 'bad', files: [{ path: '../escape.html', size: 1, sha256: 'x' }] })
    await expect(artefactShareSourceFor('conv', 'bad', 'sam', store)).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('the files a page does not show', () => {
  it('are those no other text file names; the entry is always shown, and other kinds name none', () => {
    const bytes = Object.entries(PAGE).map(([path, t]) => ({ path, bytes: enc(t) }))
    expect(notShownOf('page', 'index.html', bytes)).toEqual(['old-draft.png'])
    expect(notShownOf('page', 'index.html', [{ path: 'index.html', bytes: enc('x') }, { path: 'images/logo.png', bytes: enc('p') }, { path: 'a.css', bytes: enc('url(logo.png)') }])).toEqual(['a.css'])
    expect(notShownOf('diagram', 'flow.mmd', [{ path: 'flow.mmd', bytes: enc('x') }, { path: 'notes.txt', bytes: enc('y') }])).toEqual([])
  })
})
