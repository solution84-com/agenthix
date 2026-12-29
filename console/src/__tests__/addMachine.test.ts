/** *Add a machine to this Site*: a code for one site, each step asked of the machine it is for, and a failed one undone. */
import { HqCallError } from '../hq/link'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { normalizeJoinCode, type HostActor, HostRequest, type HostResult } from '@agenthix/core'
import { loadOrCreateKeys } from '../state/keys'
import { FakeHost, until } from './fakes'
import { startHarness, type Harness } from './harness'

let h: Harness
let auth: { cookie: string; csrf: string }
let first: FakeHost
let fresh: FakeHost
let third: FakeHost
/** The addresses the site has once a machine is out. */
let left: string[]
let asked: [string, HostRequest][]
let refuses: Partial<Record<HostRequest['op'], string>>
/** What is left on the machine that is to leave. */
let moving: { projects: number; runs: number; computers?: string[]; answers?: boolean } | null
let answering: ReturnType<typeof setInterval>
/** The site's first machine gets no command. */
let cutOff: boolean
/** Those it carries out, and whose answer never comes. */
let unanswered: (r: HostRequest) => boolean

const BUSY = "This machine is already working on the Site's machines. Try again when it is done."
const NOT_ITS = 'The Site has no machine agenthix-2 besides its first.'
const FACTS = { processor: 'x86_64', address: '192.168.1.21', version: '0.3.0' }
const BOTH = ['192.168.1.20', '192.168.1.21']

/** What each machine's host service would answer. */
function answer(request: HostRequest, invite: unknown): unknown {
  switch (request.op) {
    case 'cluster.check': return FACTS
    case 'cluster.admit': return { node: 'agenthix-2', invite, machines: BOTH }
    case 'cluster.members': return { machines: request.machines }
    case 'cluster.join': case 'cluster.welcome': return { node: 'agenthix-2' }
    case 'cluster.holds': return { projects: ['p1', 'p2'], computers: ['c1', 'c2'] }
    case 'cluster.remove': {
      const computers = moving?.computers?.filter(c => !request.loseComputers?.includes(c)) ?? []
      return moving && (moving.projects || moving.runs || computers.length) ? { leaving: { answers: true, ...moving, computers } } : { machines: left }
    }
    case 'cluster.computers': return { node: request.node, on: request.on }
    case 'cluster.keep': return { stays: true }
    case 'cluster.machines': return { others: [], machines: h.ctx.hosts.byFingerprint(first.fingerprint)?.machines ?? BOTH }
    case 'cluster.lost': case 'cluster.restore': case 'cluster.giveUp': return {
      answers: false, since: '2026-12-24T02:42:00Z', to: 'agenthix-1',
      projects: ['p1', 'p2'].map(id => ({ id, backupAt: '2026-12-24T02:00:00Z', restoring: request.op === 'cluster.restore' && request.projects.includes(id) })),
    }
    default: return { state: 'removed' }
  }
}

beforeEach(async () => {
  h = await startHarness({ leavingEveryMs: 20, commandTimeouts: { short: 250, long: 250 } })
  ;[first, fresh, third] = await Promise.all([FakeHost.create(), FakeHost.create(), FakeHost.create()])
  left = [BOTH[0]!]
  ;[asked, refuses, moving, cutOff] = [[], {}, null, false]
  unanswered = () => false
  h.link.handle('join.open', () => ({ joinId: 'j-machine' }))
  h.link.handle('join.accept', () => ({ hostId: 'h-new' }))
  h.link.handle('join.refuse', () => ({ refused: true }))
  auth = await h.signIn()
  first.consoleIdentity = fresh.consoleIdentity = third.consoleIdentity = (await loadOrCreateKeys(h.state)).identity
  await h.ctx.hosts.pin({
    fingerprint: first.fingerprint, hostId: 'h-first', identity: first.keys.identity, machineName: 'box-1',
    siteName: 'Home', executionSiteId: 'es-home', connectedAt: new Date().toISOString(), connectedBy: 'u-sam',
  })
  let seen = 0
  answering = setInterval(() => {
    for (const env of h.link.envelopes.slice(seen)) {
      seen++
      const host = [first, fresh, third].find(f => f.fingerprint === env.to)!
      if (cutOff && host === first) { h.link.emit('undeliverable', env.id, 'recipient_offline'); continue }
      void host.open(env).then(async opened => {
        if (!opened.ok) return
        const { requestId, by, request } = opened.message as { requestId: string; by: HostActor; request: HostRequest }
        // As a host service does: it answers only what a named fleet admin asked.
        if (by?.kind !== 'fleetAdmin' || !by.userId || !by.name || !/^(cluster|figures)\./.test(request?.op)) return
        if (request.op === 'figures.read') return void h.link.emit('envelope', await host.seal({ kind: 'result', replyTo: requestId, result: { ok: false, op: request.op, refusal: { code: 'conflict', message: 'Not now.' } } }))
        asked.push([host === first ? 'box-1' : host === fresh ? 'box-2' : 'box-3', request])
        if (unanswered(request)) return
        const why = refuses[request.op]
        const result = (why ? { ok: false, op: request.op, refusal: { code: why === NOT_ITS ? 'not_found' : why === BUSY ? 'busy' : 'conflict', message: why } } : { ok: true, op: request.op, result: answer(request, env) }) as HostResult
        h.link.emit('envelope', await host.seal({ kind: 'result', replyTo: requestId, result }))
      })
    }
  }, 5)
})
afterEach(async () => { clearInterval(answering); await h.close() })

const api = (path: string, method = 'GET', body?: unknown) => h.request(path, { method, body, ...auth })
const online = (id: string, host: FakeHost, is = true) => h.link.emit('presence', { hostId: id, fingerprint: host.fingerprint, online: is, since: new Date().toISOString() })
const MEMBER = () => pinned()!.memberOf!.id
const pinned = () => h.ctx.hosts.byFingerprint(fresh.fingerprint)
const steps = () => asked.map(([who, r]) => `${who} ${r.op}`)
const settled = () => until(() => ['done', 'failed'].includes(h.ctx.joins.get('j-machine')?.state ?? ''))

async function confirmed(): Promise<void> {
  const res = await api('/api/joins', 'POST', { addTo: first.fingerprint })
  expect(res.status).toBe(201)
  h.link.emit('joinRequest', await fresh.joinRequest('j-machine', normalizeJoinCode(res.json.code as string)!, 'box-2'))
  await until(() => h.ctx.joins.get('j-machine')?.state === 'confirming')
  online('h-first', first)
  expect((await api('/api/joins/j-machine/confirm', 'POST', {})).status).toBe(200)
  online('h-new', fresh)
  await settled()
}

describe('adding a machine to a site @SC-2615', () => {
  it('asks each step of the machine it is for, in order, and keeps the machine as the site\'s', async () => {
    await confirmed()
    expect(h.ctx.joins.get('j-machine')).toMatchObject({ state: 'done', problem: null })
    expect(steps()).toEqual(['box-2 cluster.check', 'box-1 cluster.admit', 'box-2 cluster.join', 'box-1 cluster.welcome'])
    // Each is told the other's identity by this Fleet Console, which pinned both.
    expect(asked[1]![1]).toMatchObject({ peerIdentity: fresh.keys.identity, machine: FACTS })
    expect(asked[2]![1]).toMatchObject({ peerIdentity: first.keys.identity, machines: BOTH })
    expect(pinned()).toMatchObject({ siteName: '', executionSiteId: null, leaving: undefined, memberOf: { first: first.fingerprint, id: MEMBER(), node: 'agenthix-2' } })
    expect(h.link.callsOf('site.register')).toEqual([])
  })

  it('changes nothing on the first machine when the new one can\'t join, and says why', async () => {
    refuses['cluster.check'] = 'This machine runs Linux 6.8.'
    await confirmed()
    expect(h.ctx.joins.get('j-machine')).toMatchObject({ state: 'failed', problem: 'This machine runs Linux 6.8.' })
    expect(steps()).toEqual(['box-2 cluster.check'])
    expect(pinned()?.memberOf).toBeUndefined()
  })

  it.each(['cluster.join', 'cluster.welcome'] as const)('takes the machine out again when %s fails', async op => {
    refuses[op] = 'It went wrong.'
    await confirmed()
    expect(h.ctx.joins.get('j-machine')).toMatchObject({ state: 'failed', problem: 'It went wrong.' })
    expect(steps().slice(-3)).toEqual(['box-1 cluster.remove', 'box-1 cluster.machines', 'box-2 cluster.leave'])
    expect(h.ctx.hosts.byFingerprint(first.fingerprint)?.machines).toEqual([BOTH[0]])
    expect(pinned()?.memberOf).toBeUndefined()
  })

  it('tells a machine that was away which machines the site has now', async () => {
    await confirmed()
    asked = []
    online('h-new', fresh, false)
    online('h-new', fresh)
    await until(() => asked.length > 1)
    expect(asked).toEqual([['box-1', { op: 'cluster.machines' }], ['box-2', { op: 'cluster.members', machines: BOTH }]])
  })

  it("gives the site's page its machines, and a machine's page its site", async () => {
    await confirmed()
    const [site, machine] = await Promise.all([first, fresh].map(async f => (await api(`/api/hosts/${f.fingerprint}`)).json))
    expect((site.members as { machineName: string }[]).map(m => m.machineName)).toEqual(['box-2'])
    expect(machine).toMatchObject({ members: [], first: { fingerprint: first.fingerprint, siteName: 'Home' } })
  })

  it('is only for a machine that carries a site', async () => {
    await confirmed()
    expect((await api('/api/joins', 'POST', { addTo: fresh.fingerprint })).status).toBe(404)
    expect((await api('/api/joins', 'POST', { addTo: 'box-1' })).status).toBe(400)
  })
})

describe('removing a machine from its site', () => {
  const leave = (host: FakeHost) => api(`/api/hosts/${host.fingerprint}/leave-site`, 'POST', {})

  it('takes it out of the cluster first, then clears it @SC-2616', async () => {
    await confirmed()
    asked = []
    expect((await leave(fresh)).json).toEqual({ out: true, left: true })
    expect(steps()).toEqual(['box-1 cluster.remove', 'box-1 cluster.machines', 'box-2 cluster.leave'])
    expect(pinned()?.memberOf).toBeUndefined()
  })

  const recorded = () => h.link.callsOf('activity.record').map(c => (c as { action: string }).action).filter(a => a.startsWith('machine.'))
  const host = async () => (await api(`/api/hosts/${fresh.fingerprint}`)).json.host as { leaving: unknown; couldNotLeave: unknown }

  it('names the projects that move first and the Computers on it, by what hq calls them @SC-2616', async () => {
    await confirmed()
    h.link.handle('project.names', ({ byUserId, projectIds }) => ({ projects: byUserId && projectIds.includes('p1') ? [{ id: 'p1', name: 'Shopfront' }] : [] }))
    h.link.handle('computers.about', ({ computerIds }) => ({ computers: computerIds.includes('c1') ? [{ id: 'c1', project: 'Shopfront', person: 'Ana', problem: null }] : [] }))
    expect((await api(`/api/hosts/${fresh.fingerprint}/projects-kept`)).json).toEqual({ count: 2, names: ['Shopfront'], computers: [{ project: 'Shopfront', person: 'Ana' }, { project: null, person: null }] })
  })

  it('says what a lost one was home to, and has the first machine bring it back @SC-2617', async () => {
    await confirmed()
    h.link.handle('project.names', () => ({ projects: [{ id: 'p1', name: 'Shopfront' }] }))
    const at = `/api/hosts/${fresh.fingerprint}`
    expect((await api(`${at}/lost`)).json).toMatchObject({ answers: false, to: 'box-1', projects: [{ id: 'p1', name: 'Shopfront' }, { id: 'p2', name: null }] })
    asked = []
    expect((await api(`${at}/restore-projects`, 'POST', { projects: ['p1'] })).json).toMatchObject({ projects: [{ restoring: true }, { restoring: false }] })
    expect(asked).toEqual([['box-1', { op: 'cluster.restore', membershipId: MEMBER(), projects: ['p1'] }]])
    expect(h.link.callsOf('activity.record').at(-1)).toMatchObject({ action: 'machine.projectsRestored', subject: 'box-2: 1 project' })
    for (const projects of [undefined, [], ['../x']]) expect((await api(`${at}/restore-projects`, 'POST', { projects })).status).toBe(409)
  })

  it('gives up the files of a lost project only once yes is typed, and records which @SC-2681', async () => {
    await confirmed()
    h.link.handle('project.names', () => ({ projects: [{ id: 'p1', name: 'Shopfront' }] }))
    const giveUp = (body: object) => api(`/api/hosts/${fresh.fingerprint}/give-up-project`, 'POST', body)
    asked = []
    for (const body of [{ project: 'p1' }, { project: 'p1', confirm: 'no' }, { project: '../x', confirm: 'yes' }]) expect((await giveUp(body)).status).toBe(409)
    expect(asked).toEqual([])
    expect((await giveUp({ project: 'p1', confirm: 'Yes' })).status).toBe(200)
    expect(asked).toEqual([['box-1', { op: 'cluster.giveUp', membershipId: MEMBER(), project: 'p1' }]])
    expect(h.link.callsOf('activity.record').at(-1)).toMatchObject({ action: 'machine.projectGivenUp', subject: 'Shopfront, on box-2' })
  })

  it('has the first machine switch Computers for any machine of its site @SC-2617', async () => {
    await confirmed()
    asked = []
    const set = (of: FakeHost, body: object) => api(`/api/hosts/${of.fingerprint}/computers`, 'POST', body)
    expect((await set(first, { node: 'agenthix-2', on: false })).json).toEqual({ node: 'agenthix-2', on: false })
    expect(asked).toEqual([['box-1', { op: 'cluster.computers', node: 'agenthix-2', membershipId: MEMBER(), on: false }]])
    expect(h.link.callsOf('activity.record').at(-1)).toMatchObject({ action: 'machine.computersOff', subject: 'box-2' })
    await set(first, { node: 'agenthix-1', on: true })
    expect(h.link.callsOf('activity.record').at(-1)).toMatchObject({ action: 'machine.computersOn', subject: 'box-1' })
    expect((await set(first, { node: '../x', on: true })).status).toBe(400)
    expect((await set(fresh, { node: 'agenthix-2', on: true })).status).toBe(404)
  })

  it('answers a machine that could not be asked as one to ask again, and a refusal as final @SC-2616', async () => {
    await confirmed()
    const site = `/api/hosts/${first.fingerprint}`, machine = `/api/hosts/${fresh.fingerprint}`
    const every = [[`${machine}/leave-site`, {}, 'cluster.remove'], [`${machine}/restore-projects`, { projects: ['p1'] }, 'cluster.restore'], [`${site}/computers`, { node: 'agenthix-2', on: false }, 'cluster.computers']] as const
    for (const [path, body, op] of every) {
      cutOff = true
      expect([path, await api(path, 'POST', body)]).toMatchObject([path, { status: 502, json: { error: 'undeliverable', message: expect.stringMatching(/did not reach the machine/) } }])
      cutOff = false
      refuses[op] = 'No space.'
      expect([path, await api(path, 'POST', body)]).toMatchObject([path, { status: 409, json: { message: 'No space.' } }])
    }
  })

  it('says that it is not known when no answer came, and offers the same again while the machine is busy @SC-2616', async () => {
    await confirmed()
    unanswered = () => true
    expect((await api(`/api/hosts/${fresh.fingerprint}/projects-kept`)).status).toBe(504)
    unanswered = () => false
    refuses['cluster.remove'] = BUSY
    expect(await leave(fresh)).toMatchObject({ status: 502, json: { error: 'busy', message: BUSY } })
    expect(pinned()?.leaving).toBeUndefined()
  })

  it('is followed from the first press on, when the answer to it never came @SC-2616', async () => {
    await confirmed()
    moving = { projects: 2, runs: 0 }
    unanswered = r => r.op === 'cluster.remove'
    const pressed = leave(fresh)
    await until(() => !!pinned()?.leaving)
    expect(await host()).toMatchObject({ leaving: { answered: false } })
    expect(await pressed).toMatchObject({ status: 504, json: { error: 'no_answer' } })
    expect(recorded()).not.toContain('machine.leaving')
    unanswered = () => false
    await until(() => pinned()?.leaving?.projects === 2)
    expect(await host()).toMatchObject({ leaving: { projects: 2, answered: true } })
    expect(recorded().filter(a => a === 'machine.leaving')).toHaveLength(1)
  })

  it('tells the others the addresses the site has now, when the answer to a removal that was done never came @SC-2616', async () => {
    await confirmed()
    await h.ctx.hosts.pin({ ...h.ctx.hosts.byFingerprint(fresh.fingerprint)!, fingerprint: third.fingerprint, hostId: 'h-third', identity: third.keys.identity, machineName: 'box-3', memberOf: { first: first.fingerprint, id: 'member-3', node: 'agenthix-3' } })
    online('h-third', third)
    const now = [BOTH[0], '192.168.1.22']
    h.ctx.hosts.update(first.fingerprint, { machines: [...BOTH, '192.168.1.22'] })
    left = now
    unanswered = r => r.op === 'cluster.remove'
    expect((await leave(fresh)).status).toBe(504)
    asked = []
    unanswered = () => false
    await until(() => !pinned()?.memberOf)
    await until(() => steps().includes('box-3 cluster.members'))
    expect(asked.find(([who]) => who === 'box-3')).toEqual(['box-3', { op: 'cluster.members', machines: now }])
  })

  it('asks again until its projects have moved, and then takes it out @SC-2616', async () => {
    await confirmed()
    moving = { projects: 2, runs: 0 }
    expect((await leave(fresh)).json).toEqual({ leaving: { ...moving, computers: 0 } })
    expect(pinned()?.memberOf).toBeDefined()
    moving = { projects: 0, runs: 1 }
    await until(() => pinned()?.leaving?.runs === 1)
    expect(await host()).toMatchObject({ leaving: moving, couldNotLeave: null })
    moving = null
    await until(() => !pinned()?.memberOf)
    await until(() => recorded().includes('machine.removed'))
    expect(recorded().slice(-2)).toEqual(['machine.leaving', 'machine.removed'])
    expect(pinned()?.leaving).toBeUndefined()
  })

  it('says why it could not leave, or keeps it when asked to @SC-2616', async () => {
    await confirmed()
    moving = { projects: 2, runs: 0 }
    await leave(fresh)
    refuses['cluster.remove'] = 'No space.'
    await until(() => pinned()?.couldNotLeave === 'No space.')
    expect(await host()).toMatchObject({ leaving: null, couldNotLeave: 'No space.' })
    delete refuses['cluster.remove']
    await leave(fresh)
    expect(await host()).toMatchObject({ leaving: moving, couldNotLeave: null })
    expect((await api(`/api/hosts/${fresh.fingerprint}/stay-in-site`, 'POST', {})).json).toEqual({ stays: true })
    expect(await host()).toMatchObject({ leaving: null })
    expect(recorded().slice(-1)).toEqual(['machine.kept'])
  })

  describe('with Computers on it @SC-2674', () => {
    const problems: Record<string, string | null> = {}
    const releases = () => h.link.callsOf('computers.release') as { computerIds: string[]; since: string; byUserId: string }[]
    beforeEach(async () => {
      await confirmed()
      for (const id of Object.keys(problems)) delete problems[id]
      const about = (ids: string[]) => ({ computers: ids.map(id => ({ id, project: 'Shopfront', person: 'Ana', problem: problems[id] ?? null })) })
      h.link.handle('computers.about', ({ computerIds }) => about(computerIds))
      h.link.handle('computers.release', ({ computerIds }) => about(computerIds))
    })

    it('has hq release them once its projects have moved, and takes it out when they have ended', async () => {
      moving = { projects: 1, runs: 0, computers: ['c1', 'c2'] }
      expect((await leave(fresh)).json).toEqual({ leaving: { projects: 1, runs: 0, computers: 2 } })
      expect(releases()).toEqual([])
      moving = { projects: 0, runs: 0, computers: ['c1', 'c2'] }
      await until(() => releases().length > 1)
      expect(releases()[0]).toMatchObject({ computerIds: ['c1', 'c2'], byUserId: pinned()!.leaving!.by.userId, since: pinned()!.leaving!.since })
      expect(new Set(releases().map(r => r.since)).size).toBe(1)
      expect(pinned()?.memberOf).toBeDefined()
      moving = null
      await until(() => !pinned()?.memberOf)
    })

    const refusedPush = (id: string) => ({ id, silent: false })
    const anyway = async (...loseComputers: { id: string; silent: boolean }[]) => (await api(`/api/hosts/${fresh.fingerprint}/leave-site`, 'POST', { loseComputers })).json
    const lost = () => asked.flatMap(([, r]) => (r.op === 'cluster.remove' && r.loseComputers ? [r.loseComputers.join()] : []))
    const REFUSED = 'app: the push was refused'

    it("stays, and says whose work it is, when one can't save its work; and goes when a fleet admin chooses to lose that", async () => {
      moving = { projects: 0, runs: 0, computers: ['c1', 'c2'] }
      expect((await leave(fresh)).json).toMatchObject({ leaving: { computers: 2 } })
      problems.c1 = REFUSED
      asked = []
      await until(() => !pinned()?.leaving)
      const c1 = { id: 'c1', project: 'Shopfront', person: 'Ana', why: REFUSED, silent: false }
      expect(await host()).toMatchObject({ leaving: null, couldNotLeave: "A Computer on it couldn't save its work.", unsaved: [c1] })
      await until(() => steps().at(-1) === 'box-1 cluster.keep')
      await until(() => recorded().at(-1) === 'machine.couldNotLeave')

      // The other is waited for, and only the one that was named can be given up.
      asked = []
      expect(await anyway(refusedPush('c1'), refusedPush('c2'))).toEqual({ leaving: { projects: 0, runs: 0, computers: 1 } })
      expect(recorded().at(-1)).toBe('machine.leavingAnyway')
      expect(new Set(lost())).toEqual(new Set(['c1']))
      moving = { projects: 0, runs: 0, computers: ['c1'] }
      await until(() => !pinned()?.memberOf)
      expect(pinned()).toMatchObject({ memberOf: undefined, unsaved: undefined, couldNotLeave: undefined })
    })

    it('gives up nothing that can be saved by the time it is chosen, and stops again for another reason', async () => {
      moving = { projects: 0, runs: 0, computers: ['c1'], answers: false }
      expect((await leave(fresh)).json).toEqual({ stays: true })
      // It answers again, so its Computer is released like any other.
      moving = { projects: 0, runs: 0, computers: ['c1'] }
      asked = []
      expect(await anyway({ id: 'c1', silent: true })).toEqual({ leaving: { projects: 0, runs: 0, computers: 1 } })
      expect(releases().at(-1)).toMatchObject({ computerIds: ['c1'] })
      problems.c1 = REFUSED
      await until(() => !pinned()?.leaving)
      expect(await host()).toMatchObject({ unsaved: [{ id: 'c1', why: REFUSED, silent: false }] })
      expect(lost()).toEqual([])
      // Told the reason, they choose again, and the only Computer goes at once: that is on record too.
      expect(await anyway(refusedPush('c1'))).toHaveProperty('left')
      expect(lost()).toEqual(['c1'])
      expect(recorded().slice(-2)).toEqual(['machine.leavingAnyway', 'machine.removed'])
    })

    it('does not call it undone when the answer to losing the work never comes, since that goes on by itself', async () => {
      moving = { projects: 0, runs: 0, computers: ['c1'] }
      problems.c1 = REFUSED
      expect((await leave(fresh)).json).toEqual({ stays: true })
      unanswered = r => r.op === 'cluster.remove' && !!r.loseComputers
      expect(await api(`/api/hosts/${fresh.fingerprint}/leave-site`, 'POST', { loseComputers: [refusedPush('c1')] })).toMatchObject({ status: 504, json: { error: 'no_answer' } })
      expect(await host()).toMatchObject({ leaving: { computers: 1 } })
      unanswered = () => false
      await until(() => !pinned()?.memberOf)
      expect(lost().at(-1)).toBe('c1')
    })

    it('stays, and says why, when the site refuses at the last step', async () => {
      moving = { projects: 0, runs: 0, computers: ['c1'] }
      problems.c1 = REFUSED
      expect((await leave(fresh)).json).toEqual({ stays: true })
      h.link.handle('computers.release', ({ computerIds }) => { refuses['cluster.remove'] = 'No space.'; return { computers: computerIds.map((id: string) => ({ id, project: 'Shopfront', person: 'Ana', problem: REFUSED })) } })
      expect(await api(`/api/hosts/${fresh.fingerprint}/leave-site`, 'POST', { loseComputers: [refusedPush('c1')] })).toMatchObject({ status: 409, json: { message: 'No space.' } })
      expect(await host()).toMatchObject({ leaving: null, couldNotLeave: 'No space.' })
    })

    it('asks again when a machine that answered goes silent once more, since its work could be saved meanwhile', async () => {
      moving = { projects: 0, runs: 0, computers: ['c1'], answers: false }
      expect((await leave(fresh)).json).toEqual({ stays: true })
      moving = { projects: 0, runs: 0, computers: ['c1'] }
      asked = []
      expect(await anyway({ id: 'c1', silent: true })).toMatchObject({ leaving: { computers: 1 } })
      moving = { projects: 0, runs: 0, computers: ['c1'], answers: false }
      await until(() => !pinned()?.leaving)
      expect(await host()).toMatchObject({ unsaved: [{ id: 'c1', silent: true }] })
      expect(lost()).toEqual([])
    })

    it('takes no choice made for a reason that its page no longer gives', async () => {
      moving = { projects: 0, runs: 0, computers: ['c1'], answers: false }
      expect((await leave(fresh)).json).toEqual({ stays: true })
      asked = []
      // Another fleet admin's page still said that the push was refused.
      expect(await anyway(refusedPush('c1'))).toEqual({ stays: true })
      expect(lost()).toEqual([])
      expect(recorded()).not.toContain('machine.leavingAnyway')
      expect(await anyway({ id: 'c1', silent: true })).toHaveProperty('left')
      expect(lost()).toEqual(['c1'])
    })

    it('is written down as leaving before hq is asked, so that a stop meanwhile leaves it followed', async () => {
      moving = { projects: 0, runs: 0, computers: ['c1'] }
      const then: unknown[] = []
      h.link.handle('computers.release', () => { then.push(pinned()?.leaving); throw new Error('away') })
      await leave(fresh)
      expect(then[0]).toMatchObject({ computers: 1 })
    })

    it('stays at once when it does not answer, whether or not hq can be asked whose they are', async () => {
      moving = { projects: 1, runs: 0, computers: ['c1'], answers: false }
      h.link.handle('computers.about', () => { throw new Error('away') })
      expect((await leave(fresh)).json).toEqual({ stays: true })
      expect(await host()).toMatchObject({ unsaved: [{ id: 'c1', project: null, person: null, why: "The machine isn't answering.", silent: true }] })
      expect(releases()).toEqual([])
    })

    it('stays, and says why, when hq will never release them', async () => {
      moving = { projects: 0, runs: 0, computers: ['c1'] }
      h.link.handle('computers.release', () => { throw new HqCallError('unknown_method', 'No such method.') })
      expect((await leave(fresh)).json).toEqual({ stays: true })
      expect(await host()).toMatchObject({ couldNotLeave: expect.stringContaining('HQ is an older version'), unsaved: [] })
      expect(steps().slice(-1)).toEqual(['box-1 cluster.keep'])
    })

    it('keeps waiting while hq can not be asked', async () => {
      moving = { projects: 0, runs: 0, computers: ['c1'] }
      h.link.handle('computers.release', () => { throw new Error('away') })
      expect((await leave(fresh)).json).toMatchObject({ leaving: { computers: 1 } })
      expect(pinned()?.memberOf).toBeDefined()
      expect(await host()).toMatchObject({ leaving: { hqAway: true } })
    })
  })

  it('leaves it where it is when the first machine refuses @SC-2616', async () => {
    await confirmed()
    refuses['cluster.remove'] = "agenthix-2 still holds a project's files."
    expect(await leave(fresh)).toMatchObject({ status: 409, json: { message: "agenthix-2 still holds a project's files." } })
    expect(pinned()?.memberOf).toBeDefined()
    expect((await leave(first)).status).toBe(404)
  })

  it('must come before the site moves @SC-2618', async () => {
    await confirmed()
    const moved = await api(`/api/hosts/${first.fingerprint}/move`, 'POST', {})
    expect([moved.status, moved.json.message]).toEqual([409, 'Home runs on several machines. Remove the others from it first, then move it.'])
  })

  it("frees a machine whose site's first machine is gone from the fleet @SC-2616", async () => {
    await confirmed()
    asked = []
    h.ctx.hosts.remove(first.fingerprint)
    expect((await leave(fresh)).json).toEqual({ out: true, left: true })
    expect(steps()).toEqual(['box-2 cluster.leave'])
  })

  it('frees a machine that a site restored on a new first machine does not know @SC-2616', async () => {
    await confirmed()
    // Its first machine answers a removal of one it does not have with the addresses it has.
    refuses['cluster.holds'] = NOT_ITS
    // Its page asks this first, and offers no removal until it is answered.
    expect(await api(`/api/hosts/${fresh.fingerprint}/projects-kept`)).toMatchObject({ status: 200, json: { count: 0, computers: [] } })
    expect((await leave(fresh)).json).toEqual({ out: true, left: true })
    expect(pinned()?.memberOf).toBeUndefined()
  })

  it('must come before either machine is disconnected @SC-2618', async () => {
    await confirmed()
    for (const host of [first, fresh]) expect((await api(`/api/hosts/${host.fingerprint}/disconnect`, 'POST', {})).status).toBe(409)
  })
})
