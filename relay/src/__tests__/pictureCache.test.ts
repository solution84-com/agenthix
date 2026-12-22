/**
 * What a browser may keep: hq's own pictures until the ticket in their address expires, and nothing else. A picture is
 * known by the path hq signed, so an image attached to a task is not one.
 */
import { writeFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { keepUntilTicketExpires } from '../http/responseHeaders'
import { openUploadFolder, type UploadFolder } from '../uploads/uploadFolder'
import { APP_HOST, APP_ORIGIN, ask, startRelay, type Harness } from '../test/harness'
import { uploadTicketClaims } from '../test/signer'
import { makeUploadsOnDisk, type UploadsOnDisk } from '../test/uploadsOnDisk'

const FACE = '/agents/ag1/images/face.png'
const LOGO = '/org/images/logo.png'
const PHOTO = '/files/task/t1/a1/photo.png'
const NOW = 1_793_000_000
const NOT_KEPT = 'private, no-store'

let disk: UploadsOnDisk
let folder: UploadFolder
let relay: Harness

beforeAll(() => {
  disk = makeUploadsOnDisk()
  writeFileSync(path.join(disk.root, 'tasks/t1/a1/photo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 2]))
  const opened = openUploadFolder(disk.root)
  if (!opened.ok) throw new Error(opened.problem)
  folder = opened.folder
})
afterAll(() => disk.remove())
afterEach(async () => { await relay?.close() })

const start = async (nowMs = NOW * 1000) => { relay = await startRelay({ uploads: folder, now: () => nowMs }) }
const ticket = (file: string, over: Record<string, unknown> = {}) =>
  relay.signer.sign(uploadTicketClaims(file, disk.version(file), { iat: NOW, exp: NOW + 300, ...over }))
const cacheOf = async (file: string, o: Parameters<typeof ask>[2] = {}, over: Record<string, unknown> = {}) => {
  const a = await ask(relay.port, `/t/${ticket(file, over)}`, o)
  return [a.status, a.headers['cache-control']]
}

describe('a picture of hq\'s, kept by the browser @SC-1479', () => {
  it('is kept for the time left on its ticket', async () => {
    await start()
    expect(await cacheOf(FACE)).toEqual([200, 'private, max-age=300, immutable'])
    expect(await cacheOf(LOGO, {}, { person: null })).toEqual([200, 'private, max-age=300, immutable'])
    await relay.close()
    await start(NOW * 1000 + 240_500)
    expect(await cacheOf(FACE)).toEqual([200, 'private, max-age=59, immutable'])
  })

  it('is kept the same for a HEAD, a range and on hq\'s own address', async () => {
    await start()
    expect(await cacheOf(FACE, { method: 'HEAD' })).toEqual([200, 'private, max-age=300, immutable'])
    expect(await cacheOf(FACE, { headers: { Range: 'bytes=0-1' } })).toEqual([206, 'private, max-age=300, immutable'])
    const bare = await ask(relay.port, `/relay/t/${ticket(FACE)}`, { host: APP_HOST })
    expect([bare.status, bare.headers['cache-control']]).toEqual([200, 'private, max-age=300, immutable'])
  })

  it('is kept a day at most, and not at all with no whole second left', () => {
    const kept = (exp: number) => {
      const set: unknown[] = []
      keepUntilTicketExpires({ setHeader: (name: string, value: string) => set.push([name, value]) } as unknown as ServerResponse, exp, NOW * 1000 + 500)
      return set
    }
    expect(kept(NOW + 7 * 86_400)).toEqual([['Cache-Control', 'private, max-age=86400, immutable']])
    expect(kept(NOW + 1)).toEqual([])
  })

  it('is not kept when it is refused: expired, changed, missing, a range outside it', async () => {
    await start()
    expect(await cacheOf(FACE, {}, { iat: NOW - 300, exp: NOW })).toEqual([403, NOT_KEPT])
    expect(await cacheOf(FACE, {}, { version: '1:1' })).toEqual([409, NOT_KEPT])
    expect(await cacheOf(FACE, { headers: { Range: 'bytes=900-' } })).toEqual([416, NOT_KEPT])
    const missing = relay.signer.sign(uploadTicketClaims('/agents/ag1/images/gone.png', '1:1', { iat: NOW, exp: NOW + 300 }))
    const gone = await ask(relay.port, `/t/${missing}`)
    expect([gone.status, gone.headers['cache-control']]).toEqual([404, NOT_KEPT])
  })
})

describe('everything else, never kept @SC-1479', () => {
  it('is a task attachment, an image among them, whole or in part', async () => {
    await start()
    expect(await cacheOf(PHOTO)).toEqual([200, NOT_KEPT])
    expect(await cacheOf(PHOTO, { headers: { Range: 'bytes=0-1' } })).toEqual([206, NOT_KEPT])
    expect(await cacheOf('/files/task/t1/a1/notes.txt', {}, { purpose: 'download' })).toEqual([200, NOT_KEPT])
  })

  it('is a preflight, a path that is no ticket and the health check', async () => {
    await start()
    const preflight = await ask(relay.port, `/t/${ticket(FACE)}`, { method: 'OPTIONS', headers: { Origin: APP_ORIGIN } })
    expect([preflight.status, preflight.headers['cache-control']]).toEqual([204, NOT_KEPT])
    for (const at of ['/t/nothing', '/health']) expect((await ask(relay.port, at)).headers['cache-control'], at).toBe(NOT_KEPT)
  })
})
