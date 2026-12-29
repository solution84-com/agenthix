/** What stands in HQ's place while HQ is closed, and that it is gone before HQ opens. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import type { ContainerSpec } from '../../docker/containers'
import { install } from '../../install/install'
import { ownerHandler } from '../../owner/dispatch'
import type { Waiting } from '../../waiting/page'

let m: FakeMachine
let shown: ContainerSpec[]
const says = () => shown.map(s => (JSON.parse(s.command!.at(-1)!) as Waiting).doing)
const upgrade = () => ownerHandler(m.ctx)({ op: 'upgrade', target: 'hq', version: '0.2.1' }, () => {}) as Promise<{ ok: boolean }>
const page = () => m.containers.byName('agenthix-waiting')

beforeEach(async () => {
  m = fakeMachine()
  await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
  shown = []
  const run = m.containers.run.bind(m.containers)
  m.containers.run = async (spec) => { if (spec.name === 'agenthix-waiting') shown.push(spec); return run(spec) }
})
afterEach(() => m.cleanup())

describe('the page at HQ’s address while HQ is closed @SC-2632', () => {
  it('takes HQ’s place at its port and at the front door, says each step, and goes before HQ opens', async () => {
    const up = m.ctx.docker.composeUp.bind(m.ctx.docker)
    const beside: boolean[] = []
    m.ctx.docker.composeUp = async (...a) => { beside.push(!!page()); return up(...a) }
    expect(await upgrade()).toMatchObject({ ok: true })
    expect(says()).toEqual(['backup', 'change', 'check', 'check'])
    expect(shown[0]).toMatchObject({ mounts: [], capAdd: [], bare: true, alias: 'agenthix-hq-web', publish: expect.stringMatching(/:4100$/) })
    expect([beside.includes(true), beside.at(-1), page()]).toEqual([true, false, null])
  })

  it('stays when HQ stays closed', async () => {
    m.broken.add('0.2.1')
    const real = m.ctx.backupIO.restoreDatabase
    m.ctx.backupIO.restoreDatabase = async () => { throw new Error('no space left on device') }
    await upgrade()
    expect(says().at(-1)).toBe('stuck')
    expect(shown.at(-1)!.command!.at(-1)).toContain('"damaged":true')
    expect(shown.map(s => s.command!.join()).join()).not.toMatch(/0\.2|no space/)
    expect(page()).not.toBeNull()
    m.ctx.backupIO.restoreDatabase = real
    await ownerHandler(m.ctx)({ op: 'unlock', target: 'hq' }, () => {})
    expect(page()).toBeNull()
  })

  it('is a courtesy: an upgrade goes on without it', async () => {
    m.containers.run = async () => { throw new Error('the port is taken') }
    expect(await upgrade()).toMatchObject({ ok: true })
  })
})
