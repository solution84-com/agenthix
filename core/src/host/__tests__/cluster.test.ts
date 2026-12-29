import { describe, expect, it } from 'vitest'
import { CLUSTER_MAX_MACHINES, parseClusterInvite, parseClusterMachineFacts, parseMachineAddresses } from '../cluster.js'
import { parseHostRequest } from '../operationParse.js'

describe('what a request to join a cluster may carry', () => {
  it("reads the machines' addresses as one list, whatever order and however often they come", () => {
    expect(parseMachineAddresses(['192.168.1.21', '192.168.1.20', '192.168.1.21'])).toEqual(['192.168.1.20', '192.168.1.21'])
  })

  it.each([
    ['none', []], ['a range', ['192.168.1.0/24']], ['a name', ['box-2']], ['too big a number', ['192.168.1.256']], ['a line of its own', ['192.168.1.2\n']],
    ['firewall text', ['192.168.1.2, 0.0.0.0/0']], ['too many', Array.from({ length: CLUSTER_MAX_MACHINES + 1 }, (_, i) => `10.0.0.${i}`)], ['no list', '192.168.1.2'],
  ])('refuses addresses that are %s', (_, value) => {
    expect(parseMachineAddresses(value)).toBeNull()
    expect(parseHostRequest({ op: 'cluster.members', machines: value })).toMatchObject({ ok: false, refusal: { code: 'malformed' } })
  })

  it("refuses a name that is not one of a machine's in a cluster", () => {
    for (const node of ['', '-a', '--all', 'A', 'a b', 'a/b', 'a'.repeat(64)]) {
      expect(parseHostRequest({ op: 'cluster.remove', node }), node).toMatchObject({ ok: false, refusal: { code: 'malformed' } })
    }
  })

  it('refuses a machine that does not say what it is, and keeps nothing else it said', () => {
    const machine = { processor: 'aarch64', address: '10.0.0.4', version: '0.3.0' }
    expect(parseClusterMachineFacts({ ...machine, more: 1 })).toEqual(machine)
    const keeps = { machine: 'agenthix-2', projects: ['p1'] }
    expect(parseClusterMachineFacts({ ...machine, keeps: { ...keeps, more: 1 } })).toEqual({ ...machine, keeps })
    for (const wrong of [{ machine: '../x' }, { projects: [] }, { projects: ['../x'] }]) expect(parseClusterMachineFacts({ ...machine, keeps: { ...keeps, ...wrong } })).toBeNull()
    for (const wrong of [{ processor: 'a b' }, { address: '::1' }, { version: '' }]) expect(parseClusterMachineFacts({ ...machine, ...wrong })).toBeNull()
  })

  it('refuses an invitation whose token or folder could be read as anything else', () => {
    const invite = { node: 'agenthix-2', membershipId: 'member-2', server: '10.0.0.1', token: 'K10abc::x1y2z3.0123456789abcdef', root: '/srv/.agenthix/site/data' }
    expect(parseClusterInvite(invite)).toEqual(invite)
    for (const token of ['', 'short', 'has a space in it here', 'a-line\nand-another-line']) expect(parseClusterInvite({ ...invite, token })).toBeNull()
    for (const root of ['', '/', 'srv', '/srv/../etc', '/srv/a b', '/srv/a,b', '/srv/']) expect(parseClusterInvite({ ...invite, root })).toBeNull()
  })
})
