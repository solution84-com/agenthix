/**
 * A stand-in hq, for the Site as it is released: it takes the Site's two lines and asks what a test asks it to. It also
 * writes files without pause, several projects at once, and keeps what the Site said of each.
 */
import { createHash, randomBytes } from 'node:crypto'
import http from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import { HQ_SITE_CHANNEL_PATH, HQ_SITE_CONTENT_PATH, SITE_PROTOCOL_VERSION, StreamMux, type HQConnectionMessage } from '@agenthix/core'
import { ContentStream } from '../../../site/src/server/hq/content/contentStream'
import { answers, askOne } from './socket'

const PORT = 8080
const PING_MS = 5_000
type Written = { project: string; name: string; sha: string; at: number; ms: number; error?: string }

let channel: WebSocket | null = null
let siteId = ''
let mux: StreamMux | null = null
const waiting = new Map<string, (msg: HQConnectionMessage) => void>()
let nextId = 1

async function ask(method: string, params: unknown): Promise<unknown> {
  if (!channel) throw new Error('The Site is not connected')
  const requestId = String(nextId++)
  const answer = new Promise<HQConnectionMessage>(resolve => { waiting.set(requestId, resolve) })
  channel.send(JSON.stringify({ version: SITE_PROTOCOL_VERSION, type: 'channel.request', siteId, requestId, payload: { method, params } }))
  const { type, payload } = await answer
  if (type === 'channel.error') throw new Error((payload as { message: string }).message)
  return payload
}

async function upload(project: string, name: string, bytes: Buffer): Promise<void> {
  if (!mux) throw new Error('The Site is not connected')
  const stream = ContentStream.open(mux, 'location.uploadFile', { loc: { ownerType: 'project', ownerId: project }, folder: '', name, size: bytes.length })
  stream.end(bytes)
  for await (const _ of stream) { /* its answer: the name it was written under */ }
}

const written: Written[] = []
let writing = false
let writers: Promise<unknown> = Promise.resolve()

/** One small file and one large one after another, never waiting for another project's. */
async function write(project: string): Promise<void> {
  for (let n = 0; writing; n++) {
    const name = `${project}-${Date.now()}-${n}.txt`
    const bytes = Buffer.from(randomBytes(n % 2 ? 500_000 : 200).toString('hex'))
    const at = Date.now()
    const end = (error?: string) => written.push({ project, name, sha: createHash('sha256').update(bytes).digest('hex'), at, ms: Date.now() - at, ...(error ? { error } : {}) })
    try {
      if (n % 2) await upload(project, name, bytes)
      else await ask('location.seedFiles', { loc: { ownerType: 'project', ownerId: project }, files: [{ relPath: name, content: bytes.toString(), ifAbsent: true }] })
      end()
    } catch (err) {
      end(err instanceof Error ? err.message : String(err))
    }
    await new Promise(r => setTimeout(r, 50))
  }
}

const does: Record<string, (ask: Record<string, unknown>) => Promise<unknown>> = {
  ask: async ({ method, params }) => ({ answer: await ask(method as string, params) ?? null }),
  connected: async () => ({ connected: channel !== null && mux !== null }),
  async write({ projects }) {
    written.length = 0
    writing = true
    writers = Promise.all((projects as string[]).map(write))
    return {}
  },
  async written({ stop }) {
    if (stop) {
      writing = false
      await writers
    }
    return { written, now: Date.now() }
  },
}

function serve(): void {
  const server = http.createServer((_req, res) => { res.writeHead(404).end() })
  const lines = new WebSocketServer({ noServer: true })
  server.on('upgrade', (req, socket, head) => lines.handleUpgrade(req, socket, head, ws => {
    const path = (req.url ?? '').split('?')[0]
    const beat = setInterval(() => {
      if (path === HQ_SITE_CHANNEL_PATH) ws.send(JSON.stringify({ version: SITE_PROTOCOL_VERSION, type: 'ping', siteId, payload: {} }))
      else ws.ping()
    }, PING_MS)
    ws.on('error', () => {})
    if (path === HQ_SITE_CHANNEL_PATH) {
      channel = ws
      siteId = String(Object.entries(req.headers).find(([k]) => /site-id$/.test(k))?.[1] ?? 'site')
      ws.on('message', raw => {
        const msg = JSON.parse(raw.toString()) as HQConnectionMessage
        if (msg.replyTo) { waiting.get(msg.replyTo)?.(msg); waiting.delete(msg.replyTo) }
      })
    } else if (path === HQ_SITE_CONTENT_PATH) {
      const own = mux = new StreamMux('opener', {
        sendText: text => { ws.send(text) },
        sendBinary: bytes => new Promise((resolve, reject) => { ws.send(bytes, err => (err ? reject(err) : resolve())) }),
      })
      ws.on('message', (data, isBinary) => (isBinary ? own.receiveBinary(data as Buffer) : own.receiveText(data.toString())))
      ws.on('close', () => own.closeAll('disconnected', 'The Site is gone'))
    }
    ws.on('close', () => {
      clearInterval(beat)
      if (channel === ws) {
        channel = null
        for (const answer of waiting.values()) answer({ type: 'channel.error', payload: { message: 'The Site is gone' } } as HQConnectionMessage)
        waiting.clear()
      }
    })
  }))
  server.listen(PORT, () => answers(does))
}

if (process.argv[2] === 'serve') serve()
else askOne(process.argv[3]!)
