/** What the kernel's file server is told to serve, as `/etc/exports` has it. */
import { createHash } from 'node:crypto'
import { SERVED_WHOLE, servedForWriting, type ServedFolder } from '@agenthix/core'

/** An empty folder in memory that the served ones are put in, so nothing beside them is there to be asked for. */
export const SERVED = '/served'

/** The user every container of the Site runs as. */
const USER = 1001

/** The same for a folder at every start, so a machine that has it mounted finds it again. */
const idOf = (folder: string) => createHash('sha256').update(folder).digest('hex').slice(0, 32)

/**
 * Whatever a machine does there counts as done by the containers' own user, so it can leave nothing of root's on this
 * one. `clients`: the addresses of the Site's other machines among the pods; a folder for any other is served to none.
 * `whole`: the one of them that is served all of this machine's folder, when it is not the Site's first.
 */
export function exportsFor(folders: readonly ServedFolder[], clients: readonly string[], whole?: string): string {
  const as = `all_squash,anonuid=${USER},anongid=${USER}`
  const at = new Map<string, Set<string>>()
  for (const { folder, to } of folders) if (clients.includes(to)) at.set(folder, (at.get(folder) ?? new Set()).add(to))
  const line = (path: string, to: Iterable<string>, options: string) => `${path} ${[...to].map(c => `${c}(${options},sync,no_subtree_check,${as})`).join(' ')}`
  return [
    ...(clients.length ? [line(SERVED, clients, 'ro,fsid=0')] : []),
    ...(whole && clients.includes(whole) ? [line(`${SERVED}/${SERVED_WHOLE}`, [whole], `rw,fsid=${idOf(SERVED_WHOLE)}`)] : []),
    ...[...at].sort(([a], [b]) => (a < b ? -1 : 1)).map(([folder, to]) => line(`${SERVED}/${folder}`, to, `${servedForWriting(folder) ? 'rw' : 'ro'},fsid=${idOf(folder)}`)),
    '',
  ].join('\n')
}
