/**
 * How K3s is started on a Site's machines (ADR-0240, ADR-0241). Plain data with no imports: the test cluster's script
 * reads this file directly with Node, so the cluster the isolation suite proves is the one these arguments make.
 */

/** The interfaces K3s's network plugin makes: the bridge this machine's pods are on, and the way to the others'. */
export const POD_BRIDGE = 'cni0'
export const POD_TUNNEL = 'flannel-wg'

/** From core's ports file, given by the caller because this file imports nothing. */
export type ClusterNumbers = { pods: string; services: string; apiPort: number }

/**
 * The most processes and threads one pod may have, the same for every pod: Kubernetes sets it for a machine, and
 * counts it for each pod. What an agent container is given today.
 */
export const POD_PROCESSES = 4096
/** Kept for the machine and K3s themselves, whatever the pods together ask for. */
const MACHINE_PROCESSES = 2048

const MIB = 1024 ** 2
/**
 * Memory kept for what Kubernetes doesn't count, or it would place agents in room that is taken: the system, K3s,
 * Docker, the host service, and on the first machine HQ, its database and the Site's own two parts. On the first they took
 * 1.5 GB when idle, and 2.2 GB with six agents at work and 100 tasks waiting. A small machine keeps half, so that it still
 * runs something.
 */
export const MEMORY_KEPT = { first: 2048 * MIB, further: 768 * MIB }
const memoryKept = (of: number, memoryBytes: number) => `${Math.floor(Math.min(of, memoryBytes / 2) / MIB)}Mi`

/** `memoryBytes`: all the machine has. */
export type StartedMachine = { name: string; address: string; memoryBytes: number }

/**
 * What a machine or its Site cannot do without: when memory runs out, an agent's program is ended before it. A pod that
 * says nothing of its memory, as the Site's own do, is otherwise the first to be. One that finds no room as it starts
 * may also end a run to have it.
 */
export const NEEDED_HERE = { priorityClassName: 'system-node-critical' }

const everyMachine = (kept: string) => [
  // NodePorts answer on no address but loopback, and the loopback ones are switched off: nothing a service publishes is
  // reachable through a machine's own address (isolation row I6). The machine's firewall closes the range as well.
  '--kube-proxy-arg=nodeport-addresses=127.0.0.0/8',
  '--kube-proxy-arg=iptables-localhost-nodeports=false',
  `--kubelet-arg=pod-max-pids=${POD_PROCESSES}`,
  `--kubelet-arg=system-reserved=pid=${MACHINE_PROCESSES},memory=${kept}`,
]

const diskBelow = (value: string) => ({ 'nodefs.available': value, 'imagefs.available': value })

/**
 * Settings of every machine that have no argument, in a file K3s reads as it starts. A pod out of memory loses the one
 * process that took it, as a container of Docker's does. Kubernetes otherwise ends all of the pod's, and an agent's
 * container holds several runs.
 *
 * With less than `diskFullPercent` of its disk free, a machine is given no new pod, and what runs there goes on: a
 * project's files stay when its pod ends, so ending pods, as K3s's own settings do at once, gives no space back. Only
 * with almost none left are they ended, before the machine itself fails.
 *
 * K3s applies network policies only once the machine has said, by its clock, that it is ready after K3s started. A
 * clock set back as the machine starts makes that the next time it says so, which would be 5 minutes later. Until then
 * the Site doesn't reach hq either.
 */
export const kubeletSettings = (diskFullPercent: number) => ({
  file: '/var/lib/rancher/k3s/agent/etc/kubelet.conf.d/60-agenthix.conf',
  content: `${JSON.stringify({
    apiVersion: 'kubelet.config.k8s.io/v1beta1', kind: 'KubeletConfiguration', singleProcessOOMKill: true, nodeStatusReportFrequency: '10s',
    evictionSoft: diskBelow(`${diskFullPercent}%`), evictionSoftGracePeriod: diskBelow('8760h'), evictionHard: diskBelow('1%'),
  })}\n`,
})

/** The Site's first machine, which runs the Kubernetes API. */
export function serverArgs(machine: StartedMachine, numbers: ClusterNumbers): string[] {
  return [
    'server',
    `--node-name=${machine.name}`,
    `--node-ip=${machine.address}`,
    `--cluster-cidr=${numbers.pods}`,
    `--service-cidr=${numbers.services}`,
    // Traffic between machines is encrypted, and only a machine whose key the cluster holds can send any.
    '--flannel-backend=wireguard-native',
    '--secrets-encryption',
    '--write-kubeconfig-mode=600',
    // What a Site does not use: K3s's own ingress, its load balancer (which opens ports on every machine), its metrics
    // and its storage provisioner, whose volumes are host paths.
    '--disable=traefik',
    '--disable=servicelb',
    '--disable=metrics-server',
    '--disable=local-storage',
    '--disable-helm-controller',
    ...everyMachine(memoryKept(MEMORY_KEPT.first, machine.memoryBytes)),
  ]
}

/** On a machine from when it joins until it has all it needs: nothing is placed there meanwhile. */
export const JOINING_TAINT = 'agenthix.io/joining'
/** For what works on a machine's own files: it starts again there while the machine is closed to new work. */
export const LEAVING_TOLERATION = { key: 'node.kubernetes.io/unschedulable', operator: 'Exists', effect: 'NoSchedule' }

/** Every further machine. Its token is read from a file, never given on the command line, where any process sees it. */
export function agentArgs(machine: StartedMachine, server: { address: string; apiPort: number }, tokenFile: string): string[] {
  return [
    'agent',
    `--node-name=${machine.name}`,
    `--node-ip=${machine.address}`,
    `--server=https://${server.address}:${server.apiPort}`,
    `--token-file=${tokenFile}`,
    // Read only as the machine is first registered, so a later start doesn't hold it again.
    `--node-taint=${JOINING_TAINT}=true:NoSchedule`,
    ...everyMachine(memoryKept(MEMORY_KEPT.further, machine.memoryBytes)),
  ]
}
