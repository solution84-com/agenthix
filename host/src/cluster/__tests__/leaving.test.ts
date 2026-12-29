import { afterEach, describe, expect, it, vi } from 'vitest'
import { homesList } from '@agenthix/core'
import { fingerprintOf } from '@agenthix/core/host-crypto'
import { clusterAddresses } from '../../state/installation'
import { check, clusterOperation, holds, join, keep, leave, members, remove, welcome } from '../joining'
import { box, boxes, clusterOf, firstBox, goesIn, identity, itsMember, letIn, type Box } from './boxes'

const backup = vi.hoisted(() => ({ taken: true as boolean | Error }))
vi.mock('../../backups/beforeOneMachine', () => ({ backedUpFirst: async () => { if (backup.taken instanceof Error) throw backup.taken; return backup.taken } }))
vi.mock('../downloads', () => ({ download: () => Promise.resolve() }))
const removedTables: string[] = []
let firewallFails = false
vi.mock('../../protections/protections', () => ({ clusterRecorded: () => Promise.resolve(null), removeTable: (_: unknown, table: string) => { if (firewallFails) return Promise.reject(new Error('the firewall table could not be removed')); removedTables.push(table); return Promise.resolve('removed') } }))

let presses = 0

afterEach(() => {
  for (const b of boxes.splice(0)) b.cleanup()
  removedTables.length = 0
})

describe("a Site's machines once they have joined", () => {
  async function two(): Promise<[Box, Box]> {
    const [first, next] = [firstBox({ nodeAt: '192.168.1.21' }), box('192.168.1.21')]
    const { invite, machines } = await letIn(first, next)
    await goesIn(first, next, invite, machines)
    return [first, next]
  }

  it('are given work once ready, at the address they were let in from @SC-2623', async () => {
    const [first] = await two()
    await welcome(first.ctx, { op: 'cluster.welcome', ...itsMember(first) })
    // The Site's files are served to it before any run can be placed on it.
    expect(first.ran.findIndex(l => l.includes(' apply '))).toBeGreaterThan(-1)
    expect(first.ran.at(-1)).toBe('k3s kubectl taint nodes agenthix-2 agenthix.io/joining-')
    first.said.nodeAt = '192.168.1.99'
    await expect(welcome(first.ctx, { op: 'cluster.welcome', ...itsMember(first) })).rejects.toThrow(/not at 192\.168\.1\.21/)
  })

  it('are told of the others, but never that they or the first machine are none of them @SC-2624', async () => {
    const [, next] = await two()
    const all = ['192.168.1.20', '192.168.1.21', '192.168.1.22']
    await members(next.ctx, { op: 'cluster.members', machines: all })
    expect(clusterAddresses(clusterOf(next)!)).toEqual(all)
    await expect(members(next.ctx, { op: 'cluster.members', machines: ['192.168.1.21', '192.168.1.22'] })).rejects.toThrow(/leave out/)
  })

  const steps = (b: Box) => b.ran.flatMap(l => /homes\.json|(?<=kubectl )(?:un)?cordon|(?<=kubectl )delete node|leaving[=-]/.exec(l)?.[0] ?? [])
  const removing = (b: Box, of = itsMember(b), pressed = ++presses) => remove(b.ctx, { op: 'cluster.remove', ...of, pressed })
  const keeps = (projects: string[]) => ({ machines: { 'agenthix-2': projects, 'agenthix-3': ['p9'] } })

  it('are taken out once their projects have moved and their runs have ended @SC-2624', async () => {
    const [first, next] = await two()
    first.said.homes = homesList(keeps(['p1', 'p2']))
    first.said.running = ['run-1', 'kube-system']
    expect(await holds(first.ctx, { op: 'cluster.holds', ...itsMember(first) })).toEqual({ projects: ['p1', 'p2'], computers: [] })
    first.ran.length = 0
    expect(await removing(first)).toEqual({ leaving: { projects: 2, runs: 1, computers: [], answers: true } })
    // Closed to new projects before it is asked, so that none comes between the two.
    expect(steps(first)).toEqual(['cordon', 'leaving=', 'homes.json'])
    first.said.homes = homesList({ machines: { 'agenthix-3': ['p9'] } })
    expect(await removing(first)).toEqual({ leaving: { projects: 0, runs: 1, computers: [], answers: true } })
    first.said.running = []
    expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
    expect(steps(first).filter(s => s.includes('cordon'))).toEqual(['cordon'])
    expect(first.ran.some(l => l.includes('delete namespace agenthix-files'))).toBe(true)
    next.said.k3s = 'ours'
    await leave(next.ctx, { op: 'cluster.leave', ...itsMember(first) })
    expect(clusterOf(next)).toBeUndefined()
    expect(next.ran.slice(-3)).toEqual(['script /home/sam/.agenthix/site/data', 'script /home/sam/.agenthix/site/data-homes', 'script /home/sam/.agenthix/site/data-homes/agenthix-2'])
    expect(removedTables).toEqual(['agenthix_cluster'])
  })

  it('that could not remove their rules when they left do so when they are asked again @SC-2624', async () => {
    const [first, next] = await two()
    await removing(first)
    next.said.k3s = 'ours'
    firewallFails = true
    await expect(leave(next.ctx, { op: 'cluster.leave', ...itsMember(first) })).rejects.toThrow('could not be removed')
    firewallFails = false
    expect(removedTables).toEqual([])
    await leave(next.ctx, { op: 'cluster.leave', ...itsMember(first) })
    expect(removedTables).toEqual(['agenthix_cluster'])
  })

  it('are answered as out when asked about again, with the addresses the Site has now @SC-2624', async () => {
    const [first] = await two()
    await removing(first)
    first.ran.length = 0
    expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
    // A step that failed after it was out is done again, and nothing else is.
    expect(steps(first)).toEqual([])
    expect(first.ran.some(l => l.includes('delete namespace agenthix-files'))).toBe(true)
  })

  it('are out for whoever asks about a membership that ended, though another, or they themselves, have the name now @SC-2624', async () => {
    const [first, next] = await two()
    const before = itsMember(first)
    await removing(first)
    // The same machine is let in once more: its identity is the same, and so is the name it is given.
    next.said.k3s = 'ours'
    await leave(next.ctx, { op: 'cluster.leave', ...itsMember(first) })
    next.said.k3s = ''
    expect((await letIn(first, next)).node).toBe('agenthix-2')
    expect(itsMember(first)).not.toEqual(before)
    first.ran.length = 0
    expect(await removing(first, before)).toEqual({ machines: ['192.168.1.20', '192.168.1.21'] })
    expect(await keep(first.ctx, { op: 'cluster.keep', ...before, pressed: ++presses })).toEqual({ machines: ['192.168.1.20', '192.168.1.21'] })
    expect(steps(first)).toEqual([])
    expect(clusterOf(first)!.others).toHaveLength(1)
  })

  it('go or stay as the last press says, also when an earlier one comes later @SC-2624', async () => {
    const [first] = await two()
    const [earlier, later] = [++presses, ++presses]
    expect(await keep(first.ctx, { op: 'cluster.keep', ...itsMember(first), pressed: later })).toEqual({ stays: true })
    const asked = (pressed: number) => clusterOperation(first.ctx, { op: 'cluster.remove', ...itsMember(first), pressed })
    await clusterOperation(first.ctx, { op: 'cluster.keep', ...itsMember(first), pressed: later })
    first.ran.length = 0
    await expect(asked(earlier)).rejects.toThrow(/Something else was asked/)
    expect(first.ran).toEqual([])
    expect(await asked(later + 1)).toEqual({ machines: ['192.168.1.20'] })
    presses = later + 1
  })

  it('stay when that was asked while their removal was under way, before it took them out @SC-2624', async () => {
    const [first] = await two()
    const [removal, kept] = [++presses, ++presses]
    const ask = (op: 'cluster.remove' | 'cluster.keep', pressed: number) => clusterOperation(first.ctx, { op, ...itsMember(first), pressed })
    const going = ask('cluster.remove', removal)
    await expect(ask('cluster.keep', kept)).rejects.toThrow('already working')
    await expect(going).rejects.toThrow(/Something else was asked/)
    expect(steps(first)).not.toContain('delete node')
    expect(await ask('cluster.keep', kept)).toEqual({ stays: true })
    expect(steps(first).slice(-2)).toEqual(['leaving-', 'uncordon'])
  })

  it('wait ten minutes for a run and no longer, and not at all on a machine that is lost @SC-2624', async () => {
    const [first] = await two()
    first.said.running = ['run-1']
    await removing(first)
    const started = first.ctx.now
    first.ctx.now = () => new Date(started().getTime() + 11 * 60_000)
    expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
    const [lost] = await two()
    Object.assign(lost.said, { running: ['run-1'], ready: 'Unknown' })
    expect(await removing(lost)).toEqual({ machines: ['192.168.1.20'] })
  })

  it("stay as they were when their projects can't move, with the reason, or when they are kept after all @SC-2624", async () => {
    const [first] = await two()
    first.said.homes = homesList(keeps(['p1']))
    await removing(first)
    const asked = /leaving=(.*)$/.exec(first.ran.find(l => l.includes('leaving='))!)![1]!
    // An answer to an earlier try is none to this one.
    first.said.homes = homesList({ ...keeps(['p1']), cannotLeave: [{ machine: 'agenthix-2', asked: 'earlier', why: 'room' }] })
    expect(await removing(first)).toEqual({ leaving: { projects: 1, runs: 0, computers: [], answers: true } })
    first.said.homes = homesList({ ...keeps(['p1']), cannotLeave: [{ machine: 'agenthix-2', asked, why: 'room' }] })
    await expect(removing(first)).rejects.toThrow(/has the space.*It stays in the Site/)
    expect(steps(first).slice(-2)).toEqual(['leaving-', 'uncordon'])
    for (const unknown of ['', '{"format":3}']) {
      first.said.homes = unknown
      await expect(removing(first)).rejects.toThrow()
    }
    first.said.homes = '{"format":3}'
    await expect(removing(first)).rejects.toThrow(/can't be told\. Try again in a few minutes\./)
    first.said.homes = homesList(keeps(['p1']))
    await removing(first)
    await keep(first.ctx, { op: 'cluster.keep', ...itsMember(first), pressed: ++presses })
    expect(steps(first).slice(-2)).toEqual(['leaving-', 'uncordon'])
    expect(clusterOf(first)!.others).toHaveLength(1)
  })

  /** With what the list says once it has been asked to leave. */
  async function asked(first: Box, list: Omit<Parameters<typeof homesList>[0], 'cannotLeave'> & { why?: 'full' | 'different' | 'backup' | 'backupRoom' | 'failed'; file?: string }) {
    await removing(first)
    const asked = /leaving=(.*)$/.exec(first.ran.find(l => l.includes('leaving='))!)![1]!
    const { why, file, ...rest } = list
    first.said.homes = homesList({ ...rest, ...(why ? { cannotLeave: [{ machine: 'agenthix-2', asked, why, project: 'p1', ...(file ? { file } : {}) }] } : {}) })
    return removing(first)
  }

  it('stay in the Site when a project could not be moved, which is named with the reason @SC-2624', async () => {
    const [first] = await two()
    first.said.homes = homesList(keeps(['p1']))
    expect(await asked(first, { ...keeps(['p1']), why: 'full' })).toEqual({ stays: { project: 'p1', why: expect.stringMatching(/became full.*stays in the Site/) as string } })
    expect(steps(first).slice(-2)).toEqual(['leaving-', 'uncordon'])
    expect(clusterOf(first)!.others).toHaveLength(1)
  })

  it('say what moves and what that waits for, and wait until the old copies are gone @SC-2624', async () => {
    const [first] = await two()
    first.said.homes = homesList(keeps(['p1']))
    expect(await asked(first, { ...keeps(['p1']), moving: { project: 'p1', from: 'agenthix-2', to: 'agenthix-1', waitsFor: 'workflow' } })).toMatchObject({ leaving: { projects: 1, moving: { project: 'p1', waitsFor: 'workflow' } } })
    first.said.homes = homesList({ machines: {}, left: { 'agenthix-2': ['p1'] } })
    first.said.projectsHere = ['p1']
    first.said.third = true
    expect(await removing(first)).toEqual({ leaving: { projects: 0, runs: 0, computers: [], answers: true, oldCopies: 1 } })
    first.said.third = false
    // One that is off can't be cleared.
    first.said.ready = 'Unknown'
    expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
  })

  it('of the last two, leave with what a project left on them, the only copy beside its own machine @SC-2624', async () => {
    const [first] = await two()
    first.said.homes = homesList({ machines: {}, left: { 'agenthix-2': ['p1'] } })
    first.said.projectsHere = ['p1', 'p7']
    await expect(removing(first)).rejects.toThrow(/Files of a project are still on it.*the only copy, so leave them where they are\..*try again in a few minutes/)
    first.said.projectsHere = ['p1']
    expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
  })

  it('stay when what a project left on them can\'t go, since its new home can\'t be backed up @SC-2624', async () => {
    const [first] = await two()
    first.said.third = true
    const left = { machines: {}, left: { 'agenthix-2': ['p1'] } }
    first.said.homes = homesList(left)
    expect(await asked(first, { ...left, why: 'backup', file: 'notes/secret.txt' })).toMatchObject({ stays: { project: 'p1', why: expect.stringContaining("This file can't be read: notes/secret.txt.") } })
    const [unread] = await two()
    unread.said.third = true
    unread.said.homes = homesList(left)
    expect(await asked(unread, { ...left, why: 'backup' })).toMatchObject({ stays: { why: expect.stringMatching(/a backup elsewhere\. The Site's page says why, or else the logs of the Site or of the host service on its first machine do\. Put that right, then try again\. The machine stays/) } })
    // It has moved, so no word says that it could not.
    const [again] = await two()
    again.said.third = true
    again.said.homes = homesList(left)
    expect(await asked(again, { ...left, why: 'backupRoom' })).toEqual({ stays: { project: 'p1', why: 'could not be backed up: no other machine has the space for its backup. Free some space, or add a machine, then try again. The machine stays in the Site.' } })
  })

  it('are never taken out while files of a project are on them, whatever the list says @SC-2624', async () => {
    const [first] = await two()
    first.said.projectsHere = ['p7']
    await expect(removing(first)).rejects.toThrow(/Files of a project are still on it.*the only copy, so leave them where they are\..*try again in a few minutes/)
    first.said.projectsHere = 'not known'
    await expect(removing(first)).rejects.toThrow(/can't be read/)
    expect(steps(first)).not.toContain('delete node')
    first.said.projectsHere = []
    expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
  })

  it('leave one at a time @SC-2624', async () => {
    const [first] = await two()
    first.said.thirdLeaves = true
    first.ran.length = 0
    await expect(removing(first)).rejects.toThrow('agenthix-3 is leaving the Site, and one machine leaves at a time. Wait until it has left, or keep it in the Site, then try again. Nothing was changed.')
    expect(steps(first)).toEqual([])
    first.said.thirdLeaves = false
    expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
  })

  it('go only once the Site is backed up when they are the last, and stay when it can\'t be @SC-2624', async () => {
    const [first] = await two()
    try {
      backup.taken = false
      expect(await removing(first)).toEqual({ leaving: { projects: 0, runs: 0, computers: [], answers: true, backingUp: true } })
      backup.taken = new Error('The Site could not be backed up')
      await expect(removing(first)).rejects.toThrow(/could not be backed up/)
      expect(steps(first).slice(-2)).toEqual(['leaving-', 'uncordon'])
      // Nothing holds one that is gone.
      first.said.ready = 'Unknown'
      expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
    } finally {
      backup.taken = true
    }
  })

  it('are not taken out while a Computer is on them, however long it takes @SC-2673', async () => {
    const [first] = await two()
    first.said.computers = [{ id: 'c1', node: 'agenthix-2' }, { id: 'c2', node: 'agenthix-1' }, { id: 'c3', node: 'agenthix-2', phase: 'Failed' }]
    expect(await holds(first.ctx, { op: 'cluster.holds', ...itsMember(first) })).toEqual({ projects: [], computers: ['c1'] })
    const waits = { leaving: { projects: 0, runs: 0, computers: ['c1'], answers: true } }
    expect(await removing(first)).toEqual(waits)
    const started = first.ctx.now
    first.ctx.now = () => new Date(started().getTime() + 24 * 60 * 60_000)
    expect(await removing(first)).toEqual(waits)
    expect(steps(first)).not.toContain('delete node')
    first.said.computers = [{ id: 'c2', node: 'agenthix-1' }]
    expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
    expect(first.ran.some(l => l.includes('virtualmachineinstances.kubevirt.io --all'))).toBe(false)
  })

  it('go with the Computers whose work a fleet admin chose to lose, and with no other @SC-2673', async () => {
    const [first] = await two()
    first.said.computers = [{ id: 'c1', node: 'agenthix-2' }, { id: 'c2', node: 'agenthix-2' }]
    // It has lost its power, so neither can save anything.
    first.said.ready = 'Unknown'
    const anyway = (...loseComputers: string[]) => remove(first.ctx, { op: 'cluster.remove', ...itsMember(first), pressed: ++presses, loseComputers })
    expect(await anyway('c1')).toEqual({ leaving: { projects: 0, runs: 0, computers: ['c2'], answers: false } })
    expect(await anyway('c1', 'c2')).toEqual({ machines: ['192.168.1.20'] })
    const after = first.ran.slice(first.ran.findIndex(l => l.includes('delete node')))
    for (const id of ['c1', 'c2']) {
      expect(after.some(l => l.includes(`-n agenthix-computer-${id} patch`) && l.includes('"finalizers":null'))).toBe(true)
      expect(after.some(l => l.includes(`delete namespace agenthix-computer-${id} `))).toBe(true)
    }
  })

  it('finish leaving when clearing their Computers failed after they were out @SC-2673', async () => {
    const [first] = await two()
    first.said.computers = [{ id: 'c1', node: 'agenthix-2' }]
    first.said.gone = true
    expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
    expect(first.ran.some(l => l.includes('delete namespace agenthix-computer-c1 '))).toBe(true)
  })

  it('wait two minutes for a Computer that is being ended, and stay while what is on them is not known @SC-2673', async () => {
    const [first] = await two()
    const ago = (minutes: number) => new Date(first.ctx.now().getTime() - minutes * 60_000).toISOString()
    first.said.computers = [{ id: 'c1', node: 'agenthix-2', endingSince: ago(1) }]
    expect(await removing(first)).toMatchObject({ leaving: { computers: ['c1'] } })
    first.said.computers = [{ id: 'c1', node: 'agenthix-2', endingSince: ago(3) }]
    expect(await removing(first)).toEqual({ machines: ['192.168.1.20'] })
    const [other] = await two()
    other.said.computers = 'not known'
    await expect(removing(other)).rejects.toThrow(/can't be told\. Try again in a few minutes\. It stays in the Site/)
    expect(steps(other).slice(-2)).toEqual(['leaving-', 'uncordon'])
  })

  it('clear themselves only for the joining they are in, never for an earlier one @SC-2624', async () => {
    const [first, next] = await two()
    const before = itsMember(first)
    next.said.k3s = 'ours'
    await leave(next.ctx, { op: 'cluster.leave', ...before })
    next.said.k3s = ''
    const { invite, machines } = await letIn(first, next)
    await join(next.ctx, { op: 'cluster.join', peerIdentity: await identity(first), invite, machines }, () => Promise.resolve(true))
    next.said.k3s = 'ours'
    next.ran.length = 0
    await expect(leave(next.ctx, { op: 'cluster.leave', ...before, loseComputers: ['c1'] })).rejects.toThrow(/joined a Site again .* Nothing was changed/)
    expect(next.ran).toEqual([])
    expect(clusterOf(next)).toMatchObject({ joined: itsMember(first) })
  })

  it('never clear themselves while a Computer runs there, but for one a fleet admin chose to lose @SC-2673', async () => {
    const [first, next] = await two()
    next.said.k3s = 'ours'
    next.said.here = ['c1', 'c2']
    const asked = (loseComputers?: string[]) => leave(next.ctx, { op: 'cluster.leave', ...itsMember(first), ...(loseComputers ? { loseComputers } : {}) })
    next.ran.length = 0
    await expect(asked()).rejects.toThrow(/2 Computers still run on .* agenthix uninstall/)
    await expect(asked(['c1'])).rejects.toThrow(/A Computer still runs/)
    next.said.here = 'not known'
    await expect(asked(['c1', 'c2'])).rejects.toThrow(/can't be told/)
    expect(next.ran).toEqual([])
    expect(clusterOf(next)).toBeDefined()
    next.said.here = ['c1', 'c2']
    await asked(['c1', 'c2'])
    expect(clusterOf(next)).toBeUndefined()
  })

  it('join nothing over what an earlier Site put on them, also when that joining was cut off half-way @SC-2615', async () => {
    const [first, next] = await two()
    const held = clusterOf(next)
    const [another, again] = [firstBox({ nodeAt: '192.168.1.21' }), () => check(next.ctx)]
    next.said.here = ['c1']
    await expect(again()).rejects.toThrow(/still has what an earlier Site put on it\. A Computer still runs there, whose work may not be saved\. .*agenthix uninstall.* Nothing was changed/)
    const { invite, machines } = await letIn(another, box('192.168.1.21'))
    next.ran.length = 0
    await expect(join(next.ctx, { op: 'cluster.join', peerIdentity: await identity(another), invite, machines }, () => Promise.resolve(true))).rejects.toThrow(/earlier Site/)
    expect([clusterOf(next), next.ran]).toEqual([held, []])
    next.said.here = []
    await expect(again()).rejects.toThrow(/earlier Site put on it\. Clear it first/)
    next.said.k3s = 'ours'
    await leave(next.ctx, { op: 'cluster.leave', ...itsMember(first) })
    next.said.k3s = ''
    expect(await again()).toMatchObject({ address: '192.168.1.21' })
  })

  it.each([
    ['K3s of an earlier installation', { k3s: 'ours', agent: true }, /Clear it first/], ['a first machine\'s', { k3s: 'ours' }, /Clear it first/],
    ['a Computer alone', { here: ['c1'] }, /A Computer still runs/], ['nobody can say what', { here: 'not known' as const }, /can't be told/],
  ])('join nothing when no record says it, but there is %s @SC-2615', async (_, there, why) => {
    await expect(check(box('192.168.1.21', there).ctx)).rejects.toThrow(why)
  })

  it('are named by the first one, which says who is in the Site @SC-2624', async () => {
    const [first, next] = await two()
    const who = () => clusterOperation(first.ctx, { op: 'cluster.machines' })
    expect(await who()).toEqual({ others: [{ fingerprint: await fingerprintOf(await identity(next)), node: 'agenthix-2', ...itsMember(first) }], machines: ['192.168.1.20', '192.168.1.21'] })
    await removing(first)
    expect(await who()).toEqual({ others: [], machines: ['192.168.1.20'] })
  })

  it('never lose the first one @SC-2624', async () => {
    const [first] = await two()
    await expect(leave(first.ctx, { op: 'cluster.leave', ...itsMember(first) })).rejects.toThrow(/first machine/)
  })
})
