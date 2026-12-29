/**
 * A site of several machines for the Fleet Console's tests. Its first machine keeps its own record, as a real one does: a
 * name in the cluster is free again once its machine is out, and each joining has an id of its own. The others keep the
 * joining they are in, and clear themselves for that one only.
 */
import { afterEach, beforeEach, expect } from 'vitest'
import { normalizeJoinCode, type FailingBackup, type HostActor, type HostRequest, type HostResult } from '@agenthix/core'
import { loadOrCreateKeys } from '../state/keys'
import { FakeHost, until } from './fakes'
import { startHarness, type Harness } from './harness'

type Name = 'box-2' | 'box-3'
type Member = { name: Name; node: string; membershipId: string; address: string; closed: boolean }
export type Asked = { who: string; request: HostRequest & { membershipId?: string; node?: string; pressed?: number } }

/** What the test sets, and what came of it. */
export const s = {} as {
  h: Harness
  first: FakeHost
  others: Record<Name, FakeHost>
  site: Member[]
  removed: string[]
  heard: Asked[]
  /** Carried out, with an answer that never comes. */
  answerLost: (a: Asked) => boolean
  /** What an answer, or the request itself, waits for on its way. */
  held: (a: Asked) => Promise<void> | null
  late: (a: Asked) => Promise<void> | null
  /** The site's first machine can't be reached. */
  cutOff: boolean
  /** What keeps a machine from going yet. */
  projects: number
  failing: string | null
  /** The project that can't be moved off it. */
  stuck: string | null
  /** The projects whose backups keep failing. */
  unsaved: FailingBackup[]
  /** What the first machine adds to how far a leaving is. */
  also: object
  /** What it adds to what a machine keeps. */
  holds: object
  /** What the first machine says no to, by the request, with its reason. */
  no: Partial<Record<string, string>>
  /** By which joining each further machine is in the site, as that machine itself has it. */
  isIn: Partial<Record<Name, string>>
  /** The Computers that run on a further machine. */
  running: string[]
}
let auth: { cookie: string; csrf: string }
let answering: ReturnType<typeof setInterval>
/** The highest number a press about each joining came with. */
let latest: Map<string, number>

const ADDRESS = { 'box-1': '192.168.1.20', 'box-2': '192.168.1.21', 'box-3': '192.168.1.22' }
const addresses = () => [ADDRESS['box-1'], ...s.site.map(m => m.address)]
const refuse = (code: string, message: string) => ({ refusal: { code, message } })

function firstMachine(r: Asked['request']): unknown {
  if (s.no[r.op]) return refuse('conflict', s.no[r.op]!)
  if (r.op === 'cluster.machines') return { others: s.site.map(m => ({ fingerprint: s.others[m.name].fingerprint, membershipId: m.membershipId, node: m.node })), machines: addresses() }
  if (r.op === 'cluster.backups') return { failing: s.unsaved }
  const its = s.site.find(m => m.membershipId === r.membershipId)
  if (r.op === 'cluster.admit') {
    const name = r.machine.address === ADDRESS['box-2'] ? 'box-2' : 'box-3'
    let n = 2
    while (s.site.some(m => m.node === `agenthix-${n}`)) n++
    const joined: Member = { name, node: `agenthix-${n}`, membershipId: r.membershipId!, address: ADDRESS[name], closed: false }
    s.site.push(joined)
    return { node: joined.node, invite: null, machines: addresses() }
  }
  if (r.op === 'cluster.remove' || r.op === 'cluster.keep') {
    if (!its) return { machines: addresses() }
    if (r.pressed !== undefined && r.pressed < (latest.get(its.membershipId) ?? 0)) return refuse('conflict', 'Something else was asked since.')
    if (r.pressed !== undefined) latest.set(its.membershipId, r.pressed)
    its.closed = r.op === 'cluster.remove'
    if (s.failing) return refuse('failed', s.failing)
    if (r.op === 'cluster.keep') return { stays: true }
    if (s.stuck) return { stays: { project: s.stuck, why: 'could not be moved. The machine stays in the Site.' } }
    if (s.projects) return { leaving: { projects: s.projects, runs: 0, computers: [], answers: true, ...s.also } }
    s.site = s.site.filter(m => m !== its)
    s.removed.push(its.name)
    return { machines: addresses() }
  }
  if (!its) return refuse('not_found', "That machine is no longer one of the Site's.")
  if (r.op === 'cluster.holds') return { projects: Array.from({ length: s.projects }, (_, i) => `p${i}`), computers: [], ...s.also, ...s.holds }
  return { node: its.node }
}

function further(who: Name, r: Asked['request']): unknown {
  if (r.op === 'cluster.check') return { processor: 'x86_64', address: ADDRESS[who], version: '0.3.0' }
  if (r.op === 'cluster.members') return { machines: r.machines }
  if (r.op === 'cluster.join') s.isIn[who] = s.site.find(m => m.name === who)?.membershipId
  if (r.op !== 'cluster.leave' || !s.isIn[who]) return { node: 'x', state: 'removed' }
  if (s.isIn[who] !== r.membershipId) return refuse('conflict', `${who} has joined a Site again since.`)
  if (s.running.some(id => !r.loseComputers?.includes(id))) return refuse('conflict', `A Computer still runs on ${who}.`)
  delete s.isIn[who]
  return { state: 'removed' }
}

export function useSite(): void {
  beforeEach(async () => {
    s.h = await startHarness({ leavingEveryMs: 20, commandTimeouts: { short: 250, long: 250 } })
    const [a, b, c] = await Promise.all([FakeHost.create(), FakeHost.create(), FakeHost.create()])
    s.first = a; s.others = { 'box-2': b, 'box-3': c }
    Object.assign(s, { site: [], removed: [], heard: [], projects: 0, failing: null, stuck: null, unsaved: [], also: {}, holds: {}, no: {}, isIn: {}, running: [] })
    latest = new Map()
    s.answerLost = () => false
    s.held = s.late = () => null
    s.cutOff = false
    let opened = 0
    s.h.link.handle('join.open', () => ({ joinId: `j-${++opened}` }))
    s.h.link.handle('host.disconnect', () => ({ disconnected: true }))
    s.h.link.handle('join.accept', () => ({ hostId: `h-${opened}` }))
    auth = await s.h.signIn()
    a.consoleIdentity = b.consoleIdentity = c.consoleIdentity = (await loadOrCreateKeys(s.h.state)).identity
    await s.h.ctx.hosts.pin({
      fingerprint: a.fingerprint, hostId: 'h-first', identity: a.keys.identity, machineName: 'box-1',
      siteName: 'Home', executionSiteId: 'es-home', connectedAt: new Date().toISOString(), connectedBy: 'u-sam',
    })
    online(s.first, 'h-first')
    let seen = 0
    answering = setInterval(() => {
      for (const env of s.h.link.envelopes.slice(seen)) {
        seen++
        const [who, host] = env.to === a.fingerprint ? ['box-1', a] as const : Object.entries(s.others).find(([, f]) => f.fingerprint === env.to)!
        if (s.cutOff && who === 'box-1') { s.h.link.emit('undeliverable', env.id, 'recipient_offline'); continue }
        void host.open(env).then(async o => {
          if (!o.ok) return
          const { requestId, request } = o.message as { requestId: string; by: HostActor; request: Asked['request'] }
          if (!request?.op?.startsWith('cluster.')) return
          const asked = { who, request }
          await s.late(asked)
          s.heard.push(asked)
          const said = (who === 'box-1' ? firstMachine(request) : further(who as Name, request)) as { invite?: unknown; refusal?: unknown }
          if (request.op === 'cluster.admit') said.invite = env
          const result = (said.refusal ? { ok: false, op: request.op, refusal: said.refusal } : { ok: true, op: request.op, result: said }) as HostResult
          const sealed = await host.seal({ kind: 'result', replyTo: requestId, result })
          await s.held(asked)
          if (!s.answerLost(asked)) s.h.link.emit('envelope', sealed)
        })
      }
    }, 5)
  })
  afterEach(async () => { clearInterval(answering); await s.h.close() })
}

export const online = (f: FakeHost, id: string, is = true) => s.h.link.emit('presence', { hostId: id, fingerprint: f.fingerprint, online: is, since: new Date().toISOString() })
export const api = (path: string, method = 'GET', body?: unknown) => s.h.request(path, { method, body, ...auth })
export const pinned = (name: Name) => s.h.ctx.hosts.byFingerprint(s.others[name].fingerprint)
export const press = (name: Name, what: 'leave-site' | 'stay-in-site', body = {}) => api(`/api/hosts/${s.others[name].fingerprint}/${what}`, 'POST', body)
export const inSite = () => s.site.map(m => m.name)
export const isRemoval = ({ request }: Asked) => request.op === 'cluster.remove'

export async function join(name: Name, ends: 'done' | 'failed' = 'done'): Promise<void> {
  const res = await api('/api/joins', 'POST', { addTo: s.first.fingerprint })
  const id = res.json.joinId as string
  s.h.link.emit('joinRequest', await s.others[name].joinRequest(id, normalizeJoinCode(res.json.code as string)!, name))
  await until(() => s.h.ctx.joins.get(id)?.state === 'confirming')
  await api(`/api/joins/${id}/confirm`, 'POST', {})
  online(s.others[name], id.replace('j-', 'h-'))
  await until(() => ['done', 'failed'].includes(s.h.ctx.joins.get(id)?.state ?? ''))
  expect(s.h.ctx.joins.get(id)).toMatchObject({ state: ends })
}
