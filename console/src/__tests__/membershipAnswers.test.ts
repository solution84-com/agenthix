/**
 * What a request about a site's further machine can come to, other than its answer in time: a no, no link, an id the site
 * doesn't know, or something else done with the machine meanwhile.
 */
import { describe, expect, it } from 'vitest'
import { followLeaving } from '../join/leaving'
import { HqUnavailableError } from '../hq/link'
import { PinnedHosts, type PinnedHost } from '../state/hosts'
import { until } from './fakes'
import { api, inSite, isRemoval, join, online, pinned, press, s, useSite } from './siteOfMachines'

useSite()

const box2 = () => s.others['box-2'].fingerprint
const wait = (ms = 80) => new Promise(r => setTimeout(r, ms))
const disconnect = () => api(`/api/hosts/${box2()}/disconnect`, 'POST', {})
const host = async () => (await api(`/api/hosts/${box2()}`)).json.host as Record<string, unknown>
const asked = (op: string) => s.heard.filter(a => a.request.op === op)
const again = async (ends: string) => {
  await api('/api/joins/j-1/confirm', 'POST', {})
  await until(() => s.h.ctx.joins.get('j-1')?.state === ends)
}

describe('a Fleet Console restored to before the machine joined anew @SC-2616', () => {
  /** The machine left and came back since the backup. */
  async function restored(change: Partial<PinnedHost> = {}): Promise<void> {
    await join('box-2')
    const old = pinned('box-2')!
    await press('box-2', 'leave-site')
    await disconnect()
    await join('box-2')
    await s.h.ctx.hosts.pin({ ...old, ...change })
    s.projects = 3
    s.removed = []
    s.heard = []
  }
  const untouched = () => {
    expect(asked('cluster.leave')).toEqual([])
    expect([s.removed, inSite()]).toEqual([[], ['box-2']])
    expect(s.isIn['box-2']).toBe(s.site[0]!.membershipId)
    expect(pinned('box-2')?.memberOf).toMatchObject({ id: s.site[0]!.membershipId, node: 'agenthix-2' })
  }

  it('removes nothing by the old id, says so, and knows the machine by the new one from then on', async () => {
    await restored()
    expect(await press('box-2', 'leave-site')).toMatchObject({ status: 409, json: { message: expect.stringMatching(/joined the site again .* nothing was removed/) } })
    untouched()
    await until(() => !pinned('box-2')?.staying)
    expect(await host()).toMatchObject({ leaving: null, couldNotLeave: expect.stringMatching(/nothing was removed/) })
    s.projects = 0
    expect((await press('box-2', 'leave-site')).json).toEqual({ out: true, left: true })
    expect(inSite()).toEqual([])
  })

  it('does not carry on a removal that was under way in the backup', async () => {
    await restored({ leaving: { by: { userId: 'u-sam', name: 'Sam' }, since: new Date().toISOString(), projects: 1, runs: 0, computers: 0 }, pressed: Date.now() })
    await until(() => !pinned('box-2')?.leaving && !pinned('box-2')?.staying)
    untouched()
  })

  it('keeps the machine by the id it has now', async () => {
    await restored()
    expect((await press('box-2', 'stay-in-site')).json).toEqual({ stays: true })
    untouched()
    expect(asked('cluster.keep').at(-1)!.request).toMatchObject({ membershipId: s.site[0]!.membershipId })
  })

  it('names what is on it before it is removed', async () => {
    await restored()
    expect((await api(`/api/hosts/${box2()}/projects-kept`)).json).toMatchObject({ count: 3 })
    untouched()
  })

  it('takes nothing for out while the site does not say who is in it', async () => {
    await restored()
    s.no = { 'cluster.machines': 'Not now.' }
    expect((await press('box-2', 'leave-site')).status).toBe(504)
    await wait()
    expect(asked('cluster.leave')).toEqual([])
    s.no = {}
    await until(() => !pinned('box-2')?.leaving && !pinned('box-2')?.staying)
    untouched()
  })

  it('tells the machines the addresses that the site has now, not those of the backup', async () => {
    await restored()
    const before = s.h.ctx.hosts.byFingerprint(s.first.fingerprint)!.machines!
    await join('box-3')
    s.h.ctx.hosts.update(s.first.fingerprint, { machines: before })
    s.heard = []
    await press('box-2', 'stay-in-site')
    await until(() => asked('cluster.members').some(a => a.who === 'box-2'))
    online(s.others['box-3'], pinned('box-3')!.hostId, false)
    online(s.others['box-3'], pinned('box-3')!.hostId)
    await until(() => asked('cluster.members').some(a => a.who === 'box-3'))
    const all = ['192.168.1.20', '192.168.1.21', '192.168.1.22']
    for (const { request } of asked('cluster.members')) expect(request).toMatchObject({ machines: all })
  })

  it('is not disconnected as one with no site, but shown in the one that has it', async () => {
    await restored({ memberOf: undefined, pressed: undefined })
    expect(await disconnect()).toMatchObject({ status: 409, json: { message: expect.stringMatching(/one of the machines of Home/) } })
    untouched()
  })
})

describe('a joining that failed @SC-2615', () => {
  it('is taken back also after the site said no to that, and never leaves a machine that could be kept', async () => {
    s.no = { 'cluster.welcome': 'It did not become ready.', 'cluster.remove': "Whether a Computer runs on it can't be told." }
    await join('box-2', 'failed')
    await wait()
    expect(await host()).toMatchObject({ couldNotLeave: null, leaving: { neverJoined: true, problem: expect.stringMatching(/can't be told/) } })
    expect((await press('box-2', 'stay-in-site')).status).toBe(409)
    s.no = {}
    await until(() => !pinned('box-2')?.memberOf)
    expect(inSite()).toEqual([])
  })

  it('is taken back when the machine never answered whether it joined, and is asked to clear itself', async () => {
    s.answerLost = a => a.request.op === 'cluster.join'
    await join('box-2', 'failed')
    await until(() => !pinned('box-2')?.memberOf && !pinned('box-2')?.leftBehind)
    expect([inSite(), s.isIn['box-2']]).toEqual([[], undefined])
    expect(asked('cluster.leave').at(-1)!.request.membershipId).toBeDefined()
  })

  it('cannot be cut short by a disconnect, after which the site would keep the machine', async () => {
    let go: (() => void) | null = null
    s.held = a => (a.request.op === 'cluster.check' ? new Promise<void>((r) => { go = r }) : null)
    s.no = { 'cluster.welcome': 'It did not become ready.' }
    const joining = join('box-2', 'failed')
    await until(() => !!go)
    expect(await disconnect()).toMatchObject({ status: 409, json: { message: expect.stringMatching(/being let into a site/) } })
    expect(await api(`/api/hosts/${s.first.fingerprint}/disconnect`, 'POST', {})).toMatchObject({ status: 409, json: { message: expect.stringMatching(/box-2 is being let into its site/) } })
    go!()
    await joining
    await until(() => !pinned('box-2')?.memberOf)
    expect(inSite()).toEqual([])
    expect((await disconnect()).status).toBe(200)
  })

  it('is not begun while the machine is being disconnected', async () => {
    s.no = { 'cluster.admit': 'Not now.' }
    await join('box-2', 'failed')
    await until(() => !pinned('box-2')?.memberOf)
    s.no = {}
    let go: (() => void) | null = null
    s.h.link.handle('host.disconnect', () => new Promise((r) => { go = () => r({ disconnected: true }) }) as never)
    const gone = disconnect()
    await until(() => !!go)
    await again('failed')
    go!()
    expect((await gone).status).toBe(200)
    expect(inSite()).toEqual([])
  })

  it('is not begun while a new Fleet Console may take over, nor the other way round', async () => {
    s.h.link.handle('handover.open', () => ({ handoverId: 'ho-1' }))
    let go: (() => void) | null = null
    s.held = a => (a.request.op === 'cluster.check' ? new Promise<void>((r) => { go = r }) : null)
    const joining = join('box-2')
    await until(() => !!go)
    await expect(s.h.ctx.handoverOut.openCode()).rejects.toThrow(/being let into a site/)
    go!()
    await joining
    s.held = () => null
    await s.h.ctx.handoverOut.openCode()
    const res = await api('/api/joins', 'POST', { addTo: s.first.fingerprint })
    expect(res.status).toBeLessThan(300)
    await join('box-3', 'failed')
    expect(inSite()).toEqual(['box-2'])
  })
})

describe('a joining under way when the Fleet Console stops @SC-2615', () => {
  it('is taken back once it is started again, as nobody can say that it was finished', async () => {
    let hold = true
    s.held = a => (hold && a.request.op === 'cluster.welcome' ? new Promise(() => {}) : null)
    const joining = join('box-2', 'failed')
    await until(() => asked('cluster.welcome').length === 1)
    // What is on disk now is all that the next one has.
    const written = new PinnedHosts(s.h.state).byFingerprint(box2())!
    expect(written.leaving).toMatchObject({ neverJoined: true })
    s.no = { 'cluster.remove': 'Not now.' }
    await joining
    s.h.ctx.hosts.remove(box2())
    await s.h.ctx.hosts.pin(written)
    const deps = { ...s.h.ctx, hosts: new PinnedHosts(s.h.state), link: s.h.ctx.link }
    s.h.ctx.hosts.remove(box2())
    hold = false
    s.no = {}
    followLeaving(deps, 20)
    await until(() => !deps.hosts.byFingerprint(box2())?.memberOf)
    expect(inSite()).toEqual([])
    expect(deps.hosts.byFingerprint(box2())?.leftBehind).toMatchObject({ membershipId: written.memberOf!.id })
  })
})

describe('a removal that was never sent @SC-2616', () => {
  it('has begun nothing without a link to hq, and does not begin by itself later', async () => {
    await join('box-2')
    s.projects = 1
    const send = s.h.link.sendEnvelope
    s.h.link.sendEnvelope = () => { throw new HqUnavailableError() }
    expect((await press('box-2', 'leave-site')).status).toBe(502)
    expect(pinned('box-2')?.leaving).toBeUndefined()
    s.h.link.sendEnvelope = send
    s.heard = []
    await wait()
    expect(s.heard.filter(isRemoval)).toEqual([])
  })

  it('is said to have begun nothing to whoever pressed second, too', async () => {
    await join('box-2')
    s.cutOff = true
    const both = await Promise.all([press('box-2', 'leave-site'), press('box-2', 'leave-site')])
    expect(both.map(r => r.status)).toEqual([502, 502])
    expect(pinned('box-2')?.leaving).toBeUndefined()
    s.h.ctx.hosts.update(box2(), { couldNotLeave: 'No space.' })
    expect((await Promise.all([press('box-2', 'leave-site'), press('box-2', 'leave-site')])).map(r => r.status)).toEqual([502, 502])
    expect(pinned('box-2')?.couldNotLeave).toBe('No space.')
  })
})

describe('what a site put on a machine that is out @SC-2616', () => {
  it('is asked to be cleared until it is, and the reason that it is not is shown', async () => {
    await join('box-2')
    s.running = ['c1']
    expect((await press('box-2', 'leave-site')).json).toEqual({ out: true, left: false })
    expect(await host()).toMatchObject({ memberOf: null, leftBehind: { problem: 'A Computer still runs on box-2.' } })
    await wait()
    expect(s.isIn['box-2']).toBeDefined()
    s.running = []
    await until(() => !pinned('box-2')?.leftBehind)
    expect([s.isIn['box-2'], (await host()).leftBehind]).toEqual([undefined, null])
  })

  it('is cleared once the machine is back, with the Computers a fleet admin chose to lose', async () => {
    await join('box-2')
    const why = "The machine isn't answering."
    s.h.ctx.hosts.update(box2(), { couldNotLeave: why, unsaved: [{ id: 'c1', project: null, person: null, why, silent: true }] })
    s.running = ['c1']
    s.answerLost = a => a.request.op === 'cluster.leave'
    s.late = a => (a.request.op === 'cluster.leave' ? new Promise(() => {}) : null)
    expect((await press('box-2', 'leave-site', { loseComputers: [{ id: 'c1', silent: true }] })).json).toEqual({ out: true, left: false })
    online(s.others['box-2'], 'h-1', false)
    await wait()
    expect(s.isIn['box-2']).toBeDefined()
    // Only now: what was asked before it went away may still be on its way.
    s.answerLost = () => false
    s.late = () => null
    online(s.others['box-2'], 'h-1')
    await until(() => !pinned('box-2')?.leftBehind)
    expect(asked('cluster.leave').at(-1)!.request).toMatchObject({ loseComputers: ['c1'] })
  })
})
