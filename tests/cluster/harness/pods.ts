/** Small pods that listen and probe, hardened as every pod of ours is. */
import { restricted } from '@agenthix/core'
import { amount, asks, type Asking } from '../../../site/src/agents/cluster/overflow'
import { type Machine, type Ran, apply, first, kubectl, must, run } from './cluster'

/** Alpine, for its shell and `nc`, fixed by digest. */
export const PROBE_IMAGE = 'docker.io/library/alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf'

export type PodAsk = { namespace: string; name: string; on: Machine; labels?: Record<string, string>; script?: string; image?: string }

export const pod = ({ namespace, name, on, labels = {}, script = 'sleep infinity', image = PROBE_IMAGE }: PodAsk) => ({
  apiVersion: 'v1', kind: 'Pod', metadata: { namespace, name, labels: { app: name, ...labels } },
  spec: {
    ...restricted.pod,
    nodeSelector: { 'kubernetes.io/hostname': on.name },
    terminationGracePeriodSeconds: 0,
    containers: [{ name: 'main', image, command: ['sh', '-c', script], securityContext: restricted.container, volumeMounts: [{ name: 'tmp', mountPath: '/tmp' }] }],
    volumes: [{ name: 'tmp', emptyDir: {} }],
  },
})

/** A script that answers on each port. */
export const answering = (...ports: number[]) => `${ports.map(p => `nc -lk -p ${p} -e echo hello &`).join(' ')} wait`

/** Makes pods and waits until they run; their addresses, by name. */
export function startPods(asks: PodAsk[]): Record<string, string> {
  apply(asks.map(pod))
  const at: Record<string, string> = {}
  for (const a of asks) {
    must(kubectl(['-n', a.namespace, 'wait', '--for=condition=Ready', `pod/${a.name}`, '--timeout=180s']), `${a.name} did not start`)
    at[a.name] = must(kubectl(['-n', a.namespace, 'get', 'pod', a.name, '-o', 'jsonpath={.status.podIP}']), `${a.name} has no address`)
  }
  return at
}

export type From = { namespace: string; name: string }
export type Target = { host: string; port: number }

/** A probe says itself how it ended: one that never ran, as when a machine restarts, is no refusal. */
function saidBy(ran: Ran, who: string): boolean {
  const said = /^probe:(\w+)$/m.exec(ran.out)?.[1]
  if (!said) throw new Error(`${who} was not asked:\n${ran.out}`)
  return said === 'reached'
}
const SAYS = '&& echo probe:reached || echo probe:refused'

/** Whether a pod can open a connection. */
export const reaches = (from: From, { host, port }: Target): boolean =>
  saidBy(kubectl(['-n', from.namespace, 'exec', from.name, '--', 'sh', '-c', `nc -z -w 3 "$0" "$1" ${SAYS}`, host, String(port)]), `${from.namespace}/${from.name}`)

/** Whether a machine can, which shows that something answers there at all. */
export const machineReaches = (from: Machine, { host, port }: Target): boolean =>
  saidBy(run(from, `timeout 3 bash -c '</dev/tcp/${host}/${port}' ${SAYS}`), from.name)

/** Something that answers on a machine's own port, as sshd or a database does. */
export function listenOn(machine: Machine, port: number, address = '0.0.0.0'): void {
  const unit = `probe-${port}`
  const server = `import socketserver as s; s.ThreadingTCPServer.allow_reuse_address = True; s.ThreadingTCPServer(("${address}", ${port}), s.BaseRequestHandler).serve_forever()`
  must(run(machine, `systemctl stop ${unit} 2>/dev/null
    systemd-run --quiet --collect --unit=${unit} python3 -c '${server}'
    for i in $(seq 50); do ss -ltnH 'sport = :${port}' | grep -q . && exit 0; sleep 0.2; done; exit 1`), `Nothing listens on ${machine.name}:${port}`)
}
export const stopListening = (machine: Machine, port: number) => { run(machine, `systemctl stop probe-${port}`) }

/** A machine's memory for pods, and what of it no pod has asked for yet, in MiB, whatever size the machine has. */
export function memoryOf(machine: Machine): { all: number; unasked: number } {
  const read = (...args: string[]) => JSON.parse(must(kubectl(['get', ...args, '-o', 'json']), 'Not read')) as { items: Asking[]; status: { allocatable: { memory: string } } }
  const all = amount(read('node', machine.name).status.allocatable.memory)
  const pods = read('pods', '-A', `--field-selector=spec.nodeName=${machine.name},status.phase!=Succeeded,status.phase!=Failed`).items
  const mib = (bytes: number) => Math.floor(bytes / 1024 ** 2)
  return { all: mib(all), unasked: mib(all - pods.reduce((sum, p) => sum + asks(p, 'memory'), 0)) }
}

/** A pod that asks for the first machine's processor but for 20 thousandths, less than an agent's pod asks for. */
export function fillProcessor(namespace: string): void {
  type Item = { status: { phase?: string; allocatable: { cpu: string } }; spec: { containers: { resources?: { requests?: { cpu?: string } } }[] } }
  const thousandths = (cpu = '0') => (cpu.endsWith('m') ? Number(cpu.slice(0, -1)) : Number(cpu) * 1000)
  const read = (...args: string[]) => JSON.parse(must(kubectl(['get', ...args, '-o', 'json']), 'Not read')) as Item & { items: Item[] }
  const pods = read('pods', '-A', `--field-selector=spec.nodeName=${first.name}`).items.filter(p => p.status.phase !== 'Succeeded' && p.status.phase !== 'Failed')
  const taken = pods.flatMap(p => p.spec.containers).reduce((sum, c) => sum + thousandths(c.resources?.requests?.cpu), 0)
  const full = pod({ namespace, name: 'full', on: first })
  const cpu = `${thousandths(read('node', first.name).status.allocatable.cpu) - taken - 20}m`
  apply([{ apiVersion: 'v1', kind: 'Namespace', metadata: { name: namespace } }, { ...full, spec: { ...full.spec, containers: full.spec.containers.map(c => ({ ...c, resources: { requests: { cpu } } })) } }])
  must(kubectl(['-n', namespace, 'wait', '--for=condition=Ready', 'pod/full', '--timeout=60s']), 'It did not start')
}
