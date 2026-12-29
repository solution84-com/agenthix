/**
 * An agent's container as a pod (ADR-0241): what `runtime/containerRunArgs.ts` is for Docker, with the same folders,
 * limits and hardening. Its description is stored by Kubernetes, so nothing secret is in it.
 */
import path from 'node:path'
import { HOME_LABEL, restricted } from '@agenthix/core'
import { runScratchMounts } from '../../server/artefacts/runScratch'
import { agentImageName } from '../runtime/agentImage'
import { agentLabels, installLabels } from '../runtime/containerLabels'
import { dockerSizeBytes } from '../runtime/containerLimits'
import type { AgentAsk } from '../runtime/containers/startAgent'
import { HARNESS_HOME_CONTAINER_DIR, harnessHomeFor, RUN_STAGING_CONTAINER_DIR, runStagingFor } from '../runtime/harnessHomes'
import { OPENCODE_CONFIG_CONTAINER_DIRS, OPENCODE_CONFIG_GITIGNORE } from '../runtime/openCodeConfigMounts'
import { boundaryManifests } from './boundary'
import { AGENT, CONTAINER, END_SECONDS, LABELS_ANNOTATION, NAME_ANNOTATION, namespaceFor, POD, POD_LABEL } from './containers'
import { NO_NAME_SERVER, type ClusterSite } from './place'
import { FOLDERS_ANNOTATION } from './served'
import { idleCommand } from './starting'
import { folderMounts, foldersOf, folderVolumes } from './volumes'

const CONFIG = 'opencode-config'
const MIB = 1024 ** 2

/**
 * Set aside for it on its machine: the memory an agent's programs hold in a small task (470 MB measured,
 * scripts/cluster/install.mjs), and little processor, since most wait on a model.
 */
export const setAside = (memory: string): { cpu: string; memory: string } => ({ cpu: '50m', memory: String(Math.min(512 * MIB, dockerSizeBytes(memory))) })

/** Its folders are at the same path on every machine, so its description is the same wherever it runs. */
export function agentManifests({ name, key, ctx, mounts, limits }: AgentAsk, site: ClusterSite): { around: object[]; pod: object } {
  const namespace = namespaceFor(name)
  const labels = { [LABELS_ANNOTATION]: JSON.stringify({ ...installLabels(), ...agentLabels(key, ctx) }) }
  const [itsNamespace, ...rules] = boundaryManifests({ name: namespace, site: site.endpoints, machines: site.machines, offline: key.offline === true }) as { metadata: { labels?: object } }[]
  const readOnly = mounts.locationMode === 'ro'
  const { folders, seen } = foldersOf(site.root, [
    { from: mounts.boundary.hostDir, to: mounts.boundary.containerDir, readOnly },
    ...(mounts.readOnly ?? []).map(m => ({ from: m.hostDir, to: m.containerDir, readOnly: true })),
    { from: harnessHomeFor(key), to: HARNESS_HOME_CONTAINER_DIR, readOnly: false },
    { from: runStagingFor(key), to: RUN_STAGING_CONTAINER_DIR, readOnly: true },
    ...runScratchMounts(key).map(m => ({ from: m.hostDir, to: m.containerDir, readOnly: false })),
  ])
  const { volumes, volumeMounts } = folderMounts(seen)
  const memory = String(dockerSizeBytes(limits.memory))

  return {
    around: [
      // It outlives the pod, and says whose it is, so it can go when that place does (sweep.ts).
      { ...itsNamespace, metadata: { ...itsNamespace!.metadata, labels: { ...itsNamespace!.metadata.labels, [HOME_LABEL]: site.machine }, annotations: labels } },
      ...rules,
      ...folderVolumes({ namespace, folders }),
      { apiVersion: 'v1', kind: 'ConfigMap', metadata: { namespace, name: CONFIG }, data: { '.gitignore': OPENCODE_CONFIG_GITIGNORE } },
    ],
    pod: {
      apiVersion: 'v1', kind: 'Pod',
      metadata: {
        namespace, name: POD, labels: { [POD_LABEL]: AGENT, [HOME_LABEL]: site.machine },
        annotations: { [NAME_ANNOTATION]: name, [FOLDERS_ANNOTATION]: JSON.stringify(folders.map(f => path.relative(site.root, f.path))), ...labels },
      },
      spec: {
        ...restricted.pod,
        // One that ended stays down, as one that was idle and removed does: the next run makes it again.
        restartPolicy: 'Never',
        terminationGracePeriodSeconds: END_SECONDS,
        hostAliases: [{ ip: site.called.address, hostnames: [site.called.name] }],
        ...(key.offline ? { dnsPolicy: 'None', dnsConfig: { nameservers: [NO_NAME_SERVER] } } : {}),
        containers: [{
          name: CONTAINER, image: agentImageName(), imagePullPolicy: 'IfNotPresent', command: idleCommand(),
          securityContext: restricted.container,
          resources: { requests: setAside(limits.memory), limits: { cpu: limits.cpus, memory } },
          volumeMounts: [
            { name: 'tmp', mountPath: '/tmp' },
            { name: 'command-home', mountPath: '/home/agent' },
            ...volumeMounts,
            ...OPENCODE_CONFIG_CONTAINER_DIRS.map(mountPath => ({ name: CONFIG, mountPath, readOnly: true })),
          ],
        }],
        volumes: [
          { name: 'tmp', emptyDir: { medium: 'Memory', sizeLimit: String(1024 * MIB) } },
          { name: 'command-home', emptyDir: { medium: 'Memory', sizeLimit: String(256 * MIB) } },
          { name: CONFIG, configMap: { name: CONFIG } },
          ...volumes,
        ],
      },
    },
  }
}
