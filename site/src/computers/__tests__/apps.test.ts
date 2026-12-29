/** An app in a Computer as a browser reaches it: hq's ticket, the Site, its door, and the Computer's own program, which carries each connection. */
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { duplexPair, type Duplex } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WebSocketServer } from 'ws'
import { appHolder, createAppResponseHeadReader, createAppWsReader, encodeAppWsMessage, newAppId, type AppRequestHead, type AppTicketClaims } from '@agenthix/core'

vi.mock('#db', () => ({ prisma: {} }))

import type { ContentStream } from '../../server/hq/content/contentStream'
import { letIn, serveComputerApp } from '../apps'
import { Carries } from '../carries'
import { ComputersDoor } from '../door'
import { Errands } from '../errands'
import { computerGit } from '../git'
import { NotAllowed } from '../hqAsk'

const SECRET = 'made-by-itself-and-long'
const PROGRAM = path.resolve(import.meta.dirname, '../../../../computer/system/usr/local/lib/agenthix/computer-work.mjs')
let door: ComputersDoor
let url: string
let home: string
let program: ChildProcess
let carries: Carries
let app: http.Server
let sockets: WebSocketServer
let port: number

beforeEach(async () => {
  app = http.createServer((req, res) => {
    if (req.url === '/large') return void res.end(Buffer.alloc(3_000_000, 'x'))
    let sent = ''
    req.on('data', d => { sent += d }).on('end', () => res.writeHead(201, { 'x-app': 'yes' }).end(`${req.method} ${req.url} ${req.headers.host} ${sent}`))
  })
  sockets = new WebSocketServer({ server: app })
  sockets.on('connection', s => s.on('message', m => s.send(`heard ${String(m)}`)))
  port = await new Promise(resolve => app.listen(0, 'localhost', () => resolve((app.address() as AddressInfo).port)))
  const errands = new Errands(300)
  carries = new Carries(errands, 5000, 3)
  door = new ComputersDoor({
    ask: async (a) => {
      if (a.ask !== 'work' || a.computerId !== 'c1') throw new NotAllowed('No.', 403)
      return { projectId: 'p1', kept: [] }
    },
    entered: () => Promise.resolve(),
    repositories: async () => [], git: computerGit, errands, carries,
  })
  url = `http://127.0.0.1:${await door.listen(0, '127.0.0.1')}`
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'computer-home-'))
  fs.writeFileSync(path.join(home, '.agenthix.json'), JSON.stringify({ site: url, computerId: 'c1', secret: SECRET }))
  program = spawn(process.execPath, [PROGRAM], { env: { PATH: process.env.PATH, HOME: home }, stdio: 'ignore' })
})
afterEach(() => {
  program.kill('SIGKILL')
  door.stop()
  sockets.close()
  app.close()
  app.closeAllConnections()
  fs.rmSync(home, { recursive: true, force: true })
})

let signed = 0
const claimsFor = (appId: string, siteTicket: string, person = 'ana') => ({ jti: `t${signed++}`, person, appId, livePreviewId: appHolder('c1'), siteTicket, exp: Date.now() / 1000 + 60 }) as AppTicketClaims
async function entered() {
  const appId = newAppId()
  const answer = await letIn({ computerId: 'c1', appId, port, person: 'ana' }, carries)
  if (!('ticket' in answer)) throw new Error(answer.refused)
  return { appId, ticket: answer.ticket, claims: claimsFor(appId, answer.ticket) }
}
const request = (of: Partial<AppRequestHead> = {}): AppRequestHead => ({ method: 'GET', target: '/', headers: [], ...of })

function open(claims: AppTicketClaims, asks: AppRequestHead): Duplex {
  const [browser, site] = duplexPair()
  void serveComputerApp(site as unknown as ContentStream, asks, claims, carries)
  return browser
}
async function answered(browser: Duplex): Promise<{ head: unknown; body: string }> {
  const reader = createAppResponseHeadReader()
  let head: unknown = null
  let body = ''
  for await (const chunk of browser) {
    if (head) { body += String(chunk); continue }
    const read = reader.push(chunk as Buffer) as { head?: unknown; rest?: Uint8Array }
    if (read.head) [head, body] = [read.head, Buffer.from(read.rest ?? []).toString()]
  }
  return { head, body }
}
const asks = (claims: AppTicketClaims, of: Partial<AppRequestHead> = {}, sends = '') => {
  const browser = open(claims, request(of))
  browser.end(sends)
  return answered(browser)
}

describe('an app in a Computer @SC-2644', () => {
  it('answers through the Site, request after request on one entry', async () => {
    const { claims } = await entered()
    const first = await asks(claims, { method: 'POST', target: '/save?x=1' }, 'the form')
    expect(first).toMatchObject({ head: { status: 201 }, body: `POST /save?x=1 localhost:${port} the form` })
    // More than once: an answer cut short at its end shows only now and then.
    for (let i = 0; i < 25; i++) expect((await asks(claims, { target: '/large' })).body.length).toBe(3_000_000)
  })

  it('answers more at once than it carries at once', async () => {
    const { claims } = await entered()
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => asks(claims, { target: `/${i}` })))
    expect(all.map(a => a.body.split(' ')[1])).toEqual(Array.from({ length: 12 }, (_, i) => `/${i}`))
  })

  it('carries a WebSocket both ways', async () => {
    const { claims } = await entered()
    const browser = open(claims, request({ target: '/live', websocket: { protocols: [] } }))
    const heads = createAppResponseHeadReader()
    const messages = createAppWsReader()
    const heard = await new Promise<string>((resolve) => {
      let on = false
      browser.on('data', (chunk: Buffer) => {
        let bytes: Uint8Array = chunk
        if (!on) {
          const read = heads.push(chunk) as { head?: { status: number }; rest?: Uint8Array }
          if (!read.head) return
          expect(read.head.status).toBe(101)
          on = true
          browser.write(encodeAppWsMessage({ kind: 'text', payload: Buffer.from('hello') }))
          bytes = read.rest ?? new Uint8Array()
        }
        const read = messages.push(bytes)
        if ('messages' in read && read.messages[0]) resolve(Buffer.from(read.messages[0].payload).toString())
      })
    })
    expect(heard).toBe('heard hello')
    browser.destroy()
  })

  it('is let in by its own ticket alone: once, for one person and one app', async () => {
    const refused = { head: { refusal: 'ticket-invalid', status: 403 } }
    const { appId, ticket, claims } = await entered()
    expect(await asks(claimsFor(newAppId(), ticket))).toMatchObject(refused)
    // Tried once, it is worth nothing to anyone.
    expect(await asks(claims)).toMatchObject(refused)
    const again = await entered()
    expect(await asks(claimsFor(again.appId, again.ticket, 'ben'))).toMatchObject(refused)
    const mine = await entered()
    expect((await asks(mine.claims)).head).toMatchObject({ status: 201 })
    expect(await asks(claimsFor(mine.appId, mine.ticket))).toMatchObject(refused)
    expect(appId).not.toBe(mine.appId)
  })

  it('is not opened while nothing answers on its port, and says so once it stops', async () => {
    const { claims } = await entered()
    await new Promise(resolve => { app.close(resolve); app.closeAllConnections() })
    expect(await letIn({ computerId: 'c1', appId: newAppId(), port, person: 'ana' }, carries)).toEqual({ refused: 'not-answering' })
    expect(await asks(claims)).toMatchObject({ head: { refusal: 'app-unreachable' } })
  })

  it("takes a connection only from the Computer it asked, and only one it asked for", async () => {
    const dial = (id: string, who: string) => new Promise<string>((resolve) => {
      http.get(`${url}/carry/${id}`, { headers: { connection: 'Upgrade', upgrade: 'agenthix-carry', authorization: `Basic ${Buffer.from(who).toString('base64')}` } })
        .on('upgrade', (_res, s) => s.on('close', () => resolve('closed')).resume()).on('error', () => resolve('refused')).on('response', r => resolve(String(r.statusCode)))
    })
    expect(await dial('made-up', `c1:${SECRET}`)).toBe('closed')
    expect(await dial('made-up', `c2:${SECRET}`)).toBe('refused')
  })
})
