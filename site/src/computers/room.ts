/** On which of the Site's machines a Computer may start now (the numbers: core's cluster/computers.ts). */
import { COMPUTER_SIZE, COMPUTERS_LABEL, DISK_ANNOTATION, parseMachineDisk, type ComputerNoRoom, type ComputerSize } from '@agenthix/core'
import { ClusterError, type ClusterApi } from '../agents/cluster/api'
import { amount, asks, podsNow, takesWork, type Asking, type Machine } from '../agents/cluster/overflow'

type Node = Machine & { metadata: Machine['metadata'] & { labels?: Record<string, string> } }
type Waiting = Asking & { metadata?: { namespace?: string }; status?: { conditions?: { type: string; status: string }[] } }

type Instance = { metadata: { namespace: string }; spec?: { nodeSelector?: Record<string, string>; domain?: { memory?: { guest?: string }; resources?: { requests?: { cpu?: string } } } }; status?: { phase?: string } }

export type Room = { machine: string } | ComputerNoRoom

export async function roomForComputer(api: ClusterApi, size: ComputerSize = COMPUTER_SIZE): Promise<Room> {
  const { memoryBytes, aroundBytes, memoryKeptFree, diskFreePercent, cpuAsked } = size
  const nodes = (await api.call<{ items: Node[] }>('GET', '/api/v1/nodes')).items.filter(n => n.metadata.labels?.[COMPUTERS_LABEL] === 'on')
  if (!nodes.length) return 'none'
  const bigEnough = (n: Node) => amount(n.status?.allocatable?.memory) * (1 - memoryKeptFree) >= memoryBytes + aroundBytes
  if (!nodes.some(bigEnough)) return 'small'
  const pods: Waiting[] = await podsNow(api)
  // Runs go first: while any waits for a place, a Computer takes none.
  if (pods.some(p => !p.spec?.nodeName && p.status?.conditions?.some(c => c.type === 'PodScheduled' && c.status === 'False'))) return 'full'
  const instances = await api.call<{ items: Instance[] }>('GET', '/apis/kubevirt.io/v1/virtualmachineinstances').then(a => a.items, (err: unknown) => {
    if (err instanceof ClusterError && err.status === 404) return []
    throw err
  })
  // One just asked for has no pod yet for a moment, and its place is taken all the same.
  const coming = instances.filter(i => i.status?.phase !== 'Succeeded' && i.status?.phase !== 'Failed' && !pods.some(p => p.metadata?.namespace === i.metadata.namespace))
  let short = false
  const fits = nodes.filter(takesWork).flatMap((n) => {
    const disk = parseMachineDisk(n.metadata.annotations?.[DISK_ANNOTATION])
    if (!disk || disk.freeBytes / disk.totalBytes < diskFreePercent / 100) return []
    const there = pods.filter(p => p.spec?.nodeName === n.metadata.name)
    const left = (what: 'cpu' | 'memory') => amount(n.status?.allocatable?.[what]) - there.reduce((sum, p) => sum + asks(p, what), 0)
    const before = coming.filter(i => i.spec?.nodeSelector?.['kubernetes.io/hostname'] === n.metadata.name)
    const memory = left('memory') - memoryBytes - aroundBytes - before.reduce((sum, i) => sum + amount(i.spec?.domain?.memory?.guest) + aroundBytes, 0)
    const cpu = left('cpu') - amount(cpuAsked) - before.reduce((sum, i) => sum + amount(i.spec?.domain?.resources?.requests?.cpu), 0)
    if (cpu < 0) return []
    if (memory >= memoryKeptFree * amount(n.status?.allocatable?.memory)) return [{ machine: n.metadata.name, memory }]
    short ||= bigEnough(n)
    return []
  })
  const [roomiest] = fits.sort((a, b) => b.memory - a.memory)
  if (roomiest) return { machine: roomiest.machine }
  return short ? 'memory' : 'full'
}
