/** Machines of a Site for the tests of joining and leaving it: each answers as told, and writes down what it was asked. */
import { homesList } from '@agenthix/core'
import { randomUUID } from 'node:crypto'
import type { HostEnvelope, HostIdentity } from '@agenthix/core'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { hostKeys } from '../../identity/identity'
import { installationOf, recordCluster } from '../../state/installation'
import { admit, check, join } from '../joining'
import type { Machine } from '../machine'

export const TOKEN = 'K10abcdef::a1b2c3.0123456789abcdef'

export type Said = { processor: string; address: string; kernel: string; k3s: string; homes: string; nodeAt: string; projectsHere?: string[] | 'not known'; ready: string; running: string[]; computers: { id: string; node: string; phase?: string; endingSince?: string }[] | 'not known'; gone?: boolean; here: string[] | 'not known'; agent?: boolean; third?: boolean; thirdLeaves?: boolean }
export type Box = FakeMachine & { ran: string[]; inputs: string[]; said: Said }
export const boxes: Box[] = []

/** A Linux machine whose shell answers as `said`, and which writes down what it was asked. */
export function box(address: string, over: Partial<Said> = {}): Box {
  const said: Said = { processor: 'x86_64', address, kernel: '6.12.48', k3s: 'none', homes: homesList({ machines: {} }), nodeAt: '', ready: 'True', running: [], computers: [], here: [], ...over }
  const [ran, inputs]: [string[], string[]] = [[], []]
  let leaving: string | undefined
  const ok = (command: readonly string[], options?: { input?: string }) => {
    const line = command.join(' ')
    ran.push(line)
    const mark = /annotate node agenthix-2 agenthix\.io\/leaving(?:=(.*)|-)/.exec(line)
    if (mark) leaving = mark[1]
    const its = said.computers === 'not known' ? [{ id: 'x', node: '' }] : said.computers.filter(c => !line.includes(' -n ') || line.includes(`agenthix-computer-${c.id} `))
    if (line.includes('kind=computer')) return Promise.resolve(JSON.stringify({ items: its.map(c => ({ metadata: { name: `agenthix-computer-${c.id}` } })) }))
    if (said.computers === 'not known' && line.includes('virtualmachineinstances')) return Promise.reject(new Error('the server is currently unable to handle the request'))
    if (line.includes('get') && line.includes('virtualmachineinstances')) return Promise.resolve(JSON.stringify({ items: its.map(c => ({
      metadata: { name: 'computer', namespace: `agenthix-computer-${c.id}`, ...(c.endingSince ? { deletionTimestamp: c.endingSince } : {}) },
      spec: { nodeSelector: { 'kubernetes.io/hostname': c.node } }, status: { phase: c.phase ?? 'Running' } })) }))
    if (line.includes('get namespaces')) return Promise.resolve(JSON.stringify({ items: [{ metadata: { name: 'run-1' } }] }))
    if (line.includes('get pods')) return Promise.resolve(JSON.stringify({ items: said.running.map(namespace => ({ metadata: { namespace }, status: { phase: 'Running' } })) }))
    if (line.startsWith('mountpoint') && said.projectsHere === 'not known') return Promise.reject(new Error('not a mountpoint'))
    if (options?.input) inputs.push(options.input)
    if (line.includes('token create')) return Promise.resolve(`${TOKEN}\n`)
    if (line.includes('homes.json')) return Promise.resolve(said.homes)
    if (line.includes('get nodes')) return Promise.resolve(JSON.stringify({ items: [{ metadata: { name: 'agenthix-1' }, spec: { podCIDR: '10.42.0.0/24' } }, { metadata: { name: 'agenthix-2', annotations: leaving ? { 'agenthix.io/leaving': leaving } : {} }, spec: { podCIDR: '10.42.1.0/24' }, status: { conditions: [{ type: 'Ready', status: said.ready }] } }].slice(0, said.gone ? 1 : 2).concat(said.third || said.thirdLeaves ? [{ metadata: { name: 'agenthix-3', annotations: said.thirdLeaves ? { 'agenthix.io/leaving': '2026-12-27T03:00:00.000Z' } : {} }, spec: { podCIDR: '10.42.2.0/24' }, status: { conditions: [] } }] : []) }))
    return Promise.resolve(line.includes('InternalIP') ? said.nodeAt : '')
  }
  const machine = {
    ok, imageHere: () => Promise.resolve({ id: 'sha256:1', toolsKey: '' }), giveImage: (ref: string) => { ran.push(`give ${ref}`); return Promise.resolve() },
    script: (text: string, args: readonly string[] = [], options?: { input?: string }) => (text.includes('cd "$1/projects"')
      ? Promise.resolve(Array.isArray(said.projectsHere) ? said.projectsHere.join('\n') : '')
      : text.includes('guest=')
      ? said.here === 'not known' ? Promise.reject(new Error('no such file')) : Promise.resolve(said.here.map(id => `guest=agenthix-computer-${id}\n`).join(''))
      : text.includes('uname -m')
      ? Promise.resolve(`kernel=${said.kernel}\nprocessor=${said.processor}\naddress=${said.address}\nsystemd=yes\nk3s=${said.k3s}\n${said.agent ? 'agent=yes\n' : ''}`)
      : ok(['script', ...args], options)),
  }
  const fake = fakeMachine()
  Object.assign(fake.ctx, { machineItself: machine as unknown as Machine, now: () => new Date(Date.now() + 60_000) })
  const made = { ...fake, ran, inputs, said }
  boxes.push(made)
  return made
}

/** The Site's first machine, its site running in the cluster. */
export function firstBox(over: Partial<Said> = {}): Box {
  const b = box('192.168.1.20', { k3s: 'ours', ...over })
  recordCluster(b.ctx.state, { machine: 'agenthix-1', address: '192.168.1.20' })
  b.ctx.state.writeJson(['site', 'settings.json'], { name: 'box-1', version: 'dev', images: {}, hqUrl: 'http://hq.test', installedAt: '2026-10-14T09:00:00.000Z' })
  return b
}

export const identity = async (b: Box): Promise<HostIdentity> => (await hostKeys(b.ctx.state)).identity
export const facts = (address: string, over = {}) => ({ processor: 'x86_64', address, version: '0.2.0', ...over })
export const clusterOf = (b: Box) => installationOf(b.ctx.state).cluster
/** The last membership of each Site. */
const memberships = new Map<Box, string>()
export const itsMember = (first: Box) => ({ membershipId: memberships.get(first)! })
export const letIn = async (first: Box, next: Box) => {
  memberships.set(first, randomUUID())
  return admit(first.ctx, { op: 'cluster.admit', peerIdentity: await identity(next), ...itsMember(first), machine: await check(next.ctx) })
}
export const goesIn = async (first: Box, next: Box, invite: HostEnvelope, machines: string[]) =>
  join(next.ctx, { op: 'cluster.join', peerIdentity: await identity(first), invite, machines }, () => Promise.resolve(true))
