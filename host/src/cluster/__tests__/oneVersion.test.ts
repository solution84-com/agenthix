import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { install } from '../../install/install'
import { exclusive } from '../../backups/take'
import { lock, unlock } from '../../lifecycle/lock'
import { recordCluster } from '../../state/installation'
import { moveHostServiceFirst } from '../../upgrades/hostService'
import type { Machine } from '../machine'
import { followVersion, othersFollow, parseWanted, RUNS, sayVersion, WANTED } from '../oneVersion'
import { K3S } from '../pins'

vi.mock('../downloads', () => ({ download: () => Promise.resolve() }))
vi.mock('../../upgrades/hostService', async original => ({ ...await original<object>(), moveHostServiceFirst: vi.fn(() => Promise.reject(new Error('moving'))) }))

type Node = { metadata: { name: string; annotations: Record<string, string> }; status: { conditions: { type: string; status: string }[] } }
let m: FakeMachine
let nodes: Node[]
let scripts: string[]
let runsHere: number
let k3s: string
let firstK3s: string
let stopped: boolean

const node = (name: string, ready = true): Node => ({ metadata: { name, annotations: {} }, status: { conditions: [{ type: 'Ready', status: ready ? 'True' : 'False' }] } })
const at = (name: string) => nodes.find(n => n.metadata.name === name)!.metadata.annotations
const others = ['agenthix-2', 'agenthix-3'].map((machine, i) => ({ machine, address: `192.168.1.2${i + 1}`, fingerprint: String(i).repeat(64), membershipId: `member-${machine}` }))

beforeEach(() => {
  m = fakeMachine()
  nodes = [node('agenthix-1'), node('agenthix-2'), node('agenthix-3')]
  scripts = []
  runsHere = 0
  k3s = K3S.version
  firstK3s = K3S.version
  stopped = false
  vi.mocked(moveHostServiceFirst).mockClear()
  m.ctx.machineItself = {
    ok: (command: readonly string[]) => {
      // A further machine's own way to the cluster goes through its K3s.
      if (stopped && command.includes('--kubeconfig')) return Promise.reject(new Error('connection refused'))
      if (command.includes('annotate')) {
        const [key, ...value] = command.at(-1)!.split('=')
        at(command[command.indexOf('node') + 1])[key] = value.join('=')
        return Promise.resolve('')
      }
      if (command.includes('version')) return Promise.resolve(JSON.stringify({ serverVersion: { gitVersion: firstK3s } }))
      return Promise.resolve(JSON.stringify(command.includes('nodes') ? { items: nodes } : nodes.find(n => command.includes(n.metadata.name))))
    },
    script: (text: string) => {
      if (text.includes('--version')) return Promise.resolve(`k3s version ${k3s} (abc)\n`)
      if (text.includes('echo kept')) return Promise.resolve('')
      if (text.includes('crictl pods')) return Promise.resolve(`${runsHere}\n`)
      if (text.includes('is-active "$1" ||')) return Promise.resolve(stopped ? 'stopped\n' : '')
      if (text.includes('daemon-reload')) stopped = false
      if (text.includes('uname -m')) return Promise.resolve('processor=x86_64\nk3s=ours\n')
      scripts.push(text)
      return Promise.resolve('')
    },
    imageHere: () => Promise.resolve(null),
    giveImage: () => Promise.resolve(),
  } as unknown as Machine
})
afterEach(() => m.cleanup())

describe('what a further machine is told @SC-2627', () => {
  it('is taken only as two published versions', () => {
    expect(parseWanted('{"host":"0.3.1","site":"0.3.1","stopped":true}')).toEqual({ host: '0.3.1', site: '0.3.1', stopped: true })
    for (const text of [undefined, '', '{', 'null', '{"host":"dev","site":"dev"}', '{"host":"0.3.1"}', '{"host":"0.3.1; reboot","site":"0.3.1"}']) expect(parseWanted(text)).toBeNull()
  })
})

describe("the Site's first machine @SC-2627", () => {
  beforeEach(async () => {
    const itself = m.ctx.machineItself
    m.ctx.machineItself = undefined
    await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
    m.ctx.machineItself = itself
    recordCluster(m.ctx.state, { machine: 'agenthix-1', address: '192.168.1.20', others })
  })

  it('tells the others the version, and itself nothing', async () => {
    await sayVersion(m.ctx)
    expect(JSON.parse(at('agenthix-2')[WANTED])).toEqual({ host: '0.2.0', site: '0.2.0' })
    expect(at('agenthix-1')).toEqual({})
  })

  it('says nothing while the Site is locked: they would start on a version that may be put back', async () => {
    const { id } = lock(m.ctx, { why: 'upgrade', target: 'site', from: '0.2.0', to: '0.2.1' })
    await sayVersion(m.ctx)
    expect(at('agenthix-2')).toEqual({})
    unlock(m.ctx, id)
    await sayVersion(m.ctx)
    expect(at('agenthix-2')[WANTED]).toBeTruthy()
  })

  it('waits for those that are on until each says it is there, and names one that is not in time', async () => {
    m.ctx.sleep = () => { at('agenthix-2')[RUNS] = '{"host":"0.2.0","site":"0.2.1"}'; return Promise.resolve() }
    let clock = 0
    m.ctx.now = () => new Date(clock += 1000)
    expect(await othersFollow(m.ctx, '0.2.1', 5000)).toEqual(['agenthix-3'])
    expect(JSON.parse(at('agenthix-3')[WANTED])).toEqual({ host: '0.2.0', site: '0.2.1', stopped: true })
  })

  it('does not wait for one that is off, and tells it all the same', async () => {
    nodes = [node('agenthix-1'), node('agenthix-2', false), node('agenthix-3', false)]
    expect(await othersFollow(m.ctx, '0.2.1')).toEqual([])
    expect(at('agenthix-2')[WANTED]).toBeTruthy()
  })
})

describe('a further machine @SC-2627', () => {
  const told = (host: string, site: string, stopped?: true) => { at('agenthix-2')[WANTED] = JSON.stringify({ host, site, ...(stopped ? { stopped } : {}) }) }
  beforeEach(() => recordCluster(m.ctx.state, { machine: 'agenthix-2', address: '192.168.1.21', joined: { server: '192.168.1.20', machines: ['192.168.1.20', '192.168.1.21'], root: '/srv/site/data', membershipId: 'member-2' } }))

  it('whose K3s was left stopped by an upgrade cut short is started again, and goes on from there', async () => {
    k3s = 'v1.36.0+k3s1'
    told('0.2.0', '0.2.1', true)
    stopped = true
    await followVersion(m.ctx)
    expect(scripts[0]).toContain('daemon-reload')
    expect(at('agenthix-2')[RUNS]).toBe('{"host":"0.2.0","site":"0.2.1"}')
  })

  it('leaves its K3s alone while an uninstall removes it', async () => {
    stopped = true
    await exclusive(m.ctx, 'uninstall', () => followVersion(m.ctx)).catch(() => {})
    expect(scripts).toEqual([])
  })

  it("checks the version's images, moves K3s, and says it is there", async () => {
    k3s = 'v1.36.0+k3s1'
    told('0.2.0', '0.2.1', true)
    runsHere = 2
    await followVersion(m.ctx)
    expect(m.checked.map(c => c[0]).join()).toContain('agenthix-agent:0.2.1')
    expect(scripts[0]).toContain('systemctl stop')
    expect(at('agenthix-2')[RUNS]).toBe('{"host":"0.2.0","site":"0.2.1"}')
    m.checked.length = 0
    await followVersion(m.ctx)
    expect(m.checked).toEqual([])
  })

  it('moves its own host service first', async () => {
    told('0.2.1', '0.2.1', true)
    await expect(followVersion(m.ctx)).rejects.toThrow('moving')
    expect(moveHostServiceFirst).toHaveBeenCalledWith(m.ctx, '0.2.1')
    expect(scripts).toEqual([])
  })

  it.each([['an older version', '0.1.9'], ['no version', 'latest']])('follows %s nowhere', async (_, host) => {
    told(host, host, true)
    await followVersion(m.ctx)
    expect([scripts, m.checked, at('agenthix-2')[RUNS], vi.mocked(moveHostServiceFirst).mock.calls]).toEqual([[], [], undefined, []])
  })

  it('waits while a run is on it, when the Site is not stopped', async () => {
    told('0.2.0', '0.2.1')
    runsHere = 1
    await followVersion(m.ctx)
    expect([scripts, at('agenthix-2')[RUNS]]).toEqual([[], undefined])
    runsHere = 0
    await followVersion(m.ctx)
    expect(at('agenthix-2')[RUNS]).toBeTruthy()
  })

  it("of a development build takes the first machine's K3s, once that one has moved and no run is here", async () => {
    m.ctx.machine.hostServiceVersion = 'dev'
    k3s = firstK3s = 'v1.36.0+k3s1'
    await followVersion(m.ctx)
    firstK3s = K3S.version
    runsHere = 1
    await followVersion(m.ctx)
    expect(scripts).toEqual([])
    runsHere = 0
    await followVersion(m.ctx)
    expect(scripts[0]).toContain('systemctl stop')
    expect(at('agenthix-2')[RUNS]).toBeUndefined()
  })

  it('takes nothing whose signature fails', async () => {
    m.signatures.set('ghcr.io/solution84-com/agenthix-agent:0.2.1', { kind: 'unsigned' })
    told('0.2.0', '0.2.1', true)
    await expect(followVersion(m.ctx)).rejects.toThrow('carries no signature')
    expect(scripts).toEqual([])
  })
})
