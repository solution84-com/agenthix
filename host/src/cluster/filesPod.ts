/**
 * One machine's files server as Kubernetes objects (files/main.ts), on a Site of several machines alone. Its namespace is one
 * only the host service writes to: serving files is the kernel's work, which needs a pod with every right on its machine.
 */
import { CLUSTER_PORTS, clusterFilesAddress, machineNumber } from '@agenthix/core'
import { JOINING_TAINT, LEAVING_TOLERATION, NEEDED_HERE } from './k3s'

export const FILES_NAMESPACE = 'agenthix-files'
/** On all that is one machine's, naming it. */
export const FILES_LABEL = 'agenthix.io/files-of'
export const filesName = (machine: string): string => `files-${machine}`

export type FilesParts = {
  /** The host service's own image. */
  image: string
  /** The machine, and the folder it keeps its projects in. */
  machine: string
  root: string
  /** The address each other machine has among the pods. */
  clients: readonly string[]
  /** All the Site's machines, by name. */
  machines: readonly string[]
  /** The first machine's address there, when this is another. */
  whole?: string
}

export function filesManifests({ image, machine, root, clients, machines, whole }: FilesParts): object[] {
  const labels = { app: 'files', [FILES_LABEL]: machine }
  const metadata = { name: filesName(machine), namespace: FILES_NAMESPACE, labels }
  const port = CLUSTER_PORTS.files
  return [
    { apiVersion: 'v1', kind: 'Namespace', metadata: { name: FILES_NAMESPACE, labels: { 'pod-security.kubernetes.io/enforce': 'privileged' } } },
    {
      apiVersion: 'networking.k8s.io/v1', kind: 'NetworkPolicy', metadata,
      // No run and no Computer has one of these addresses, on whichever machine it is. It calls nobody.
      spec: {
        podSelector: { matchLabels: labels }, policyTypes: ['Ingress', 'Egress'], egress: [],
        ingress: clients.length ? [{ from: clients.map(c => ({ ipBlock: { cidr: `${c}/32` } })), ports: [{ protocol: 'TCP', port }] }] : [],
      },
    },
    {
      apiVersion: 'apps/v1', kind: 'Deployment', metadata,
      spec: {
        replicas: 1, revisionHistoryLimit: 0, strategy: { type: 'Recreate' }, selector: { matchLabels: labels },
        template: {
          metadata: { labels },
          spec: {
            ...NEEDED_HERE,
            nodeSelector: { 'kubernetes.io/hostname': machine },
            // A machine that joins is opened to work only once this answers on it (joining.ts).
            tolerations: [LEAVING_TOLERATION, { key: JOINING_TAINT, operator: 'Exists', effect: 'NoSchedule' }],
            automountServiceAccountToken: false, enableServiceLinks: false,
            containers: [{
              name: 'files', image, imagePullPolicy: 'IfNotPresent',
              command: ['/sbin/tini', '--', 'node', '--enable-source-maps', '/app/dist/files.js'],
              env: [{ name: 'SITE_ROOT', value: root }, { name: 'FILES_CLIENTS', value: clients.join(',') }, { name: 'FILES_MACHINES', value: machines.join('\n') }, { name: 'FILES_WHOLE', value: whole ?? '' }],
              ports: [{ containerPort: port }],
              readinessProbe: { tcpSocket: { port }, periodSeconds: 2 },
              resources: { requests: { cpu: '20m', memory: '96Mi' }, limits: { memory: '256Mi' } },
              securityContext: { privileged: true },
              volumeMounts: [{ name: 'site', mountPath: root }],
            }],
            volumes: [{ name: 'site', hostPath: { path: root, type: 'Directory' } }],
          },
        },
      },
    },
    { apiVersion: 'v1', kind: 'Service', metadata, spec: { clusterIP: clusterFilesAddress(machineNumber(machine)), selector: labels, ports: [{ port }] } },
  ]
}
