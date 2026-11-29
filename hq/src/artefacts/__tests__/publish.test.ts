/**
 * Publishing by content hash (artefacts spec section 4): only changed files cross, the published set is exactly the
 * working copy, a failed publish leaves the previous one untouched, and hq trusts nothing the site sends unchecked.
 */
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { encodeBundleFrame, readBundle, type ArtefactBundleHeader, type ArtefactFile, type BundleFrame } from '@agenthix/core'
import type { ConversationItem } from '../../storage/conversationStore'
import type { ContentStore } from '../content'
import { publishArtefact, PublishRefused, type PublishDeps, type PublishRow } from '../publish'

const ID = '20261123T101500123Z-9c8d7e6f'
const enc = (s: string) => new TextEncoder().encode(s)
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const file = (path: string, text: string): ArtefactFile => ({ path, size: enc(text).length, sha256: sha(enc(text)) })

function memoryStore() {
  const items = new Map<string, Map<string, Uint8Array>>()
  const key = (i: ConversationItem) => `${i.conversationId}/${i.itemId}`
  const store: ContentStore & { items: typeof items; failOn?: string } = {
    items,
    async write(i, path, bytes) {
      if (store.failOn === path) throw new Error('disk full')
      const m = items.get(key(i)) ?? new Map()
      if (m.has(path)) throw new Error('exists')
      m.set(path, bytes)
      items.set(key(i), m)
    },
    async read(i, path) { return items.get(key(i))?.get(path) ?? null },
    async remove(i) { items.delete(key(i)) },
  }
  return store
}

/** The bundle a site answers for this working copy, sending only what `known` lacks. */
function siteAnswer(working: Record<string, string>, opts: { lie?: string; extra?: string } = {}) {
  return async (known: { path: string; sha256: string }[]): Promise<BundleFrame[]> => {
    const files = Object.entries(working).map(([p, t]) => file(p, t))
    const parts: Uint8Array[] = [encodeBundleFrame({ t: 'manifest', folder: '/run/scratch/r/a', files })]
    for (const [p, t] of Object.entries(working)) {
      if (known.some(k => k.path === p && k.sha256 === sha(enc(t)))) continue
      const body = enc(opts.lie === p ? `${t}!` : t)
      parts.push(encodeBundleFrame({ t: 'file', path: p, size: body.length }, body))
    }
    if (opts.extra) parts.push(encodeBundleFrame({ t: 'file', path: opts.extra, size: 1 }, enc('x')))
    parts.push(encodeBundleFrame({ t: 'end' }))
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
    let o = 0
    for (const p of parts) { all.set(p, o); o += p.length }
    return readBundle(all, 1 << 24)
  }
}

function setup(working: Record<string, string>, opts: { lie?: string; extra?: string } = {}) {
  const store = memoryStore()
  const row: PublishRow = { id: ID, conversationId: 'c1', entry: 'index.html', contentId: null, files: [] }
  const sent: { path: string }[][] = []
  let n = 0
  let current: string | null = null
  const deps: PublishDeps = {
    collect: async known => {
      const frames = await siteAnswer(working, opts)(known)
      sent.push(frames.filter(f => f.header.t === 'file').map(f => ({ path: (f.header as { path: string }).path })))
      return frames
    },
    store,
    randomHex: () => (++n).toString(16).padStart(8, '0'),
    commit: async (next, from) => {
      if (from !== current) return false
      current = next.contentId
      row.contentId = next.contentId
      row.files = next.files
      return true
    },
  }
  return { store, row, deps, sent, set: (w: Record<string, string>) => { working = w; deps.collect = async known => {
    const frames = await siteAnswer(working, opts)(known)
    sent.push(frames.filter(f => f.header.t === 'file').map(f => ({ path: (f.header as { path: string }).path })))
    return frames
  } } }
}

describe('publishing an artefact @SC-2243', () => {
  it('the first time writes every file under a new content id and says it is the first', async () => {
    const t = setup({ 'index.html': '<h1>a</h1>', 'style.css': 'h1{}' })
    const r = await publishArtefact(t.row, t.deps)
    expect(r).toEqual({ id: ID, files: 2, changed: 2, removed: 0, first: true })
    expect([...t.store.items.get(`c1/${t.row.contentId}`)!.keys()].sort()).toEqual(['index.html', 'style.css'])
  })

  it('again copies only the files whose hash changed, removes what the working copy dropped, and the old set', async () => {
    const t = setup({ 'index.html': '<h1>a</h1>', 'style.css': 'h1{}', 'old.png': 'png' })
    await publishArtefact(t.row, t.deps)
    const first = t.row.contentId
    t.set({ 'index.html': '<h1>b</h1>', 'style.css': 'h1{}' })
    const r = await publishArtefact(t.row, t.deps)
    expect(t.sent[1]).toEqual([{ path: 'index.html' }])
    expect(r).toMatchObject({ files: 2, changed: 1, removed: 1, first: false })
    expect(t.store.items.has(`c1/${first}`)).toBe(false)
    const now = t.store.items.get(`c1/${t.row.contentId}`)!
    expect(new TextDecoder().decode(now.get('style.css'))).toBe('h1{}')
    expect(now.has('old.png')).toBe(false)
  })

  it('a failed write leaves the previous publish exactly as it was, and nothing of the new one', async () => {
    const t = setup({ 'index.html': '<h1>a</h1>' })
    await publishArtefact(t.row, t.deps)
    const before = { contentId: t.row.contentId, files: t.row.files }
    t.set({ 'index.html': '<h1>b</h1>', 'more.css': 'x' })
    t.store.failOn = 'more.css'
    await expect(publishArtefact(t.row, t.deps)).rejects.toThrow('disk full')
    expect({ contentId: t.row.contentId, files: t.row.files }).toEqual(before)
    expect([...t.store.items.keys()]).toEqual([`c1/${before.contentId}`])
  })

  it('refuses bytes that are not what the manifest says, and a file it did not ask for, publishing nothing', async () => {
    const lied = setup({ 'index.html': '<h1>a</h1>' }, { lie: 'index.html' })
    await expect(publishArtefact(lied.row, lied.deps)).rejects.toBeInstanceOf(PublishRefused)
    const extra = setup({ 'index.html': '<h1>a</h1>' }, { extra: 'secret.txt' })
    await expect(publishArtefact(extra.row, extra.deps)).rejects.toBeInstanceOf(PublishRefused)
    expect(lied.store.items.size + extra.store.items.size).toBe(0)
  })

  it('refuses a working copy without its entry, an empty one, or a path that steps out', async () => {
    const noEntry = setup({ 'other.html': 'x' })
    await expect(publishArtefact(noEntry.row, noEntry.deps)).rejects.toThrow(/no index.html/)
    const empty = setup({})
    await expect(publishArtefact(empty.row, empty.deps)).rejects.toThrow(/empty/)
    const out = setup({ 'index.html': 'x', '../escape': 'y' })
    await expect(publishArtefact(out.row, out.deps)).rejects.toBeInstanceOf(PublishRefused)
  })

  it("passes on the site's refusal of a link or a second hard link (security rule 4), publishing nothing", async () => {
    const t = setup({})
    const header: ArtefactBundleHeader = {
      t: 'refused', code: 'copy_in', detail: 'a symbolic link', refusal: { entry: 'creds', reason: 'symbolic_link', detail: 'a symbolic link' },
    }
    t.deps.collect = async () => readBundle(encodeBundleFrame(header), 1 << 20)
    await expect(publishArtefact(t.row, t.deps)).rejects.toThrow(/creds: a symbolic link/)
    expect(t.store.items.size).toBe(0)
  })

  it('a publish that loses the race to another one removes what it wrote', async () => {
    const t = setup({ 'index.html': 'x' })
    t.deps.commit = async () => false
    await expect(publishArtefact(t.row, t.deps)).rejects.toThrow(/same moment/)
    expect(t.store.items.size).toBe(0)
  })
})
