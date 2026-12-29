/**
 * All of the Site that its Computers can reach (ADR-0243), on a port of its own (`CLUSTER_PORTS.computers`): letting
 * one in, its project's repositories over Git's protocol, what the Site wants done in it, and connections to its apps
 * that the Site asked for. Everything in a Computer may be working for someone else, so nothing it says is taken as said: hq decides each request, by the secret the Computer made when it entered.
 */
import { createHash } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import zlib from 'node:zlib'
import { prisma } from '#db'
import { COMPUTER_CARRY_PATH, COMPUTER_CARRY_PROTOCOL, type ComputerAllowed, type ComputerAsk, type ComputerEntered } from '@agenthix/core'
import type { GitServerOp } from '../server/branches/gitServer'
import { FilesNotReached } from '../server/homes/homeLinks'
import { Logger } from '../server/utils/logger'
import { carries, type Carries } from './carries'
import { errands, type Errands, type Said } from './errands'
import { computerGit } from './git'
import { askHq, NotAllowed } from './hqAsk'
import { computerPlace } from './place'

const logger = new Logger('Computers')
const LONGEST_ASK = 4096
/** What came of all it did since it last asked. */
const LONGEST_ANSWER = 4 * 1024 * 1024
/** At once, of one Computer: the Site has few places for this work, and one may not take them all. */
const AT_ONCE = 2

const WANTED_FOR_MS = 10_000

export type DoorDeps = {
  ask: (ask: ComputerAsk) => Promise<ComputerEntered | ComputerAllowed>
  entered: (computerId: string, secretHash: string) => Promise<void>
  repositories: (projectId: string) => Promise<{ id: string; name: string }[]>
  git: typeof computerGit
  errands: Errands
  carries: Pick<Carries, 'arrived'>
}
const real: DoorDeps = {
  ask: askHq,
  entered: async (id, secretHash) => { await computerPlace()?.entered(id, secretHash) },
  repositories: projectId => prisma.workspace.findMany({ where: { ownerType: 'project', ownerId: projectId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
  git: computerGit,
  errands,
  carries,
}

const say = (res: http.ServerResponse, status: number, body: object, headers: http.OutgoingHttpHeaders = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body))
}

async function small(req: http.IncomingMessage, longest = LONGEST_ASK): Promise<unknown> {
  let text = ''
  for await (const chunk of req.setEncoding('utf8')) {
    text += chunk
    if (text.length > longest) throw new NotAllowed('That is too long.', 413)
  }
  try { return JSON.parse(text) } catch { throw new NotAllowed('That does not read as JSON.', 400) }
}

/** Git's own way to say who asks: the Computer's id as the name, its secret as the password. */
function whoAsks(req: http.IncomingMessage): { computerId: string; secretHash: string } | null {
  const [kind, value] = (req.headers.authorization ?? '').split(' ')
  if (kind?.toLowerCase() !== 'basic' || !value) return null
  const said = Buffer.from(value, 'base64').toString('utf8')
  const at = said.indexOf(':')
  if (at < 1 || at === said.length - 1) return null
  return { computerId: said.slice(0, at), secretHash: createHash('sha256').update(said.slice(at + 1)).digest('hex') }
}

const SERVICES = { 'git-upload-pack': { refs: 'fetchRefs', work: 'fetch', ask: 'fetch' }, 'git-receive-pack': { refs: 'pushRefs', work: 'push', ask: 'push' } } as const
type Service = keyof typeof SERVICES
type GitCall = { workspaceId: string; service: Service; op: GitServerOp; type: string }

function gitCall(method: string | undefined, url: URL): GitCall | null {
  const m = /^\/git\/([A-Za-z0-9_-]{1,64})\/(info\/refs|git-upload-pack|git-receive-pack)$/.exec(url.pathname)
  if (!m) return null
  const refs = m[2] === 'info/refs'
  const service = refs ? url.searchParams.get('service') ?? '' : m[2]!
  if (method !== (refs ? 'GET' : 'POST') || !Object.hasOwn(SERVICES, service)) return null
  const s = service as Service
  return { workspaceId: m[1]!, service: s, op: refs ? SERVICES[s].refs : SERVICES[s].work, type: `application/x-${s}-${refs ? 'advertisement' : 'result'}` }
}

export class ComputersDoor {
  private readonly server: http.Server
  private readonly under = new Map<string, number>()
  private readonly carried = new Set<Duplex>()
  private readonly wanted = new Map<string, { secretHash: string; until: number }>()

  constructor(private readonly deps: DoorDeps = real) {
    this.server = http.createServer((req, res) => {
      void this.answer(req, res).catch((err: unknown) => {
        if (res.headersSent) return res.destroy()
        if (err instanceof NotAllowed) return say(res, err.status, { error: err.message })
        if (err instanceof FilesNotReached) return say(res, 503, { error: err.message })
        logger.error('a Computer was not answered', err)
        say(res, 500, { error: 'The Site could not do this.' })
      })
    })
    this.server.on('upgrade', (req, socket, head) => { void this.carry(req, socket, head).catch(() => socket.destroy()) })
  }

  listen(port: number, host?: string): Promise<number> {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject).listen(port, host, () => resolve((this.server.address() as AddressInfo).port))
    })
  }

  /** A line that is open already, from a Computer on a Mac. */
  take(line: Duplex): void {
    this.server.emit('connection', line)
  }

  stop(): void {
    this.server.close()
    this.server.closeAllConnections()
    for (const socket of this.carried) socket.destroy()
  }

  private async answer(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://site')
    if (req.method === 'POST' && url.pathname === '/enter') return this.enter(req, res)
    const work = req.method === 'POST' && url.pathname === '/work'
    const call = work ? null : gitCall(req.method, url)
    if (!work && !call) return say(res, 404, { error: 'There is nothing here.' })
    const who = whoAsks(req)
    if (!who) return say(res, 401, { error: 'Say which Computer you are.' }, { 'www-authenticate': 'Basic realm="Agenthix"' })
    if (!call) return this.work(who, req, res)
    const now = this.under.get(who.computerId) ?? 0
    if (now >= AT_ONCE) return say(res, 429, { error: 'This Computer is fetching and pushing already. Try again once that is done.' })
    this.under.set(who.computerId, now + 1)
    try {
      await this.git(call, who, req, res)
    } finally {
      const left = this.under.get(who.computerId)! - 1
      if (left) this.under.set(who.computerId, left)
      else this.under.delete(who.computerId)
    }
  }

  private async enter(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const { computerId, ticket, secretHash } = await small(req) as Record<string, string>
    const { projectId, projectName, environment } = await this.deps.ask({ ask: 'enter', computerId: computerId!, ticket: ticket!, secretHash: secretHash! }) as ComputerEntered
    // One that fails is told to try again: it enters with the same secret.
    await this.deps.entered(computerId!, secretHash!)
    logger.info(`Computer ${computerId} entered, for project ${projectId}`)
    say(res, 200, { project: projectName, repositories: await this.deps.repositories(projectId), environment })
  }

  /** One at a time of a Computer: a second takes the first's place. */
  private async work(who: { computerId: string; secretHash: string }, req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    await this.stillWanted(who)
    const said = await small(req, LONGEST_ANSWER) as Said | null
    const gone = new AbortController()
    res.once('close', () => gone.abort())
    const wanted = await this.deps.errands.next(who.computerId, said ?? {}, gone.signal)
    if (!res.destroyed) say(res, 200, { errands: wanted })
  }

  private async carry(req: http.IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    socket.on('error', () => socket.destroy())
    this.carried.add(socket)
    socket.once('close', () => this.carried.delete(socket))
    const id = (req.url ?? '').split(`${COMPUTER_CARRY_PATH}/`)[1] ?? ''
    const who = req.headers.upgrade === COMPUTER_CARRY_PROTOCOL ? whoAsks(req) : null
    if (!who) return void socket.destroy()
    await this.stillWanted(who)
    if (head.length) socket.unshift(head)
    // First: what is asked for over it may be sent the moment it is taken.
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: ${COMPUTER_CARRY_PROTOCOL}\r\n\r\n`)
    if (!this.deps.carries.arrived(who.computerId, id, socket)) socket.destroy()
  }

  /** Asked again at each answer it brings, so hq's word is kept for a moment. Of what is asked with Git, it never is. */
  private async stillWanted(who: { computerId: string; secretHash: string }): Promise<void> {
    const kept = this.wanted.get(who.computerId)
    if (kept?.secretHash === who.secretHash && kept.until > Date.now()) return
    this.wanted.delete(who.computerId)
    await this.deps.ask({ ask: 'work', ...who })
    this.wanted.set(who.computerId, { secretHash: who.secretHash, until: Date.now() + WANTED_FOR_MS })
  }

  private async git({ workspaceId, service, op, type }: GitCall, who: { computerId: string; secretHash: string }, req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const { projectId, kept } = await this.deps.ask({ ask: SERVICES[service].ask, workspaceId, ...who }) as ComputerAllowed
    if (!(await this.deps.repositories(projectId)).some(r => r.id === workspaceId)) throw new NotAllowed('This project has no such repository.', 404)
    const protocol = req.headers['git-protocol']
    const body = req.headers['content-encoding'] === 'gzip' ? req.pipe(zlib.createGunzip()) : req
    if (body !== req) req.once('close', () => { if (!req.readableEnded) body.destroy() })
    await this.deps.git({ projectId, workspaceId, ask: { op, kept, ...(typeof protocol === 'string' ? { protocol } : {}) } }, body, async (served) => {
      if ('refused' in served.answer) {
        logger.warn(`Computer ${who.computerId}: ${op} of workspace ${workspaceId} was refused: ${served.answer.refused} ${served.answer.detail ?? ''}`)
        if (served.answer.refused === 'not_repository') throw new NotAllowed('Git is not on for this workspace.', 404)
        if (served.answer.refused === 'busy') throw new NotAllowed('The Site is busy. Try again.', 503)
        throw new Error('Git was refused')
      }
      for (const p of served.answer.pushed ?? []) logger.info(`Computer ${who.computerId} ${p.made ? 'made' : 'added to'} branch ${p.branch} of workspace ${workspaceId}, now at ${p.commit}`)
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' })
      await pipeline(served.body, res)
    })
  }
}
