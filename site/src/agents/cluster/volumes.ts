/**
 * How a boundary's pods are given folders of their machine (ADR-0240, ADR-0241). The restricted level refuses a pod
 * that names a host path, so the Site makes each folder a volume that only one namespace may claim, and a pod names
 * the claim. Which folders may become volumes at all is the cluster's own rule, not the Site's word
 * (host/src/cluster/siteRules.ts). Plain objects, sent to the Kubernetes API as JSON.
 */

import path from 'node:path'

/** One folder of a machine, by a short name the pod's mounts use. */
export type Folder = { name: string; path: string }

export type FolderVolumes = {
  /** The boundary's namespace. */
  namespace: string
  folders: Folder[]
}

/**
 * The folder of the Site's that may become a volume (host/src/cluster/siteRules.ts) and holds `from`: every
 * repository of a place is inside its one `code` folder, and all of a workflow run's are in the run's. Its name is by
 * what it is, so it stays the same when a later start mounts more: a volume's folder can't be changed.
 */
export function folderHolding(root: string, from: string): { name: string; path: string; subPath?: string } {
  const parts = path.relative(root, from).split(path.sep)
  const [kind = '', , part = ''] = parts
  const held = (name: string) => {
    const rest = parts.slice(3)
    return { name, path: path.join(root, ...parts.slice(0, 3)), ...(rest.length ? { subPath: rest.join('/') } : {}) }
  }
  if (kind === 'projects' || kind === 'users') return held(part)
  if (kind === 'executor') return held('workflow-run')
  return { name: kind, path: from }
}

/** What a pod is to see: a folder on the machine, and where. */
export type Mount = { from: string; to: string; readOnly: boolean }

/** Each folder of the machine once, and where the pod sees it. */
export function foldersOf(root: string, mounts: Mount[]): { folders: Folder[]; seen: FolderMount[] } {
  const folders = new Map<string, Folder>()
  const seen = mounts.map(({ from, to, readOnly }) => {
    const { name, path: folder, subPath } = folderHolding(root, from)
    folders.set(name, { name, path: folder })
    return { folder: name, mountPath: to, readOnly, ...(subPath ? { subPath } : {}) }
  })
  return { folders: [...folders.values()], seen }
}

const claimName = (folder: string) => `folder-${folder}`

/** Every machine has the Site's folders at one path, its own or mounted, so where a pod runs is for the pod to say. */
const ANY_MACHINE = { required: { nodeSelectorTerms: [{ matchExpressions: [{ key: 'kubernetes.io/hostname', operator: 'Exists' }] }] } }

/** Kubernetes asks for a size, and neither counts nor limits a local folder's. */
const SIZE = '1Gi'

/** The volume a namespace's claim stands for. */
export const volumeOf = (namespace: string, claim: string) => `${namespace}-${claim.replace(/^folder-/, '')}`

export function folderVolumes({ namespace, folders }: FolderVolumes): object[] {
  return folders.flatMap(({ name, path }) => {
    const volume = volumeOf(namespace, claimName(name))
    const shared = { storageClassName: '', accessModes: ['ReadWriteOnce'], volumeMode: 'Filesystem' }
    return [
      {
        apiVersion: 'v1', kind: 'PersistentVolume', metadata: { name: volume },
        spec: {
          ...shared,
          capacity: { storage: SIZE },
          // Removing a namespace never removes a folder: the Site deletes a place's files itself.
          persistentVolumeReclaimPolicy: 'Retain',
          // Kept for this claim, so no other namespace can take it first.
          claimRef: { apiVersion: 'v1', kind: 'PersistentVolumeClaim', namespace, name: claimName(name) },
          local: { path },
          nodeAffinity: ANY_MACHINE,
        },
      },
      {
        apiVersion: 'v1', kind: 'PersistentVolumeClaim', metadata: { namespace, name: claimName(name) },
        spec: { ...shared, volumeName: volume, resources: { requests: { storage: SIZE } } },
      },
    ]
  })
}

/** Where a pod sees a folder, or one folder inside it (`subPath`). */
export type FolderMount = { folder: string; mountPath: string; subPath?: string; readOnly: boolean }

/** The two parts of a pod's description that mount folders: its volumes, and its container's mounts. */
export function folderMounts(mounts: FolderMount[]) {
  return {
    volumes: [...new Set(mounts.map(m => m.folder))].map(name => ({ name, persistentVolumeClaim: { claimName: claimName(name) } })),
    // A folder mounted inside another comes after it.
    volumeMounts: [...mounts].sort((a, b) => a.mountPath.length - b.mountPath.length)
      .map(({ folder, ...m }) => ({ name: folder, ...m })),
  }
}
