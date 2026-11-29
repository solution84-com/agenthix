/**
 * hq's conversation store (adr-0200; storage spec sections 3 and 6, security rules 4, 9 and 11): sealed at rest, written
 * only as new files, by ids alone, and removed whole.
 */
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {} }))
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 9).toString('base64')

import { ConversationStoreError, type ConversationItem } from '../folders'
import {
  conversationFileFacts, conversationItemVersion, listConversationItemFiles, readConversationFile, writeConversationFile,
} from '../files'
import { removeConversationFiles, removeConversationItems, removeUntilGone } from '../removal'
import { sweepConversationStore } from '../sweep'
import { ticketScopeOf } from '../ticketScope'

const storeRoot = () => path.join(fs.realpathSync(process.env.HQ_STORAGE_ROOT as string), 'conversations')
let n = 0
let item: ConversationItem
beforeEach(() => {
  n += 1
  item = { conversationId: `conv${n}`, kind: 'artefact', itemId: `art${n}` }
})
const itemDir = (i: ConversationItem) => path.join(storeRoot(), i.conversationId, i.kind === 'artefact' ? 'artefacts' : 'attachments', i.itemId)
const text = (s: string) => new TextEncoder().encode(s)
const allBytesUnder = (dir: string): Buffer[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? allBytesUnder(path.join(dir, e.name)) : [fs.readFileSync(path.join(dir, e.name))])

describe('a conversation file in hq\'s store @SC-2269', () => {
  it('is kept under the conversation\'s folder, by ids, as ciphertext with no name anyone gave', async () => {
    const secret = 'the board approved the merger on Tuesday'
    await writeConversationFile(item, 'notes/merger.txt', text(secret))
    const dir = itemDir(item)
    expect(fs.statSync(dir).isDirectory()).toBe(true)
    const names = fs.readdirSync(dir).sort()
    expect(names).toHaveLength(2)
    expect(names).toContain('key')
    expect(names.join()).not.toMatch(/merger|notes/)
    for (const bytes of allBytesUnder(path.join(storeRoot(), item.conversationId))) {
      expect(bytes.includes(Buffer.from(secret))).toBe(false)
      expect(bytes.includes(Buffer.from('merger'))).toBe(false)
    }
    expect(Buffer.from((await readConversationFile(item, 'notes/merger.txt')) as Uint8Array).toString()).toBe(secret)
  })

  it('does not open without hq\'s data key', async () => {
    await writeConversationFile(item, 'a.txt', text('hello'))
    const original = process.env.SECRETS_MASTER_KEY
    process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 1).toString('base64')
    try {
      await expect(readConversationFile(item, 'a.txt')).rejects.toBeInstanceOf(ConversationStoreError)
    } finally {
      process.env.SECRETS_MASTER_KEY = original
    }
  })

  it('is written new: a second write to the same path is refused and changes nothing', async () => {
    await writeConversationFile(item, 'index.html', text('<p>one</p>'))
    await expect(writeConversationFile(item, 'index.html', text('<p>two</p>'))).rejects.toMatchObject({ code: 'exists' })
    expect(Buffer.from((await readConversationFile(item, 'index.html')) as Uint8Array).toString()).toBe('<p>one</p>')
  })

  it('takes several first writes into a new item at once, under one key', async () => {
    const paths = ['index.html', 'style.css', 'images/a.png', 'images/b.png']
    await Promise.all(paths.map(p => writeConversationFile(item, p, text(p))))
    expect(await listConversationItemFiles(item)).toEqual([...paths].sort())
    for (const p of paths) expect(Buffer.from((await readConversationFile(item, p)) as Uint8Array).toString()).toBe(p)
  })

  it('streams a large file through, and lists an item\'s files by their paths', async () => {
    const big = Buffer.alloc(300_000, 7)
    async function* pieces() { for (let i = 0; i < big.length; i += 50_000) yield big.subarray(i, i + 50_000) }
    const facts = await writeConversationFile(item, 'images/big.bin', pieces())
    await writeConversationFile(item, 'index.html', text('x'))
    expect(facts.size).toBe(big.length)
    expect(await conversationFileFacts(item, 'images/big.bin')).toEqual(facts)
    expect(Buffer.from((await readConversationFile(item, 'images/big.bin')) as Uint8Array).equals(big)).toBe(true)
    expect(await listConversationItemFiles(item)).toEqual(['images/big.bin', 'index.html'])
  })

  it('refuses ids and paths that could be read as a way out', async () => {
    for (const bad of [{ ...item, conversationId: '..' }, { ...item, itemId: 'a/b' }, { ...item, kind: 'upload' as never }]) {
      await expect(writeConversationFile(bad, 'a.txt', text('x'))).rejects.toMatchObject({ code: 'invalid' })
    }
    for (const bad of ['../a', '/etc/passwd', 'a/../../b', '']) {
      await expect(writeConversationFile(item, bad, text('x'))).rejects.toMatchObject({ code: 'invalid' })
    }
  })

  it('never writes through a link planted in its folders', async () => {
    const outside = fs.mkdtempSync(path.join(path.dirname(storeRoot()), 'outside-'))
    fs.mkdirSync(path.join(storeRoot(), item.conversationId), { recursive: true })
    fs.symlinkSync(outside, path.join(storeRoot(), item.conversationId, 'artefacts'))
    await expect(writeConversationFile(item, 'a.txt', text('x'))).rejects.toMatchObject({ code: 'unreadable' })
    expect(fs.readdirSync(outside)).toEqual([])
  })

  it('gives a ticket a file\'s own key for one file, and the item\'s for its folder', async () => {
    await writeConversationFile(item, 'a.txt', text('a'))
    const file = await ticketScopeOf(item, 'a.txt')
    const folder = await ticketScopeOf(item)
    expect(file?.version).toBe((await conversationFileFacts(item, 'a.txt'))?.version)
    expect(folder?.version).toBe(await conversationItemVersion(item))
    expect(folder?.version).toMatch(/^key:[0-9a-f]{32}$/)
    expect(Buffer.from(file!.key).equals(Buffer.from(folder!.key))).toBe(false)
    expect(await ticketScopeOf(item, 'missing.txt')).toBeNull()
    expect(await ticketScopeOf({ ...item, itemId: 'none' })).toBeNull()
  })
})

describe('removing from hq\'s store', () => {
  it('removes a deleted conversation\'s whole folder', async () => {
    await writeConversationFile(item, 'a.txt', text('a'))
    await writeConversationFile({ ...item, kind: 'attachment', itemId: 'att' }, 'photo.png', text('png'))
    expect(await removeConversationFiles(item.conversationId)).toBe(true)
    expect(fs.existsSync(path.join(storeRoot(), item.conversationId))).toBe(false)
    expect(await readConversationFile(item, 'a.txt')).toBeNull()
  })

  it('removes given items\' folders and leaves the rest of the conversation', async () => {
    const other = { ...item, itemId: 'keep' }
    await writeConversationFile(item, 'a.txt', text('a'))
    await writeConversationFile(other, 'b.txt', text('b'))
    expect(await removeConversationItems([item])).toEqual([])
    expect(fs.existsSync(itemDir(item))).toBe(false)
    expect(await readConversationFile(other, 'b.txt')).not.toBeNull()
  })

  it('removes a link in place of a folder, never what it points at', async () => {
    const outside = fs.mkdtempSync(path.join(path.dirname(storeRoot()), 'kept-'))
    fs.writeFileSync(path.join(outside, 'precious.txt'), 'keep me')
    fs.mkdirSync(storeRoot(), { recursive: true })
    fs.symlinkSync(outside, path.join(storeRoot(), item.conversationId))
    expect(await removeConversationFiles(item.conversationId)).toBe(true)
    expect(fs.readFileSync(path.join(outside, 'precious.txt'), 'utf8')).toBe('keep me')
  })

  it('tries again until a removal goes through', async () => {
    let tries = 0
    const gone = new Promise<void>(resolve => {
      void removeUntilGone('a test folder', async () => { tries += 1; if (tries < 3) throw new Error('busy'); resolve(); return true }, [1, 1, 1])
    })
    await gone
    expect(tries).toBe(3)
  })
})

describe('hq\'s daily sweep of its store', () => {
  const old = (p: string) => { const t = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000); fs.utimesSync(p, t, t) }

  it('removes a conversation\'s folder with no record once it is a day old, and keeps a recorded or young one', async () => {
    const gone = { ...item, conversationId: `gone${n}` }
    const young = { ...item, conversationId: `young${n}` }
    const kept = { ...item, conversationId: `kept${n}` }
    for (const i of [gone, young, kept]) await writeConversationFile(i, 'a.txt', text('a'))
    old(path.join(storeRoot(), gone.conversationId))
    old(path.join(storeRoot(), kept.conversationId))
    fs.writeFileSync(path.join(storeRoot(), 'stray.txt'), 'x')
    old(path.join(storeRoot(), 'stray.txt'))

    const result = await sweepConversationStore({ conversationsRecorded: async ids => new Set(ids.filter(id => id === kept.conversationId)) })
    expect(fs.existsSync(path.join(storeRoot(), gone.conversationId))).toBe(false)
    expect(fs.existsSync(path.join(storeRoot(), young.conversationId))).toBe(true)
    expect(fs.existsSync(path.join(storeRoot(), kept.conversationId))).toBe(true)
    expect(fs.existsSync(path.join(storeRoot(), 'stray.txt'))).toBe(false)
    expect(result.conversations).toBeGreaterThanOrEqual(1)
  })

  it('removes an item\'s folder with no record when the items\' records are given', async () => {
    const orphan = { ...item, itemId: 'orphan' }
    await writeConversationFile(item, 'a.txt', text('a'))
    await writeConversationFile(orphan, 'a.txt', text('a'))
    old(itemDir(orphan))
    await sweepConversationStore({
      conversationsRecorded: async ids => new Set(ids),
      itemsRecorded: async (_c, _k, ids) => new Set(ids.filter(id => id === item.itemId)),
    })
    expect(fs.existsSync(itemDir(orphan))).toBe(false)
    expect(fs.existsSync(itemDir(item))).toBe(true)
  })
})
