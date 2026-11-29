/**
 * What of hq's storage volume hq's relay is given (storage spec, security rule 12): each folder it serves, mounted
 * read-only on its own from the volume, never the volume whole. The volume also holds hq's logs, its models, its
 * caches and the organisation's skill sources, which the relay never serves and so never sees.
 *
 * - hq's uploads, at the places core's upload patterns name them, below `/hq-storage` as hq-server keeps them, so a
 *   relay reads them by the same paths whatever version it is.
 * - hq's conversation store at a path of its own, outside `HQ_UPLOADS_ROOT`, so no upload path can reach it.
 *
 * A folder of a volume can be mounted only once it exists, so a one-shot service run from hq-server's image, as
 * hq-server's own user, makes each folder first, and the relay waits for it to finish.
 */
import type { InstallNames } from '../state/namespace'

/** The folders of hq's storage the upload patterns (core's `UPLOAD_PATH_PATTERNS`) serve from, and nothing beside them. */
export const RELAY_UPLOAD_FOLDERS = ['tasks', 'agents', 'people', 'teams', 'org/images'] as const

/** hq's conversation store, a folder of hq's storage. */
export const CONVERSATION_STORE_FOLDER = 'conversations'

/** Where hq-server's storage is, in hq-server and the one-shot alike; the relay's uploads root at the same path. */
export const HQ_STORAGE_MOUNT = '/hq-storage'

/** Where the relay is given the conversation store: apart from its uploads root. */
export const RELAY_CONVERSATIONS_MOUNT = '/hq-conversations'

/** The compose service that makes the folders the relay is given. */
export const STORAGE_FOLDERS_SERVICE = 'hq-storage-folders'

const readOnlyFolder = (volume: string, folder: string, target: string) =>
  ({ type: 'volume', source: volume, target, read_only: true, volume: { subpath: folder } })

/** The relay's mounts of hq's storage volume: every one a folder, read-only, none the volume itself. */
export function relayStorageVolumes(volume: string) {
  return [
    ...RELAY_UPLOAD_FOLDERS.map(folder => readOnlyFolder(volume, folder, `${HQ_STORAGE_MOUNT}/${folder}`)),
    readOnlyFolder(volume, CONVERSATION_STORE_FOLDER, RELAY_CONVERSATIONS_MOUNT),
  ]
}

/** The relay's settings that name those mounts. */
export const relayStorageEnv = () => ({
  HQ_UPLOADS_ROOT: HQ_STORAGE_MOUNT,
  HQ_CONVERSATIONS_ROOT: RELAY_CONVERSATIONS_MOUNT,
})

/**
 * The one-shot that makes each folder the relay is given, from hq-server's image and as its user (so hq-server can
 * write in what it made), with no network, no capabilities and a read-only file system beside the volume. `mkdir -p`
 * leaves a folder that is there as it is.
 */
export function storageFoldersService(names: InstallNames, hqServerImage: string, volume: string, labels: Record<string, string>) {
  return {
    image: hqServerImage,
    pull_policy: 'never',
    container_name: names.container('hq-storage-folders'),
    entrypoint: ['mkdir', '-p', ...[...RELAY_UPLOAD_FOLDERS, CONVERSATION_STORE_FOLDER].map(f => `${HQ_STORAGE_MOUNT}/${f}`)],
    volumes: [`${volume}:${HQ_STORAGE_MOUNT}`],
    network_mode: 'none',
    read_only: true,
    cap_drop: ['ALL'],
    security_opt: ['no-new-privileges:true'],
    restart: 'no',
    labels,
  }
}
