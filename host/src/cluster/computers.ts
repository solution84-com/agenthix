/**
 * What a Site needs to run Computers (ADR-0243): KubeVirt, kept there only while one of its machines may run them, and a
 * mark on each such machine. The Site's first machine sees to it, for all of them.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { COMPUTERS_LABEL, type MachineComputers, VIRTUALISATION_ANNOTATION } from '@agenthix/core'
import type { Context } from '../service/context'
import { type ClusterMachine, installationOf } from '../state/installation'
import { download } from './downloads'
import { JOINING_TAINT } from './k3s'
import { Kubectl } from './kubectl'
import { KUBEVIRT_CHANGES, KUBEVIRT_SETTINGS } from './kubevirt'
import { KUBEVIRT } from './pins'

type Node = {
  metadata: { name: string; labels?: Record<string, string>; annotations?: Record<string, string> }
  spec?: { taints?: { key: string }[] }
}
type Computer = { status?: { nodeName?: string; phase?: string } }
type Resource = { kind: string; metadata: { name: string; annotations?: Record<string, string> }; spec?: unknown }

const NAMESPACE = 'kubevirt'
/** On KubeVirt's namespace: what was put there, so that a release with another version puts its own. */
const GIVEN = 'agenthix.io/given'
const OPERATOR = 'kubevirt-operator.yaml'
const PRIORITY = ['delete', 'priorityclass', 'kubevirt-cluster-critical', '--ignore-not-found']
const given = createHash('sha256').update(JSON.stringify([KUBEVIRT, KUBEVIRT_SETTINGS, KUBEVIRT_CHANGES])).digest('hex').slice(0, 16)

type Switched = Pick<ClusterMachine, 'computersOff' | 'computersOn'>
export type Marks = { set: Record<string, MachineComputers | null>; needed: boolean }

/** A machine that is itself a virtual machine runs them slowly, one inside the other, so only where a person switched them on. */
const may = (can: string | undefined, name: string, { computersOff = [], computersOn = [] }: Switched): boolean =>
  can === 'nested' ? computersOn.includes(name) : can === 'yes' && !computersOff.includes(name)

/** `busy`: the machines a Computer is on. One switched off keeps its mark until the last of them has ended. */
export function marksFor(nodes: readonly Node[], switched: Switched, busy: ReadonlySet<string>): Marks {
  const set: Marks['set'] = {}
  let needed = false
  for (const { metadata: { name, labels, annotations }, spec } of nodes) {
    if (spec?.taints?.some(t => t.key === JOINING_TAINT)) continue
    const can = may(annotations?.[VIRTUALISATION_ANNOTATION], name, switched)
    const wanted = can ? 'on' : busy.has(name) ? 'ending' : null
    if (wanted) needed = true
    if ((labels?.[COMPUTERS_LABEL] ?? null) !== wanted) set[name] = wanted
  }
  return { set, needed }
}

/** The release's manifest as a Site runs it: with KUBEVIRT_CHANGES, and each image by its digest instead of its tag. */
export function asRunHere(resources: readonly Resource[]): Resource[] {
  return resources.map((r) => {
    if (r.kind === 'Namespace') return { ...r, metadata: { ...r.metadata, annotations: { ...r.metadata.annotations, [GIVEN]: given } } }
    if (r.kind === 'PriorityClass') return { ...r, ...KUBEVIRT_CHANGES.PriorityClass }
    if (r.kind !== 'Deployment' || r.metadata.name !== 'virt-operator') return r
    const d = structuredClone(r) as Resource & { spec: { replicas?: number; template: { spec: { containers: { name: string; image: string; env?: { name: string; value?: string }[] }[] } } } }
    d.spec.replicas = KUBEVIRT_CHANGES.operator.replicas
    const c = d.spec.template.spec.containers.find(x => x.name === 'virt-operator')
    if (!c) throw new Error('KubeVirt\'s manifest is not the one this release was tested with')
    c.image = KUBEVIRT.images.VIRT_OPERATOR_IMAGE
    c.env = [...(c.env ?? []).filter(e => !(e.name in KUBEVIRT.images)), ...Object.entries(KUBEVIRT.images).map(([name, value]) => ({ name, value }))]
    return d
  })
}

async function putKubeVirt(ctx: Context, kubectl: Kubectl): Promise<void> {
  const file = ctx.state.path('cluster', 'downloads', OPERATOR)
  await download(`https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT.version}/${OPERATOR}`, KUBEVIRT.manifests[OPERATOR], file)
  const read = await kubectl.call(['create', '--dry-run=client', '-o', 'json', '-f', '-'], { input: fs.readFileSync(file, 'utf8') })
  const resources = asRunHere(readAll(read))
  const isOne = (kind: string) => (r: Resource) => r.kind === kind
  // The namespace says that all of it is there, so it says so last.
  const named = resources.filter(isOne('Namespace')).map(r => ({ ...r, metadata: { ...r.metadata, annotations: {} } }))
  await kubectl.apply(named)
  // One that is there can't be changed. What runs by it already keeps the place it has.
  await kubectl.call(PRIORITY)
  await kubectl.apply(resources.filter(r => r.kind !== 'Namespace'))
  await kubectl.call(['wait', '--for=condition=Established', 'crd/kubevirts.kubevirt.io', '--timeout=60s'], { timeoutMs: 90_000 })
  await kubectl.apply([KUBEVIRT_SETTINGS])
  await kubectl.apply(resources.filter(isOne('Namespace')))
}

/** `kubectl` writes one after another, or one list of them all. */
function readAll(text: string): Resource[] {
  const parsed = JSON.parse(`[${text.trim().replace(/\n}\s*\n?\{/g, '\n},{')}]`) as (Resource & { items?: Resource[] })[]
  return parsed.flatMap(r => r.items ?? [r])
}

/** KubeVirt takes away what it put on the machines itself, before what would do so is gone. */
async function removeKubeVirt(kubectl: Kubectl): Promise<void> {
  await kubectl.call(['-n', NAMESPACE, 'delete', 'kubevirt.kubevirt.io/kubevirt', '--ignore-not-found', '--timeout=300s'], { timeoutMs: 330_000 })
  await kubectl.call(['delete', 'namespace', NAMESPACE, '--ignore-not-found', '--timeout=120s'], { timeoutMs: 150_000 })
  await kubectl.call(PRIORITY)
}

/** Which machines may run Computers is made so, and KubeVirt is there or not to match. */
export async function keepComputers(ctx: Context): Promise<void> {
  const here = installationOf(ctx.state).cluster
  if (!here || here.joined || !ctx.machineItself) return
  const kubectl = new Kubectl(ctx.machineItself)
  const nodes = await kubectl.list<Node>(['nodes'])
  const was = (JSON.parse(await kubectl.call(['get', 'namespace', '-o', 'json', `--field-selector=metadata.name=${NAMESPACE}`])) as { items: Resource[] }).items[0]
  const computers = was ? await kubectl.list<Computer>(['virtualmachineinstances.kubevirt.io', '-A']).catch(() => null) : []
  // Where they are can't be told while KubeVirt is starting, and then none is taken for ended.
  const on = computers ? computers.filter(c => c.status?.phase !== 'Succeeded' && c.status?.phase !== 'Failed').flatMap(c => c.status?.nodeName ?? []) : nodes.map(n => n.metadata.name)
  const { set, needed } = marksFor(nodes, here, new Set(on))
  // KubeVirt before the marks: a Computer sent to a machine waits there for it.
  if (needed && was?.metadata.annotations?.[GIVEN] !== given) await putKubeVirt(ctx, kubectl)
  for (const [node, mark] of Object.entries(set)) await kubectl.call(['label', 'node', node, '--overwrite', mark ? `${COMPUTERS_LABEL}=${mark}` : `${COMPUTERS_LABEL}-`])
  if (!needed && was) await removeKubeVirt(kubectl)
}

/** From the host service's start, on the Site's first machine; the others have nothing to do. */
export function watchComputers(ctx: Context, everyMs: number, log: (line: string) => void): () => void {
  let looking = false
  let said = ''
  const look = () => {
    if (looking) return
    looking = true
    keepComputers(ctx).then(() => { said = '' }, (err: unknown) => {
      const why = `Computers could not be made ready on this Site: ${err instanceof Error ? err.message : String(err)}`
      if (why !== said) log(why)
      said = why
    }).finally(() => { looking = false })
  }
  look()
  const timer = setInterval(look, everyMs)
  return () => clearInterval(timer)
}
