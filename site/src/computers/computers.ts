/** Starting, finding and ending the Site's Computers in its cluster. Which may start, and whose turn it is, hq decides. */
import { CLUSTER_PORTS, COMPUTER_KIND, COMPUTER_OF, COMPUTER_SIZE, computerIdOf, computerNamespace, SITE_POD_LABELS, type ComputerKept, type ComputerOf, type ComputerSize } from '@agenthix/core'
import { ClusterError, type ClusterApi } from '../agents/cluster/api'
import { computerManifests } from '../agents/cluster/boundary'
import { dropNamespace } from '../agents/cluster/containers'
import type { ClusterSite } from '../agents/cluster/place'
import { withMachines } from '../agents/cluster/siteMachines'
import { COMPUTER, computerMachine } from './machine'
import { roomForComputer, type Room } from './room'

type Instance = { metadata: { namespace: string; deletionTimestamp?: string }; status?: { phase?: string; nodeName?: string } }
type Namespace = { metadata: { name: string; uid?: string; labels?: Record<string, string>; annotations?: Record<string, string>; creationTimestamp?: string; deletionTimestamp?: string } }

const PATH = '/apis/kubevirt.io/v1'
/** Beside `COMPUTER_OF`, which says why there. */
const SECRET_HASH = 'agenthix.io/secret-hash'

function keptOn({ metadata: { annotations, creationTimestamp } }: Namespace): { of?: ComputerKept } {
  try {
    const of = JSON.parse(annotations?.[COMPUTER_OF] ?? 'null') as ComputerOf | null
    return of ? { of: { ...of, secretHash: annotations?.[SECRET_HASH] ?? null, startedAt: creationTimestamp ?? '' } } : {}
  } catch { return {} }
}

/** `ended`: its virtual machine is there no more, whatever ended it. */
export type FoundComputer = { id: string; state: 'starting' | 'running' | 'ended'; machine: string | null; of?: ComputerKept }

export class Computers {
  /** Between asking for room and taking it no other may ask, or two are given one place. */
  private turn: Promise<unknown> = Promise.resolve()

  /** `seenFrom`: the public addresses the Site is seen from, a router's perhaps, which would lead back into its network. */
  constructor(private readonly api: ClusterApi, private readonly site: ClusterSite, private readonly image: () => string, private readonly seenFrom: () => string[] = () => []) {}

  /** `ticket`: what it enters with (door.ts). */
  start(id: string, ticket: string, of: ComputerOf, size: ComputerSize = COMPUTER_SIZE): Promise<Room> {
    const mine = this.turn.then(() => this.startNow(id, ticket, of, size))
    this.turn = mine.catch(() => {})
    return mine
  }

  private async startNow(id: string, ticket: string, of: ComputerOf, size: ComputerSize): Promise<Room> {
    const namespace = computerNamespace(id)
    const room = await roomForComputer(this.api, size)
    if (typeof room === 'string') return room
    const { machines } = await withMachines(this.api, this.site)
    const [space, policy] = computerManifests({ name: namespace, relay: { ...this.site.endpoints, labels: SITE_POD_LABELS, ports: [CLUSTER_PORTS.computers] }, closed: [...machines, ...this.seenFrom()] })
    const { metadata, ...rest } = space as Namespace
    try {
      await this.api.apply(`/api/v1/namespaces/${namespace}`, { ...rest, metadata: { ...metadata, annotations: { [COMPUTER_OF]: JSON.stringify(of) } } })
      await this.api.apply(`/apis/networking.k8s.io/v1/namespaces/${namespace}/networkpolicies/only`, policy!)
      await this.api.call('POST', `${PATH}/namespaces/${namespace}/virtualmachineinstances`, { body: computerMachine({ id, machine: room.machine, image: this.image(), told: { site: `http://${this.site.called.address}:${CLUSTER_PORTS.computers}`, computerId: id, ticket }, size }) })
    } catch (err) {
      await this.end(id).catch(() => {})
      throw err
    }
    return room
  }

  /** It is in, with a secret of its own. */
  async entered(id: string, secretHash: string): Promise<void> {
    const path = `/api/v1/namespaces/${computerNamespace(id)}`
    const { metadata: { name, uid, labels, annotations, deletionTimestamp } } = await this.api.call<Namespace>('GET', path)
    if (deletionTimestamp) throw new Error(`Computer ${id} is ending.`)
    // Whole, since what an apply leaves out is taken away. Its uid: one that has just gone is not made again.
    await this.api.apply(path, { apiVersion: 'v1', kind: 'Namespace', metadata: { name, uid, labels, annotations: { ...annotations, [SECRET_HASH]: secretHash } } })
  }

  /** Every Computer that has a namespace, one whose virtual machine is gone included. */
  async found(): Promise<FoundComputer[]> {
    const { items: spaces } = await this.api.call<{ items: Namespace[] }>('GET', `/api/v1/namespaces?labelSelector=${encodeURIComponent(`agenthix.io/kind=${COMPUTER_KIND}`)}`)
    const there = spaces.filter(n => !n.metadata.deletionTimestamp).flatMap((n) => {
      const id = computerIdOf(n.metadata.name)
      return id ? [{ id, kept: keptOn(n) }] : []
    })
    if (!there.length) return []
    const { items } = await this.api.call<{ items: Instance[] }>('GET', `${PATH}/virtualmachineinstances`)
    return there.map(({ id, kept }) => {
      const its = items.find(i => i.metadata.namespace === computerNamespace(id) && !i.metadata.deletionTimestamp)
      const phase = its?.status?.phase
      return { id, machine: its?.status?.nodeName ?? null, state: !its || phase === 'Succeeded' || phase === 'Failed' ? 'ended' : phase === 'Running' ? 'running' : 'starting', ...kept }
    })
  }

  /** It and its disk are gone when this has been done, a while after it returns. */
  async end(id: string): Promise<void> {
    const namespace = computerNamespace(id)
    // First by itself: a namespace that goes waits for all in it, and this one ends at once.
    await this.api.call('DELETE', `${PATH}/namespaces/${namespace}/virtualmachineinstances/${COMPUTER}`).catch((err: unknown) => {
      if (!(err instanceof ClusterError && err.status === 404)) throw err
    })
    await dropNamespace(this.api, namespace, [])
  }
}
