/** A site that still has other machines moves nowhere: they would be left in a cluster with no site. */
import { afterEach, expect, it } from 'vitest'
import type { FakeMachine } from '../../__tests__/fakeMachine'
import { readStore } from '../../scheduled/store'
import { installationOf, recordCluster } from '../../state/installation'
import { readSend, writeSend, type SendRecord } from '../record'
import { hqMachines, HQ, SITE } from './hqMachines'
import { twoMachines } from './twoMachines'

const letIn = (m: FakeMachine) => recordCluster(m.ctx.state, {
  machine: 'agenthix-1', address: '192.168.1.20', others: [{ machine: 'agenthix-2', address: '192.168.1.21', fingerprint: 'f'.repeat(64), membershipId: 'member-2' }],
})
const words = (m: FakeMachine) => `Not moved: another machine is part of the site on ${m.ctx.machine.name}. Remove it from the site first, in the Fleet Console. Nothing changed.`
const cleanups: (() => unknown)[] = []
afterEach(async () => { for (const c of cleanups.splice(0)) await c() })

const KINDS = [
  { what: "a site's move @SC-858 @SC-2684", make: twoMachines, runs: [SITE] },
  { what: "HQ's move, with its site @SC-859 @SC-2684", make: hqMachines, runs: [HQ, SITE] },
]

for (const { what, make, runs } of KINDS) {
  it(`${what} is refused while the site has other machines`, async () => {
    const two = await make()
    cleanups.push(two.cleanup)
    letIn(two.old)
    await two.arm()
    const r = await two.sendNow()
    expect(r).toMatchObject({ ok: false, refusal: { code: 'conflict', message: expect.stringContaining(words(two.old)) } })
    expect(readStore(two.old.ctx.state).entries).toEqual([])
  })

  it(`${what} is refused at its time when a machine was let in since it was set, and nothing stops`, async () => {
    const two = await make()
    cleanups.push(two.cleanup)
    await two.arm()
    expect(await two.sendNow()).toMatchObject({ ok: true })
    letIn(two.old)
    await two.run()
    const entry = readStore(two.old.ctx.state).entries.find(e => e.change.kind === 'move')!
    expect(entry.notice?.reason ?? '').toContain(words(two.old))
    expect(readSend(two.old.ctx.state)).toBeNull()
    for (const p of runs) expect(two.old.up.has(p), p).toBe(true)
  })

  it(`${what} that a restart cut short is still put back, whichever machines the site has by then`, async () => {
    const two = await make()
    cleanups.push(two.cleanup)
    await two.arm()
    expect(await two.sendNow()).toMatchObject({ ok: true })
    const request = readStore(two.old.ctx.state).entries.find(e => e.request.op === 'move')!.request as unknown as { transferId: string; peer: string; peerIdentity: SendRecord['peerIdentity'] }
    const target = runs.length > 1 ? 'hq' as const : 'site' as const
    writeSend(two.old.ctx.state, { transferId: request.transferId, peer: request.peer, peerIdentity: request.peerIdentity, phase: 'stopped', releasedAt: null, deadline: null, reason: null, target })
    // Before the release HQ still runs, read-only; the site was stopped.
    two.old.up.delete(SITE)
    letIn(two.old)
    expect(installationOf(two.old.ctx.state).cluster?.others).toHaveLength(1)
    await two.run()
    for (const p of runs) expect(two.old.up.has(p), p).toBe(true)
    expect(readSend(two.old.ctx.state)).toMatchObject({ phase: 'rolledBack' })
  })
}
