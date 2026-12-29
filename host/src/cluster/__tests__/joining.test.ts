import { afterEach, describe, expect, it, vi } from 'vitest'
import { clusterAddresses, forgetCluster } from '../../state/installation'
import { admit, check, clusterOperation, computers, forgetJoining, join, joiningNow } from '../joining'
import { box, boxes, clusterOf, facts, firstBox, goesIn, identity, itsMember, letIn, TOKEN } from './boxes'

vi.mock('../downloads', () => ({ download: () => Promise.resolve() }))
const removedTables: string[] = []
vi.mock('../../protections/protections', () => ({ clusterRecorded: () => Promise.resolve(null), removeTable: (_: unknown, table: string) => { removedTables.push(table); return Promise.resolve('removed') } }))

let presses = 0

afterEach(() => {
  for (const b of boxes.splice(0)) b.cleanup()
  removedTables.length = 0
})

describe('a machine joining a Site @SC-2623', () => {
  it('knows how its joining stands, for the command that waits on it', async () => {
    forgetJoining()
    await clusterOperation(box('192.168.1.21').ctx, { op: 'cluster.check' })
    expect(joiningNow()).toEqual({ state: 'underWay' })
    await expect(clusterOperation(box('192.168.1.22', { kernel: '6.8.0' }).ctx, { op: 'cluster.check' })).rejects.toThrow()
    expect(joiningNow()).toMatchObject({ state: 'ended', why: expect.stringContaining('6.8') })
  })

  it('answers a question about the Site while a step is under way, and refuses a second step', async () => {
    const [first, next] = [firstBox(), box('192.168.1.21')]
    await letIn(first, next)
    const kept = { op: 'cluster.keep' as const, ...itsMember(first), pressed: ++presses }
    const step = clusterOperation(first.ctx, kept)
    await expect(clusterOperation(first.ctx, kept)).rejects.toThrow('already working')
    await expect(clusterOperation(first.ctx, { op: 'cluster.holds', ...itsMember(first) })).resolves.toHaveProperty('projects')
    await step
  })

  it('is let in by the first machine, and joins with what that one sealed to it', async () => {
    const [first, next] = [firstBox(), box('192.168.1.21')]
    const { node, invite, machines } = await letIn(first, next)
    expect(node).toBe('agenthix-2')
    expect(machines).toEqual(['192.168.1.20', '192.168.1.21'])
    expect(JSON.stringify(invite)).not.toContain(TOKEN)
    await goesIn(first, next, invite, machines)
    expect(clusterOf(next)).toEqual({ machine: 'agenthix-2', address: '192.168.1.21', joined: { server: '192.168.1.20', machines, root: '/home/sam/.agenthix/site/data', ...itsMember(first) } })
    expect(next.inputs).toEqual([TOKEN])
    // Every process of the machine sees a command's arguments.
    expect(next.ran.join('\n')).not.toContain(TOKEN)
    expect(next.ran.some(l => l.includes('--node-taint=agenthix.io/joining=true:NoSchedule'))).toBe(true)
    expect(next.ran.filter(l => l.startsWith('give '))).toHaveLength(4)
  })

  it("asks for a token that expires, never the cluster's own", async () => {
    const [first, next] = [firstBox(), box('192.168.1.21')]
    await letIn(first, next)
    expect(first.ran.filter(l => l.includes('token'))).toEqual(['k3s token create --ttl 30m'])
  })

  it('keeps its name when it is let in again', async () => {
    const [first, next, third] = [firstBox(), box('192.168.1.21'), box('192.168.1.22')]
    await letIn(first, next)
    expect((await letIn(first, third)).node).toBe('agenthix-3')
    expect((await letIn(first, next)).node).toBe('agenthix-2')
    expect(clusterAddresses(clusterOf(first)!)).toEqual(['192.168.1.20', '192.168.1.21', '192.168.1.22'])
  })

  it('takes an invitation once, and only from the machine it was told of', async () => {
    const [first, next, other] = [firstBox(), box('192.168.1.21'), firstBox()]
    const { invite, machines } = await letIn(first, next)
    await expect(goesIn(other, next, invite, machines)).rejects.toThrow(/not the Site's first machine's/)
    await goesIn(first, next, invite, machines)
    // Cleared since, so that only the invitation can refuse it.
    forgetCluster(next.ctx.state)
    await expect(goesIn(first, next, invite, machines)).rejects.toThrow(/not the Site's first machine's/)
  })

  it.each([
    ['an old kernel', { kernel: '6.8.0' }, /Linux 6\.12 or later/], ["someone else's K3s", { k3s: 'other' }, /not by this installation/],
  ])('is refused with %s, and nothing on it changes', async (_, over, why) => {
    const next = box('192.168.1.21', over)
    await expect(check(next.ctx)).rejects.toThrow(why)
    expect(next.ran).toEqual([])
    expect(clusterOf(next)).toBeUndefined()
  })

  it('is refused where a site already runs, and on a Mac', async () => {
    await expect(check(firstBox().ctx)).rejects.toThrow(/already runs a site/)
    const mac = box('192.168.1.21')
    mac.system.kernel = '6.12.5-linuxkit'
    await expect(check(mac.ctx)).rejects.toThrow(/A Mac runs as a Site of its own/)
  })

  it.each([
    ['another processor type', { processor: 'aarch64' }, /ARM, 64-bit, and the Site's machines are x86-64/],
    ['another version', { version: '0.3.0' }, /all run one version/], ["the first machine's address", { address: '192.168.1.20' }, /already has the address/],
  ])('is not let in with %s', async (_, over, why) => {
    const first = firstBox()
    await expect(admit(first.ctx, { op: 'cluster.admit', peerIdentity: await identity(box('192.168.1.21')), membershipId: 'member-2', machine: facts('192.168.1.21', over) })).rejects.toThrow(why)
    expect(clusterOf(first)?.others).toBeUndefined()
    expect(first.ran).toEqual([])
  })

  it('is not let into a Site that runs in Docker', async () => {
    const docker = box('192.168.1.20')
    await expect(admit(docker.ctx, { op: 'cluster.admit', peerIdentity: await identity(box('192.168.1.21')), membershipId: 'member-2', machine: facts('192.168.1.21') })).rejects.toThrow(/runs in Docker/)
  })

  it("changes nothing on itself when it can't reach the first machine", async () => {
    const [first, next] = [firstBox(), box('192.168.1.21')]
    const { invite, machines } = await letIn(first, next)
    await expect(join(next.ctx, { op: 'cluster.join', peerIdentity: await identity(first), invite, machines }, () => Promise.resolve(false))).rejects.toThrow(/must be on one network/)
    expect(clusterOf(next)).toBeUndefined()
    expect(next.ran).toEqual([])
  })
})

it('switches Computers off and on for a machine of the Site, itself included, and for no other', async () => {
  const [first, next] = [firstBox(), box('192.168.1.21')]
  await letIn(first, next)
  await computers(first.ctx, { op: 'cluster.computers', node: 'agenthix-2', ...itsMember(first), on: false })
  await computers(first.ctx, { op: 'cluster.computers', node: 'agenthix-1', on: false })
  expect(clusterOf(first)?.computersOff).toEqual(['agenthix-2', 'agenthix-1'])
  await computers(first.ctx, { op: 'cluster.computers', node: 'agenthix-2', ...itsMember(first), on: true })
  expect(clusterOf(first)).toMatchObject({ computersOff: ['agenthix-1'], computersOn: ['agenthix-2'] })
  await expect(computers(first.ctx, { op: 'cluster.computers', node: 'agenthix-9', on: false })).rejects.toThrow(/no machine agenthix-9/)
  await expect(computers(first.ctx, { op: 'cluster.computers', node: 'agenthix-2', membershipId: 'one-that-left', on: false })).rejects.toThrow(/no longer one/)
})
