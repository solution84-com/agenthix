import fs from 'node:fs'
import type net from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { JOIN_CODE_TTL_MS, normalizeJoinCode } from '@agenthix/core'
import { joinLookup } from '@agenthix/core/host-crypto'
import { requestLocalJoin } from '../control/client'
import { LOCAL_JOIN_TTL_MS, startControlSocket } from '../control/socket'
import { FakeHost, until } from './fakes'
import { startHarness, type Harness } from './harness'

let h: Harness
let control: net.Server
let socketPath: string
let host: FakeHost

beforeEach(async () => {
  h = await startHarness()
  let n = 0
  h.link.handle('join.open', () => ({ joinId: `j-${++n}` }))
  h.link.handle('join.accept', ({ joinId }) => ({ hostId: `h-${joinId}` }))
  socketPath = h.state.path('control.sock')
  control = await startControlSocket(socketPath, h.ctx)
  host = await FakeHost.create()
})
afterEach(async () => {
  await new Promise(r => control.close(r))
  await h.close()
})

describe("joining hq's own machine from the command line @SC-871", () => {
  it('opens a join of 10 minutes through a socket only its owner can use, and gives hq only the lookup', async () => {
    expect(fs.statSync(socketPath).mode & 0o777).toBe(0o600)
    const { code } = await requestLocalJoin(socketPath)
    const raw = normalizeJoinCode(code)!
    const [open] = h.link.callsOf('join.open')
    expect(open.lookup).toBe(await joinLookup(raw))
    const ttl = Date.parse(open.expiresAt) - Date.now()
    expect(ttl).toBeLessThanOrEqual(LOCAL_JOIN_TTL_MS)
    expect(ttl).toBeGreaterThan(LOCAL_JOIN_TTL_MS - 5_000)
    expect(LOCAL_JOIN_TTL_MS).toBeLessThan(JOIN_CODE_TTL_MS)
    expect(h.link.wire()).not.toContain(raw)
  })

  it('confirms by itself a machine whose binding proves the code, pins it as hq\'s machine, and installs nothing', async () => {
    const raw = normalizeJoinCode((await requestLocalJoin(socketPath)).code)!
    h.link.emit('joinRequest', await host.joinRequest('j-1', raw, 'hq-box'))
    await until(() => h.ctx.joins.get('j-1')?.state === 'done')
    expect(h.link.callsOf('join.accept').map(a => a.joinId)).toEqual(['j-1'])
    expect(h.ctx.hosts.byFingerprint(host.fingerprint)).toMatchObject({ hostId: 'h-j-1', machineName: 'hq-box', hqMachine: true, connectedBy: null })
    expect(h.link.envelopes).toHaveLength(0)
    expect(h.link.callsOf('activity.record').find(c => c.action === 'site.added')).toMatchObject({ byUserId: null })
  })

  it("takes the place of the machine hq was lost on, of the same name too, and that one's further machines with it", async () => {
    const [lost, further] = [await FakeHost.create(), await FakeHost.create()]
    for (const [f, more] of [[lost, { hqMachine: true }], [further, { memberOf: { first: lost.fingerprint, id: 'member-2', node: 'agenthix-2' } }]] as const) {
      await h.ctx.hosts.pin({ fingerprint: f.fingerprint, hostId: `h-${f.fingerprint}`, identity: f.keys.identity, machineName: f === lost ? 'hq-box' : 'box', siteName: '', executionSiteId: null, connectedAt: new Date().toISOString(), connectedBy: null, ...more })
    }
    h.link.handle('host.disconnect', () => ({ disconnected: true }))
    const raw = normalizeJoinCode((await requestLocalJoin(socketPath)).code)!
    h.link.emit('joinRequest', await host.joinRequest('j-1', raw, 'hq-box'))
    await until(() => h.ctx.joins.get('j-1')?.state === 'done')
    expect(h.link.callsOf('host.disconnect')).toEqual([{ hostId: `h-${lost.fingerprint}` }])
    expect(h.ctx.hosts.byFingerprint(lost.fingerprint)).toBeNull()
    expect(h.ctx.hosts.list().filter(x => x.hqMachine).map(x => x.fingerprint)).toEqual([host.fingerprint])
    expect(h.ctx.hosts.byFingerprint(further.fingerprint)?.memberOf).toEqual({ first: host.fingerprint, id: 'member-2', node: 'agenthix-2' })
  })

  it('ends as failed at once when hq cannot accept it, instead of waiting out its ten minutes', async () => {
    h.link.handle('join.accept', () => { throw new Error('hq dropped') })
    h.link.handle('join.refuse', () => ({ refused: true }))
    const raw = normalizeJoinCode((await requestLocalJoin(socketPath)).code)!
    h.link.emit('joinRequest', await host.joinRequest('j-1', raw, 'hq-box'))
    await until(() => h.ctx.joins.get('j-1')?.state === 'failed')
    expect(h.ctx.joins.get('j-1')?.problem).toMatch(/Make a new code/)
    expect(h.ctx.hosts.list()).toHaveLength(0)
  })

  it('cannot be cancelled from the screens\' route, as it cannot be refused', async () => {
    const auth = await h.signIn()
    const raw = normalizeJoinCode((await requestLocalJoin(socketPath)).code)!
    const res = await h.request('/api/joins/j-1', { method: 'DELETE', ...auth })
    expect(res.status).toBe(404)
    expect(h.ctx.joins.get('j-1')?.state).toBe('waiting')
    expect(raw).toBeTruthy()
  })

  it('still refuses a binding that does not prove the code', async () => {
    await requestLocalJoin(socketPath)
    h.link.emit('joinRequest', await host.joinRequest('j-1', 'ZZZZZZZZZZZZ', 'hq-box'))
    await new Promise(r => setTimeout(r, 30))
    expect(h.ctx.joins.get('j-1')?.state).toBe('waiting')
    expect(h.link.callsOf('join.accept')).toHaveLength(0)
    expect(h.ctx.hosts.list()).toHaveLength(0)
  })

  it('applies only to the join it opened', async () => {
    const auth = await h.signIn()
    const opened = await h.request('/api/joins', { method: 'POST', body: {}, ...auth })
    const personCode = normalizeJoinCode(opened.json.code as string)!
    await requestLocalJoin(socketPath)
    h.link.emit('joinRequest', await host.joinRequest('j-1', personCode, 'office-server'))
    await until(() => h.ctx.joins.get('j-1')?.state === 'confirming')
    await new Promise(r => setTimeout(r, 30))
    expect(h.ctx.joins.get('j-1')?.state).toBe('confirming')
    expect(h.link.callsOf('join.accept')).toHaveLength(0)
    expect(h.ctx.joins.get('j-2')?.state).toBe('waiting')
  })

  it('answers anything else on the socket with an error', async () => {
    await expect(requestLocalJoin(socketPath, 'shell')).rejects.toThrow(/unknown/)
  })
})
