import { randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ContentStream } from '../../hq/content/contentStream'
import type { ContentHandler } from '../../hq/content/contentMethods'
import type { ChannelMethod } from '../../hq/channelMethods'
import { homesNow, setHomes } from '../homes'
import { HomeLine } from '../homeLine'
import { FilesNotReached, HomeLinks } from '../homeLinks'
import { linkToken } from '../linkFrames'

let root: string
let links: HomeLinks
let line: HomeLine | null
let port: number
let hq: 'connected' | 'disconnected'
const events: unknown[] = []
const opened = vi.fn()

beforeEach(async () => {
  vi.stubEnv('SECRETS_MASTER_KEY', randomBytes(32).toString('base64'))
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'home-line-'))
  await fs.mkdir(path.join(root, 'run'))
  hq = 'disconnected'
  events.length = 0
  opened.mockClear()
  setHomes({ p2: 'agenthix-2' })
  links = new HomeLinks({ siteId: 'site-1', hqState: () => hq, sendEvent: (event, data) => events.push([event, data]), quietMs: 400, asks: {
    double: async n => (n as number) * 2, break: async () => { throw new Error('It broke') }, never: () => new Promise(() => {}),
  } })
  port = await links.listen(0, '127.0.0.1')
})
afterEach(async () => {
  line?.stop()
  line = null
  links.stop()
  setHomes({})
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

async function connected(methods: Record<string, ChannelMethod> = {}, streams: Record<string, ContentHandler> = {}) {
  line = new HomeLine({ address: `127.0.0.1:${port}`, machine: 'agenthix-2', root, methods: () => methods, streams: () => streams, onHqOpen: opened, beatMs: 50 })
  expect(await line.start()).toBe('site-1')
  return line
}
const answering = () => vi.waitFor(() => expect(links.ready().has('agenthix-2')).toBe(true))

it("asks the Site's own process for what only it can do, and hears of a cut @SC-2637", async () => {
  const l = await connected()
  expect(await l.ask('double', 4)).toBe(8)
  await expect(l.ask('break', {})).rejects.toThrow('It broke')
  await expect(l.ask('other', {})).rejects.toThrow('does not know how')
  const never = l.ask('never', {})
  l.stop()
  await expect(never).rejects.toThrow('closed')
  await expect(l.ask('double', 4)).rejects.toThrow('not open')
})

it('gives work to a process only once it is ready, and has it answer @SC-2637', async () => {
  const l = await connected({ add: async p => (p as { a: number }).a + 1, fail: async () => { throw new Error('No such file') }, nothing: async () => undefined })
  await new Promise(r => setTimeout(r, 120))
  await expect(links.request('agenthix-2', 'add', { a: 1 }, {})).rejects.toThrow(FilesNotReached)
  l.open()
  await answering()
  expect(await links.request('agenthix-2', 'add', { a: 1 }, {})).toBe(2)
  expect(await links.request('agenthix-2', 'nothing', {}, {})).toBeNull()
  await expect(links.request('agenthix-2', 'fail', {}, {})).rejects.toThrow('No such file')
  await expect(links.request('agenthix-2', 'toString', {}, {})).rejects.toThrow('Unknown method')
  await expect(links.request('agenthix-3', 'add', { a: 1 }, {})).rejects.toThrow(FilesNotReached)
})

it("refuses at once while the machine's files don't answer, and takes work again when they do @SC-2637", async () => {
  (await connected({ add: async () => 1 })).open()
  await answering()
  await fs.rename(path.join(root, 'run'), path.join(root, 'gone'))
  await vi.waitFor(() => expect(links.ready().size).toBe(0))
  await expect(links.request('agenthix-2', 'add', {}, {})).rejects.toThrow("can't be reached right now")
  await fs.rename(path.join(root, 'gone'), path.join(root, 'run'))
  await answering()
})

it('says of a request that was cut off that it may have been done, and never sends it again @SC-2637', async () => {
  const asked = vi.fn(() => new Promise(() => {}))
  const l = await connected({ write: asked })
  l.open()
  await answering()
  const cut = expect(links.request('agenthix-2', 'write', {}, {})).rejects.toThrow('may or may not have been made')
  await vi.waitFor(() => expect(asked).toHaveBeenCalled())
  ;(l as unknown as { ws: { terminate(): void } }).ws.terminate()
  await cut
  await vi.waitFor(() => expect(links.ready().size).toBe(1), 4_000)
  expect(asked).toHaveBeenCalledTimes(1)
})

it('says so too when the process is there and its files stopped answering @SC-2637', async () => {
  (await connected({ write: () => new Promise(() => {}) })).open()
  await answering()
  const cut = expect(links.request('agenthix-2', 'write', {}, {})).rejects.toThrow('may or may not have been made')
  await fs.rename(path.join(root, 'run'), path.join(root, 'gone'))
  await cut
})

it('takes no line from anyone but a process of this Site @SC-2637', async () => {
  const { default: WebSocket } = await import('ws')
  const status = (headers: Record<string, string>) => new Promise(resolve => {
    new WebSocket(`ws://127.0.0.1:${port}/home`, { headers }).on('unexpected-response', (_q, res) => resolve(res.statusCode)).on('open', () => resolve('open')).on('error', () => {})
  })
  expect(await status({ 'x-agenthix-machine': 'agenthix-2', 'x-agenthix-version': 'dev' })).toBe(401)
  expect(await status({ 'x-agenthix-machine': 'agenthix-3', 'x-agenthix-version': 'dev', authorization: `Bearer ${linkToken('agenthix-2')}` })).toBe(401)
  expect(await status({ 'x-agenthix-machine': 'agenthix-2', 'x-agenthix-version': '0.0.1', authorization: `Bearer ${linkToken('agenthix-2')}` })).toBe(426)
})

it("tells it where every project is before a request that depends on it, and carries its word to hq @SC-2637", async () => {
  const seen: unknown[] = []
  const l = await connected({ where: async () => { seen.push(homesNow()) } })
  l.open()
  await answering()
  links.tellHomes({ p2: 'agenthix-2', p9: 'agenthix-2' })
  await links.request('agenthix-2', 'where', {}, {})
  expect(seen).toEqual([{ p2: 'agenthix-2', p9: 'agenthix-2' }])
  expect(l.state()).toBe('disconnected')
  hq = 'connected'
  links.hqOpened()
  await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(1))
  expect(l.state()).toBe('connected')
  l.sendEvent('run.status' as never, { runId: 'r1' } as never)
  await vi.waitFor(() => expect(events).toEqual([['run.status', { runId: 'r1' }]]))
})

it('carries a stream both ways, whole, and its failure @SC-2637', async () => {
  const { StreamMux } = await import('@agenthix/core')
  const { ContentStream: Stream } = await import('../../hq/content/contentStream')
  ;(await connected({}, {
    echo: async (stream, params) => {
      const got: Buffer[] = []
      for await (const chunk of stream.iterator({ destroyOnReturn: false })) got.push(chunk as Buffer)
      stream.end(Buffer.concat([Buffer.from((params as { say: string }).say), ...got]))
    },
    fails: async () => { throw new Error('No such file') },
  })).open()
  await answering()
  // The line hq's streams come on: its two ends, joined here.
  const bytes = randomBytes(3 * 1024 * 1024)
  let site!: InstanceType<typeof StreamMux>
  const far: InstanceType<typeof StreamMux> = new StreamMux('opener', { sendText: t => site.receiveText(t), sendBinary: async b => { site.receiveBinary(Buffer.from(b)) } })
  site = new StreamMux('server', { sendText: t => far.receiveText(t), sendBinary: async b => { far.receiveBinary(Buffer.from(b)) } })
  site.onOpen = (id, method, params) => {
    const { stream, events: heard } = Stream.attach(site, id)
    site.accept(id, heard)
    links.serve('agenthix-2', method, stream, params).catch((err: Error) => { site.fail(id, 'handler_failed', err.message); stream.destroy() })
  }
  const read = async (stream: ContentStream) => { const got: Buffer[] = []; for await (const c of stream) got.push(c as Buffer); return Buffer.concat(got) }
  const asked = Stream.open(far, 'echo', { say: 'hello' })
  asked.end(bytes)
  expect((await read(asked)).equals(Buffer.concat([Buffer.from('hello'), bytes]))).toBe(true)
  await expect(read(Stream.open(far, 'fails', {}))).rejects.toThrow('No such file')
})

it('counts a machine as away once it has not answered for a while, and says at once when it is and when it is back @SC-2637', async () => {
  const changed = vi.fn()
  links.stop()
  links = new HomeLinks({ siteId: 'site-1', hqState: () => hq, sendEvent: () => {}, quietMs: 200, awayAfterMs: 300, onAwayChanged: changed })
  port = await links.listen(0, '127.0.0.1')
  setHomes({ p2: 'agenthix-2', p3: 'agenthix-2', p4: 'agenthix-3' })
  ;(await connected({ add: async () => 1 })).open()
  await answering()
  expect(links.away()).toEqual([])
  // One that never called counts from the start.
  await vi.waitFor(() => expect(links.away().map(m => m.machine)).toEqual(['agenthix-3']))
  await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1))

  await fs.rename(path.join(root, 'run'), path.join(root, 'gone'))
  await vi.waitFor(() => expect(links.away().find(m => m.machine === 'agenthix-2')?.projectIds).toEqual(['p2', 'p3']), 3_000)
  await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2))
  await fs.rename(path.join(root, 'gone'), path.join(root, 'run'))
  await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(3), 5_000)
  expect(links.away().map(m => m.machine)).toEqual(['agenthix-3'])
})

it('says so too when a request was refused and the machine is back before it counted as away @SC-2637', async () => {
  const changed = vi.fn()
  links.stop()
  links = new HomeLinks({ siteId: 'site-1', hqState: () => hq, sendEvent: () => {}, quietMs: 200, onAwayChanged: changed })
  port = await links.listen(0, '127.0.0.1')
  await expect(links.request('agenthix-2', 'add', {}, {})).rejects.toThrow(FilesNotReached)
  ;(await connected({ add: async () => 1 })).open()
  await answering()
  await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1), 3_000)
})
