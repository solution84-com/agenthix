import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { recordCluster } from '../../state/installation'
import { keepComputers, marksFor, asRunHere } from '../computers'
import type { Machine } from '../machine'
import { KUBEVIRT } from '../pins'

vi.mock('../downloads', async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  return { download: (_url: string, _sum: string, file: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, 'the manifest'); return Promise.resolve() } }
})

const node = (name: string, can: string | undefined, mark?: string, joining = false) => ({
  metadata: { name, labels: (mark ? { 'agenthix.io/computers': mark } : {}) as Record<string, string>, annotations: (can ? { 'agenthix.io/hardware-virtualisation': can } : {}) as Record<string, string> },
  spec: joining ? { taints: [{ key: 'agenthix.io/joining' }] } : {},
})
const none = new Set<string>()

describe('which machines may run Computers @SC-2626', () => {
  it('is each that can, unless a person switched it off', () => {
    expect(marksFor([node('a', 'yes'), node('b', 'yes'), node('c', 'no'), node('d', undefined)], { computersOff: ['b'] }, none)).toEqual({ set: { a: 'on' }, needed: true })
  })
  it('is one that is itself a virtual machine only where a person switched it on', () => {
    expect(marksFor([node('a', 'nested'), node('b', 'nested')], { computersOn: ['b'] }, none)).toEqual({ set: { b: 'on' }, needed: true })
    expect(marksFor([node('a', 'nested')], {}, none)).toEqual({ set: {}, needed: false })
  })
  it('leaves one switched off to its last Computer, and then takes the mark away', () => {
    expect(marksFor([node('a', 'yes', 'on')], { computersOff: ['a'] }, new Set(['a']))).toEqual({ set: { a: 'ending' }, needed: true })
    expect(marksFor([node('a', 'yes', 'ending')], { computersOff: ['a'] }, new Set(['a']))).toEqual({ set: {}, needed: true })
    expect(marksFor([node('a', 'yes', 'ending')], { computersOff: ['a'] }, none)).toEqual({ set: { a: null }, needed: false })
  })
  it('is none that is still joining', () => {
    expect(marksFor([node('a', 'yes', undefined, true)], {}, none)).toEqual({ set: {}, needed: false })
  })
})

const operator = {
  kind: 'Deployment', metadata: { name: 'virt-operator' },
  spec: { template: { spec: { containers: [{ name: 'virt-operator', image: 'quay.io/kubevirt/virt-operator:v1.10.0', env: [{ name: 'WATCH_NAMESPACE', value: '' }, { name: 'VIRT_API_IMAGE', value: 'by-tag' }] }] } } },
}

it('gives KubeVirt every image by its digest @SC-2626', () => {
  const [{ spec }] = asRunHere([operator]) as unknown as [typeof operator]
  const [c] = spec.template.spec.containers
  expect(c!.image).toBe(KUBEVIRT.images.VIRT_OPERATOR_IMAGE)
  expect(c!.env.filter(e => e.name === 'VIRT_API_IMAGE')).toEqual([{ name: 'VIRT_API_IMAGE', value: KUBEVIRT.images.VIRT_API_IMAGE }])
  expect(c!.env.every(e => e.name === 'WATCH_NAMESPACE' || e.value.includes('@sha256:'))).toBe(true)
  expect(() => asRunHere([{ ...operator, spec: { template: { spec: { containers: [] } } } }])).toThrow()
})

it("has KubeVirt's parts wait for room and end no agent at work, one of each @SC-2626", () => {
  const critical = { kind: 'PriorityClass', metadata: { name: 'kubevirt-cluster-critical' }, value: 1_000_000_000 }
  const [priority, one] = asRunHere([critical, operator])
  expect(priority).toEqual({ ...critical, value: -15, preemptionPolicy: 'Never' })
  expect(one!.spec).toMatchObject({ replicas: 1 })
})

describe('KubeVirt on a Site @SC-2626', () => {
  let fake: FakeMachine
  let nodes: ReturnType<typeof node>[]
  let there: object[]
  let computers: { status: { nodeName: string; phase: string } }[] | null
  const ran: string[] = []
  beforeEach(() => {
    fake = fakeMachine()
    ran.length = 0
    nodes = [node('agenthix-1', 'yes'), node('agenthix-2', 'no')]
    there = []
    computers = []
    recordCluster(fake.ctx.state, { machine: 'agenthix-1', address: '192.168.1.20' })
    const ok = (command: readonly string[], options?: { input?: string }) => {
      const line = command.slice(2).join(' ')
      if (line.startsWith('get nodes')) return Promise.resolve(JSON.stringify({ items: nodes }))
      if (line.startsWith('get namespace')) return Promise.resolve(JSON.stringify({ items: there }))
      if (line.startsWith('get virtualmachineinstances')) return computers ? Promise.resolve(JSON.stringify({ items: computers })) : Promise.reject(new Error('no such type'))
      if (line.startsWith('create --dry-run')) return Promise.resolve(`{\n    "kind": "Namespace",\n    "metadata": {\n        "name": "kubevirt"\n    }\n}\n${JSON.stringify(operator, null, 4)}\n`)
      if (line.startsWith('apply')) {
        const { items } = JSON.parse(options!.input!) as { items: { kind: string; metadata: { annotations?: object } }[] }
        ran.push(...items.map(i => `apply ${i.kind}${Object.keys(i.metadata.annotations ?? {}).length ? ', all there' : ''}`))
        if (items[0]?.kind === 'Namespace') there = items
      } else ran.push(line.replace(/ --(timeout|ignore|for).*$/, ''))
      return Promise.resolve('')
    }
    Object.assign(fake.ctx, { machineItself: { ok } as unknown as Machine })
  })
  afterEach(() => { fake.cleanup() })
  const off = () => { recordCluster(fake.ctx.state, { machine: 'agenthix-1', address: '192.168.1.20', computersOff: ['agenthix-1'] }) }

  it('is put there before the first machine is marked, and once', async () => {
    await keepComputers(fake.ctx)
    expect(ran).toEqual(['apply Namespace', 'delete priorityclass kubevirt-cluster-critical', 'apply Deployment', 'wait', 'apply KubeVirt', 'apply Namespace, all there', 'label node agenthix-1 --overwrite agenthix.io/computers=on'])
    ran.length = 0
    nodes = [node('agenthix-1', 'yes', 'on'), node('agenthix-2', 'no')]
    await keepComputers(fake.ctx)
    expect(ran).toEqual([])
  })

  it('is never loaded where no machine can or may run Computers', async () => {
    off()
    await keepComputers(fake.ctx)
    expect(ran).toEqual([])
  })

  it('goes once the last machine is switched off and its Computers have ended', async () => {
    await keepComputers(fake.ctx)
    off()
    nodes = [node('agenthix-1', 'yes', 'on')]
    ran.length = 0
    computers = [{ status: { nodeName: 'agenthix-1', phase: 'Running' } }]
    await keepComputers(fake.ctx)
    expect(ran).toEqual(['label node agenthix-1 --overwrite agenthix.io/computers=ending'])
    nodes = [node('agenthix-1', 'yes', 'ending')]
    ran.length = 0
    computers = null
    await keepComputers(fake.ctx)
    expect(ran).toEqual([])
    computers = [{ status: { nodeName: 'agenthix-1', phase: 'Succeeded' } }]
    await keepComputers(fake.ctx)
    expect(ran).toEqual(['label node agenthix-1 --overwrite agenthix.io/computers-', '-n kubevirt delete kubevirt.kubevirt.io/kubevirt', 'delete namespace kubevirt', 'delete priorityclass kubevirt-cluster-critical'])
  })
})
