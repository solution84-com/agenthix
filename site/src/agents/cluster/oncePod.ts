/**
 * A container that runs one command, as a pod (ADR-0241): what `runtime/containers/dockerOnceArgs.ts` is for Docker.
 * Its description is stored by Kubernetes, so it holds neither the command nor any value: both go in as it is started.
 *
 * Two of Docker's settings have no equal here. A folder in memory can't refuse to run programs, and the most
 * processes is one number for every pod (host/src/cluster/k3s.ts), not each one's own.
 */
import { HOME_LABEL, restricted } from '@agenthix/core'
import { installLabels } from '../runtime/containerLabels'
import type { OnceAsk, OnceNetwork } from '../runtime/containers/openOnce'
import { NO_NAME_SERVER, type ClusterSite } from './place'
import { onceManifests } from './boundary'
import { CONTAINER, END_SECONDS, LABELS_ANNOTATION, NAME_ANNOTATION, namespaceFor, ONCE, POD, POD_LABEL } from './containers'
import { onMachines } from './siteMachines'
import { idleCommand } from './starting'
import { folderMounts, foldersOf, folderVolumes } from './volumes'

const MIB = 1024 ** 2

function dnsOf(network: OnceNetwork): object {
  const only = (nameservers: string[]) => ({ dnsPolicy: 'None', dnsConfig: { nameservers } })
  switch (network.kind) {
    case 'none': return only([NO_NAME_SERVER])
    case 'outside': return {}
    case 'proxied': return only([network.proxy])
    case 'proxy': return network.nameServers?.length ? only(network.nameServers) : {}
  }
}

export function onceObjects(ask: Omit<OnceAsk, 'kind'> & Partial<Pick<OnceAsk, 'kind'>>, site: Pick<ClusterSite, 'machine' | 'root' | 'machines'>): { around: object[]; pod: object; volumes: string[] } {
  const namespace = namespaceFor(ask.name)
  const { folders, seen } = foldersOf(site.root, (ask.folders ?? []).map(f => ({ from: f.source, to: f.target, readOnly: f.readOnly })))
  const { volumes, volumeMounts } = folderMounts(seen)
  const made = folderVolumes({ namespace, folders }) as { kind: string; metadata: { name: string } }[]
  const memory = (ask.memoryFolders ?? []).map((f, i) => ({ name: `memory-${i}`, ...f }))
  const { memoryBytes, cpus } = ask.limits

  return {
    around: [...onceManifests(namespace, ask.network, site.machines, { [HOME_LABEL]: site.machine }), ...made],
    volumes: made.filter(o => o.kind === 'PersistentVolume').map(o => o.metadata.name),
    // The Site's own work on its files is done beside them.
    pod: onMachines({
      apiVersion: 'v1', kind: 'Pod',
      metadata: {
        namespace, name: POD, labels: { [POD_LABEL]: ONCE, [HOME_LABEL]: site.machine },
        annotations: { [NAME_ANNOTATION]: ask.name, [LABELS_ANNOTATION]: JSON.stringify({ ...installLabels(), ...ask.labels }) },
      },
      spec: {
        ...restricted.pod,
        securityContext: {
          ...restricted.pod.securityContext,
          ...(ask.user === undefined ? {} : { runAsUser: ask.user, runAsGroup: ask.user }),
          // The proxy answers on the ports its run was approved for, below 1024 too, with no right of root's.
          ...(ask.network.kind === 'proxy' ? { sysctls: [{ name: 'net.ipv4.ip_unprivileged_port_start', value: '0' }] } : {}),
        },
        restartPolicy: 'Never',
        terminationGracePeriodSeconds: END_SECONDS,
        ...dnsOf(ask.network),
        containers: [{
          name: CONTAINER, image: ask.image, imagePullPolicy: 'IfNotPresent', command: idleCommand(),
          securityContext: restricted.container,
          resources: {
            // Git's own work is short, and brings a run's branch back, so it starts on a full machine too.
            requests: ask.kind === 'commit-helper' ? { cpu: '1m', memory: String(MIB) } : { cpu: '20m', memory: String(Math.min(64 * MIB, memoryBytes ?? Infinity)) },
            limits: { ...(cpus === undefined ? {} : { cpu: String(cpus) }), ...(memoryBytes === undefined ? {} : { memory: String(memoryBytes) }) },
          },
          volumeMounts: [...memory.map(({ name, target }) => ({ name, mountPath: target })), ...volumeMounts],
        }],
        volumes: [...memory.map(({ name, bytes }) => ({ name, emptyDir: { medium: 'Memory', sizeLimit: String(bytes) } })), ...volumes],
      },
    }, [site.machine]),
  }
}
