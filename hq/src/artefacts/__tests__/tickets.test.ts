/**
 * Opening an artefact (artefacts spec section 5, security rules 6 and 9): a page, or any artefact of several files,
 * gets one folder ticket for its published set; one file or a download gets a one-file ticket; a deleted, removed,
 * unpublished or unknown file gets no ticket at all.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../../relays', () => ({ isRelayConnected: () => true }))

import { openArtefactFor, type OpenArtefactDeps } from '../tickets'
import type { ArtefactRow } from '../rows'

const TICKET = 'aaa.bbb.ccc'
const row = (over: Partial<ArtefactRow> = {}): ArtefactRow => ({
  id: 'a', conversationId: 'c1', channelId: null, sourcePlaces: [], title: 'Plan', kind: 'page', entry: 'index.html',
  madeByAgentId: null, madeInPlace: 'person:u', madeForUserId: null, contentId: 'a_00000001',
  files: [{ path: 'index.html', size: 1, sha256: 'x' }, { path: 'style.css', size: 1, sha256: 'y' }],
  shownAfterSeq: 0, firstShownAt: new Date(), publishedAt: new Date(), deletedAt: null, removedAt: null, createdAt: new Date(),
  ...over,
})

function deps() {
  const issued: unknown[] = []
  const d = {
    issue: vi.fn(async (req: unknown) => { issued.push(req); return { token: TICKET, expiresAt: 1 } }),
    ticketDeps: {} as never,
    relayAddress: async () => ({ origin: 'https://files.example.org', door: 'files-address' as const }),
  } as unknown as OpenArtefactDeps
  return { d, issued }
}

describe('opening an artefact @SC-2247', () => {
  it('a page gets one folder ticket for its published set, opened on its entry', async () => {
    const { d, issued } = deps()
    expect(await openArtefactFor(row(), 'u', { purpose: 'preview' }, d)).toEqual({
      state: 'ready', link: `https://files.example.org/t/${TICKET}/index.html`, base: `https://files.example.org/t/${TICKET}`, path: 'index.html', expiresAt: 1,
    })
    expect(issued[0]).toMatchObject({ ref: { space: 'conversation', conversation: 'c1', kind: 'artefact', item: 'a_00000001' }, person: 'u' })
    expect((issued[0] as { ref: { path?: string } }).ref.path).toBeUndefined()
  })

  it('a one-file document and any download get a one-file ticket', async () => {
    const { d, issued } = deps()
    const doc = row({ kind: 'document', entry: 'plan.md', files: [{ path: 'plan.md', size: 1, sha256: 'x' }] })
    expect(await openArtefactFor(doc, 'u', { purpose: 'preview' }, d)).toMatchObject({ state: 'ready', link: `https://files.example.org/t/${TICKET}`, base: null })
    await openArtefactFor(row(), 'u', { path: 'style.css', purpose: 'download' }, d)
    expect(issued.map(i => (i as { ref: { path?: string } }).ref.path)).toEqual(['plan.md', 'style.css'])
  })

  it('signs nothing for a deleted, removed, unpublished artefact, or a file it does not have', async () => {
    const { d } = deps()
    expect(await openArtefactFor(row({ deletedAt: new Date() }), 'u', { purpose: 'preview' }, d)).toEqual({ state: 'deleted' })
    expect(await openArtefactFor(row({ removedAt: new Date(), deletedAt: new Date() }), 'u', { purpose: 'preview' }, d)).toEqual({ state: 'removed' })
    expect(await openArtefactFor(row({ contentId: null }), 'u', { purpose: 'preview' }, d)).toEqual({ state: 'draft' })
    expect(await openArtefactFor(row(), 'u', { path: '../secret', purpose: 'download' }, d)).toEqual({ state: 'missing' })
    expect(d.issue).not.toHaveBeenCalled()
  })

  describe('on an installation with no files address (a bare network address)', () => {
    const bare = () => {
      const { d, issued } = deps()
      ;(d as { relayAddress: unknown }).relayAddress = async () => ({ origin: 'http://10.0.0.5:3000', door: 'bare-address' as const })
      return { d, issued }
    }

    it('a page, a PDF and a diagram answer no-files-address with a one-file download ticket, never a preview', async () => {
      for (const [kind, entry] of [['page', 'index.html'], ['document', 'plan.pdf'], ['diagram', 'flow.mmd']] as const) {
        const { d, issued } = bare()
        const one = row({ kind, entry, files: [{ path: entry, size: 1, sha256: 'x' }] })
        const answer = await openArtefactFor(one, 'u', { purpose: 'preview' }, d)
        expect(answer).toMatchObject({ state: 'no-files-address', base: null, path: entry })
        expect(issued).toHaveLength(1)
        expect(issued[0]).toMatchObject({ purpose: 'download', ref: { path: entry } })
      }
    })

    it('a kind drawn without that address, and a download, still answer ready', async () => {
      const { d } = bare()
      const doc = row({ kind: 'document', entry: 'plan.md', files: [{ path: 'plan.md', size: 1, sha256: 'x' }] })
      expect(await openArtefactFor(doc, 'u', { purpose: 'preview' }, d)).toMatchObject({ state: 'ready' })
      expect(await openArtefactFor(row(), 'u', { path: 'index.html', purpose: 'download' }, d)).toMatchObject({ state: 'ready' })
    })
  })
})
