import { describe, expect, it } from 'vitest'
import { machineRefusal, type MachineFacts } from '../installCluster'

const good: MachineFacts = { kernel: '6.12.1', processor: 'x86_64', address: '192.0.2.1', systemd: true, k3s: 'none', agent: false, portHeld: false, kvm: false, virtualMachine: false }

describe('what a machine needs to hold a Site @SC-2619', () => {
  it('takes a machine that has it, and one this installation already set up', () => {
    expect(machineRefusal(good)).toBeNull()
    expect(machineRefusal({ ...good, k3s: 'ours', portHeld: true })).toBeNull()
  })
  it.each([
    [{ kernel: '6.8.0' }, /Linux/], [{ processor: 'riscv64' }, /processor/], [{ systemd: false }, /systemd/],
    [{ k3s: 'other' as const }, /not by this installation/], [{ portHeld: true }, /6443/], [{ address: '' }, /IPv4/],
  ])('refuses one with %o', (over, why) => {
    expect(machineRefusal({ ...good, ...over })).toMatch(why)
  })
})
