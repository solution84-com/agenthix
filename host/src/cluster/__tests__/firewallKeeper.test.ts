import { expect, it } from 'vitest'
import { Firewall, type NftRunner } from '../../protections/firewall'
import { ClusterFirewallKeeper } from '../firewallKeeper'

function nft() {
  const s = { rules: null as string | null, handle: 1, applied: 0, fails: false, policies: true }
  const run: NftRunner = (args, input) => {
    if (args[0] === '-f') {
      if (s.fails) return Promise.resolve({ code: 1, stdout: '', stderr: 'not permitted' })
      s.applied++
      s.handle++
      s.rules = input!.length.toString()
      return Promise.resolve({ code: 0, stdout: '', stderr: '' })
    }
    if (args[1] === 'chain') return Promise.resolve({ code: s.policies ? 0 : 1, stdout: '', stderr: '' })
    return Promise.resolve(s.rules === null ? { code: 1, stdout: '', stderr: 'No such file' }
      : { code: 0, stdout: JSON.stringify({ nftables: [{ metainfo: { version: '1' } }, { rule: { handle: s.handle, expr: s.rules } }] }), stderr: '' })
  }
  return { s, firewall: new Firewall(run) }
}

it('applies the rules once, and again only when something changed them @SC-2620', async () => {
  const { s, firewall } = nft()
  const keeper = new ClusterFirewallKeeper(firewall, 'agenthix', () => ['192.0.2.1'])
  expect(await keeper.check()).toBeNull()
  expect(await keeper.check()).toBeNull()
  expect(s.applied).toBe(1)
  s.rules = 'changed'
  expect(await keeper.check()).toBeNull()
  expect(s.applied).toBe(2)
  s.rules = null
  expect(await keeper.check()).toBeNull()
  expect(s.applied).toBe(3)
})

it('says so when they cannot be applied, and asks nothing where there is no cluster @SC-2620', async () => {
  const { s, firewall } = nft()
  s.fails = true
  expect(await new ClusterFirewallKeeper(firewall, 'agenthix', () => ['192.0.2.1']).check()).toMatch(/could not be applied/)
  expect(await new ClusterFirewallKeeper(firewall, 'agenthix', () => null).check()).toBeNull()
})

it("does not hold while pods have a network and K3s has not applied the policies, and holds once it has @SC-2620", async () => {
  const { s, firewall } = nft()
  let [up, legacy, looks] = [false, false, 0]
  const keeper = new ClusterFirewallKeeper(firewall, 'agenthix', () => ['192.0.2.1'], {
    up: () => up, legacy: () => legacy, pause: () => { if (++looks === 13) s.policies = true; return Promise.resolve() },
  })
  s.policies = false
  expect(await keeper.check()).toBeNull()
  up = true
  expect(await keeper.check()).toMatch(/has not applied the Site's network policies/)
  expect(await keeper.check()).toBeNull()
  s.policies = false
  legacy = true
  expect(await keeper.check()).toBeNull()
})
