import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { install } from '../../install/install'
import { upgradeCluster } from '../../install/cluster'
import { installed } from '../../service/context'
import { recordCluster } from '../../state/installation'
import { scheduleFix } from '../automatic'
import { listScheduled } from '../../scheduled/scheduler'
import { writeUpgrades } from '../settings'
import { upgrade } from '../upgrade'
import '../operations'

vi.mock('../../install/cluster', async original => ({ ...await original<object>(), upgradeCluster: vi.fn() }))

const STEP = "Upgrading the Site's cluster and its other machines"
let m: FakeMachine

beforeEach(async () => {
  m = fakeMachine()
  await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
  recordCluster(m.ctx.state, { machine: 'agenthix-1', address: '192.168.1.20' })
  vi.mocked(upgradeCluster).mockReset().mockResolvedValue([])
})
afterEach(() => m.cleanup())

describe('an upgrade of a Site in a cluster @SC-2627', () => {
  it('needs the host service of its own version, for a fix as well', async () => {
    await expect(upgrade(m.ctx, 'hq', '0.2.1', () => {})).rejects.toThrow('needs the host service 0.2.1 first; this one is 0.2.0')
    expect(upgradeCluster).not.toHaveBeenCalled()
  })

  it('schedules a fix by itself only where the host service can move itself', async () => {
    writeUpgrades(m.ctx.state, s => { s.launcher = false })
    expect(await scheduleFix(m.ctx, ['0.2.1'])).toBeNull()
    writeUpgrades(m.ctx.state, s => { s.launcher = true })
    expect(await scheduleFix(m.ctx, ['0.2.1'])).toMatchObject({ kind: 'upgrade' })
    expect(listScheduled(m.ctx)).toHaveLength(1)
  })

  describe('with the host service there', () => {
    beforeEach(() => { m.ctx.machine.hostServiceVersion = '0.2.1' })

    it('takes the cluster and the other machines along, after the backup and before the Site starts', async () => {
      vi.mocked(upgradeCluster).mockResolvedValue(['agenthix-3'])
      const said: string[] = []
      expect(await upgrade(m.ctx, 'hq', '0.2.1', p => said.push(p.event === 'step' ? p.step : p.event === 'stepDone' ? p.outcome ?? '' : ''))).toEqual({ version: '0.2.1', rolledBack: false })
      const steps = said.filter((_, i) => i % 2 === 0)
      expect(steps.slice(-6)).toEqual(['Taking a sealed backup and checking it', STEP, 'Starting 0.2.1 to check it, with nobody let in', 'Health check', 'Starting HQ and its site', 'Letting people in'])
      expect(said[said.indexOf(STEP) + 1]).toBe('done, except on agenthix-3, which follows when it can')
      expect(vi.mocked(upgradeCluster).mock.calls[0][1]).toBe('0.2.1')
    })

    it('puts everything back when the cluster can not be upgraded', async () => {
      vi.mocked(upgradeCluster).mockRejectedValue(new Error('K3s did not start'))
      const outcome = await upgrade(m.ctx, 'hq', '0.2.1', () => {})
      expect(outcome).toMatchObject({ version: '0.2.0', rolledBack: true, reason: expect.stringContaining('could not be started on 0.2.1: K3s did not start') })
      expect(installed(m.ctx).hq!.settings.version).toBe('0.2.0')
    })
  })
})
