/**
 * Conversations' files, served by hq's relay from hq's conversation store (adr-0200; storage spec security rules 11
 * and 12): only what a ticket names, opened with the key it carries, from the store's own folder and nothing else of
 * hq's storage.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { sealTicketKey, sealedFileOf } from '@agenthix/core/sealed-files'
import { openConversationStore, type ConversationStore } from '../conversations/conversationStore'
import { openUploadFolder } from '../uploads/uploadFolder'
import { ask, startRelay, type Harness } from '../test/harness'
import { makeSigner } from '../test/signer'
import { uploadTicketClaims } from '../test/signer'
import { RELAY_SECRET, linkSync, makeConversationsOnDisk, symlinkSync, type ConversationsOnDisk, type Item } from '../test/conversationsOnDisk'

let disk: ConversationsOnDisk
let store: ConversationStore
let relay: Harness
const page: Item = { conversation: 'c1', kind: 'artefact', item: 'a1' }
const photo: Item = { conversation: 'c1', kind: 'attachment', item: 'p1' }
const BIG = Buffer.from(Array.from({ length: 200_000 }, (_, i) => i % 251))

beforeAll(async () => {
  disk = makeConversationsOnDisk()
  const opened = openConversationStore(disk.root)
  if (!opened.ok) throw new Error(opened.problem)
  store = opened.store
  await disk.put(page, 'index.html', '<h1>Quarterly plan</h1>')
  await disk.put(page, 'images/chart.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]))
  await disk.put(photo, 'checkout-bug.png', BIG)
})
afterAll(() => disk.remove())
afterEach(async () => { await relay?.close() })

const start = (over: Parameters<typeof startRelay>[0] = {}) =>
  startRelay({ conversations: store, secret: RELAY_SECRET, ...over }).then(r => { relay = r })
const ticket = async (item: Item, filePath: string | undefined, over: Record<string, unknown> = {}, keyOver = {}) =>
  relay.signer.sign(await disk.claims(item, filePath, over, keyOver))

describe('a conversation file on hq\'s relay @SC-2245 @SC-2247', () => {
  it('is kept sealed: the store\'s bytes are ciphertext @SC-2269', async () => {
    const raw = readFileSync(await disk.diskPath(page, 'index.html'))
    expect(raw.includes(Buffer.from('Quarterly'))).toBe(false)
    expect(path.basename(await disk.diskPath(page, 'index.html'))).not.toContain('index')
  })

  it('serves one file\'s bytes, unsealed, on its ticket', async () => {
    await start()
    const a = await ask(relay.port, `/t/${await ticket(page, 'index.html')}`)
    expect(a.status).toBe(200)
    expect(a.body.toString()).toBe('<h1>Quarterly plan</h1>')
    expect(a.headers['content-type']).toMatch(/^text\/html/)
    expect(a.headers['content-length']).toBe('23')
    expect(a.headers['content-security-policy']).toBe('sandbox')
    expect(a.headers['cache-control']).toBe('private, no-store')
    const image = await ask(relay.port, `/t/${await ticket(photo, 'checkout-bug.png')}`)
    expect([image.status, image.headers['cache-control']]).toEqual([200, 'private, no-store'])
  })

  it('serves a range across chunks, and the whole of a large file', async () => {
    await start()
    const t = await ticket(photo, 'checkout-bug.png')
    const ranged = await ask(relay.port, `/t/${t}`, { headers: { Range: 'bytes=65530-65545' } })
    expect(ranged.status).toBe(206)
    expect(ranged.body.equals(BIG.subarray(65530, 65546))).toBe(true)
    expect(ranged.headers['content-range']).toBe(`bytes 65530-65545/${BIG.length}`)
    const whole = await ask(relay.port, `/t/${t}`)
    expect(whole.body.equals(BIG)).toBe(true)
  })

  it('serves a folder ticket\'s files by their path, so a page\'s relative files load', async () => {
    await start()
    const t = await ticket(page, undefined)
    // A page's HTML comes with the platform's guard first (pageServing.ts), then its own bytes as published.
    expect((await ask(relay.port, `/t/${t}/index.html`)).body.toString()).toMatch(/^<script>.*<\/script><h1>Quarterly plan<\/h1>$/s)
    const img = await ask(relay.port, `/t/${t}/images/chart.png`)
    expect(img.status).toBe(200)
    expect(img.headers['content-type']).toBe('image/png')
    expect((await ask(relay.port, `/t/${t}/images/missing.png`)).status).toBe(404)
  })

  it("answers an artefact opened whole with the page policy: scripts in a sandbox, requests to its own address only (adr-0202)", async () => {
    await start()
    const t = await ticket(page, undefined)
    const policy = String((await ask(relay.port, `/t/${t}/index.html`)).headers['content-security-policy'])
    expect(policy).toContain('sandbox allow-scripts')
    expect(policy).toContain("connect-src 'self'")
    expect(policy).toContain("form-action 'none'")
    expect(policy).toContain("frame-ancestors 'self' https://hq.example.com")
    expect(policy).not.toMatch(/allow-same-origin|allow-popups|allow-forms|allow-top-navigation/)
    expect((await ask(relay.port, `/t/${t}/index.html`)).headers['x-dns-prefetch-control']).toBe('off')
    // A page's own cross-origin reads (its frame's origin is opaque) are answered for `Origin: null` alone.
    expect((await ask(relay.port, `/t/${t}/images/chart.png`, { headers: { Origin: 'null' } })).headers['access-control-allow-origin']).toBe('null')
    expect((await ask(relay.port, `/t/${t}/images/chart.png`, { headers: { Origin: 'https://evil.example' } })).headers['access-control-allow-origin']).toBeUndefined()
    // One file, and every attachment, keep the plain answer's policy: no script at all.
    expect((await ask(relay.port, `/t/${await ticket(page, 'index.html')}`)).headers['content-security-policy']).toBe('sandbox')
  })

  it('opens nothing on a forged or expired ticket @SC-2274', async () => {
    await start()
    const forged = makeSigner('hq-key-1').sign(await disk.claims(page, 'index.html'))
    expect((await ask(relay.port, `/t/${forged}`)).status).toBe(403)
    const now = Math.floor(Date.now() / 1000)
    const expired = await ticket(page, 'index.html', { iat: now - 600, exp: now - 300 })
    expect((await ask(relay.port, `/t/${expired}`)).body.toString()).toMatch(/expired/)
  })

  it('opens nothing for another item, or with a key lifted from another ticket', async () => {
    await start()
    // A ticket naming the photo but carrying the page's key: the key was sealed for the page, so it does not open.
    const pageKeyed = await disk.claims(page, 'index.html')
    const lifted = await relay.signer.sign({ ...(await disk.claims(photo, 'checkout-bug.png')), key: pageKeyed.key })
    expect((await ask(relay.port, `/t/${lifted}`)).status).toBe(404)
    // A key sealed for this ticket, but the wrong item's key inside it: the file does not open under it.
    const wrongKey = await ticket(photo, 'checkout-bug.png', {}, { key: disk.itemKey(page) })
    expect((await ask(relay.port, `/t/${wrongKey}`)).status).toBe(404)
    // A one-file ticket for the page opens nothing beside it.
    const one = await ticket(page, 'index.html')
    expect((await ask(relay.port, `/t/${one}/images/chart.png`)).status).toBe(404)
  })

  it('opens nothing outside the folder a ticket names', async () => {
    await start()
    const t = await ticket(page, undefined)
    for (const p of ['../p1/checkout-bug.png', '%2e%2e/p1/checkout-bug.png', '..%2Fkey', 'images/..%2F..%2Fkey', 'key', '.', 'a//b', '%00']) {
      expect((await ask(relay.port, `/t/${t}/${p}`)).status, p).toBe(404)
    }
    // The folder's own address answers the platform's wrapper only (pageServing.ts), never a file of the folder.
    const bare = await ask(relay.port, `/t/${t}`)
    expect(bare.body.toString()).not.toContain('Quarterly')
    expect(String(bare.headers['content-security-policy'])).toContain('frame-src files.example.com/t/;')
    // An attachment's folder has no wrapper.
    expect((await ask(relay.port, `/t/${await ticket(photo, undefined)}`)).status).toBe(404)
  })

  it('cannot reach hq\'s other storage, and an upload ticket cannot reach the store', async () => {
    const uploads = openUploadFolder(disk.storage)
    if (!uploads.ok) throw new Error(uploads.problem)
    await start({ uploads: uploads.folder })
    // A conversation ticket whose ids are a path into hq's storage is not a ticket at all.
    const sneaky = await relay.signer.sign({ ...(await disk.claims(page, 'index.html')), conversation: '..', item: 'tasks' })
    expect((await ask(relay.port, `/t/${sneaky}`)).status).toBe(403)
    // The relay serves the store from its own folder: given only hq's storage as its store, nothing of it opens.
    await relay.close()
    const wrongStore = openConversationStore(disk.storage)
    if (!wrongStore.ok) throw new Error(wrongStore.problem)
    await start({ conversations: wrongStore.store, uploads: uploads.folder })
    expect((await ask(relay.port, `/t/${await ticket(page, 'index.html')}`)).status).toBe(404)
    // No upload path names the conversation store.
    const intoStore = relay.signer.sign(uploadTicketClaims('/files/task/../conversations/c1', '1:1'))
    expect((await ask(relay.port, `/t/${intoStore}`)).status).toBe(403)
  })

  it('opens nothing reached through a link, nor a file with a second hard link', async () => {
    const linked: Item = { conversation: 'c2', kind: 'artefact', item: 'a1' }
    await disk.put(linked, 'index.html', 'linked')
    // The conversation's folder swapped for a link to another conversation's: c3 leads to c2's files.
    symlinkSync(path.join(disk.root, 'c2'), path.join(disk.root, 'c3'))
    await start()
    const claims = await disk.claims(linked, 'index.html')
    const fileKey = (await sealedFileOf(disk.itemKey(linked), 'index.html')).fileKey
    const binding = { conversation: 'c3', kind: 'artefact' as const, item: 'a1', path: 'index.html', relay: 'relay-1', person: 'person-1', version: claims.version as string }
    const t = relay.signer.sign({ ...claims, conversation: 'c3', key: await sealTicketKey(RELAY_SECRET, fileKey, binding) })
    expect((await ask(relay.port, `/t/${t}`)).status).toBe(404)
    // The same ticket for c2 itself opens: what was refused was the link.
    expect((await ask(relay.port, `/t/${relay.signer.sign(claims)}`)).status).toBe(200)

    const hard: Item = { conversation: 'c4', kind: 'artefact', item: 'a1' }
    await disk.put(hard, 'index.html', 'hard')
    linkSync(await disk.diskPath(hard, 'index.html'), path.join(disk.base, 'second-name'))
    expect((await ask(relay.port, `/t/${await ticket(hard, 'index.html')}`)).status).toBe(404)
  })

  it('refuses a file changed since its ticket, and a folder made again under the same id', async () => {
    await start()
    const t = await ticket(page, undefined)
    const keyFile = path.join(disk.root, 'c1', 'artefacts', 'a1', 'key')
    const kept = readFileSync(keyFile)
    writeFileSync(keyFile, Buffer.alloc(61, 3))
    try {
      expect((await ask(relay.port, `/t/${t}/index.html`)).status).toBe(409)
    } finally {
      writeFileSync(keyFile, kept)
    }
    const stale = await ticket(page, 'index.html', { version: '1:1' })
    expect((await ask(relay.port, `/t/${stale}`)).status).toBe(409)
  })

  it('answers 503 when no store is mounted, and takes no path after any other ticket', async () => {
    await start({ conversations: null })
    expect((await ask(relay.port, `/t/${await ticket(page, 'index.html')}`)).status).toBe(503)
    const site = relay.signer.sign({ ...uploadTicketClaims('/files/task/t1/a1/notes.txt', '1:1') })
    expect((await ask(relay.port, `/t/${site}/x`)).status).toBe(404)
  })
})
