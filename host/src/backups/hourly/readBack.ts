/** A repository made ready to be written to, and what was written to it read back before it counts as a backup. */
import fs from 'node:fs'
import path from 'node:path'
import { homeFolder } from '@agenthix/core'
import { siteFolder } from '../../cluster/files'
import type { Context } from '../../service/context'
import { KEPT, repositoryOf, severalHere } from './record'
import { giveRecoveryKey } from './recoveryKey'
import { BEGAN, HourlyKeyRefused, type Repository } from './repository'

/**
 * One that another key made is of a Site before this one, whose first machine was lost. It stays beside the new one, for
 * whoever has its recovery key.
 */
async function setAside(ctx: Context, machine: string, keptOn: string): Promise<void> {
  const name = `${machine}-before-${ctx.now().getTime()}`
  const here = severalHere(ctx)!.machine
  if (keptOn === here) fs.renameSync(ctx.state.path('backups', 'hourly', machine), ctx.state.path('backups', 'hourly', name))
  else await ctx.machineItself!.script('mountpoint -q "$1"; mv -- "$1/$2/$3" "$1/$2/$4"', [homeFolder(await siteFolder(ctx), here, keptOn), KEPT, machine, name])
  ctx.log?.(`The backups of ${machine} that ${keptOn} had from before are kept there as ${path.posix.join(KEPT, name)}.`)
}

export async function readyRepository(ctx: Context, machine: string, keptOn: string, gone: AbortSignal): Promise<Repository> {
  let repository = await repositoryOf(ctx, machine, keptOn, gone)
  let made: boolean
  try {
    made = await repository.ready()
  } catch (err) {
    if (!(err instanceof HourlyKeyRefused)) throw err
    await setAside(ctx, machine, keptOn)
    repository = await repositoryOf(ctx, machine, keptOn, gone)
    made = await repository.ready()
  }
  const first = severalHere(ctx)!.machine
  if (machine === first && keptOn !== first) await giveRecoveryKey(ctx, repository, keptOn, made)
  return repository
}

/**
 * restic names each file of these folders by the SHA-256 of what is in it. Read past the memory where the disk allows it.
 * One that isn't what was written is removed, so that no later backup counts on it.
 */
export const ADDED = `cd "$1"
sum() { sha256sum | cut -d' ' -f1; }
direct=
find data index snapshots -type f -newer "$2" ! -name '*-tmp-*' | while IFS= read -r f; do
  [ -n "$direct" ] || if dd if="$f" of=/dev/null iflag=direct bs=1M count=1 2>/dev/null; then direct=yes; else direct=no; fi
  if [ "$direct" = yes ]; then got=$(dd if="$f" iflag=direct bs=1M 2>/dev/null | sum); else got=$(sum < "$f"); fi
  if [ "$got" = "\${f##*/}" ]; then case $f in snapshots/*) echo "whole \${f##*/}";; esac; else echo "other $f"; rm -f -- "$f"; fi
done`

/** Throws unless all that was added since the repository was made ready, these snapshots among it, is on the disk as it was written. */
export async function readBack(ctx: Context, repository: Repository, snapshots: readonly string[]): Promise<void> {
  if (!snapshots.length) return
  const said = (await ctx.machineItself!.script(ADDED, [repository.place.folder, BEGAN], { timeoutMs: 6 * 60 * 60_000 })).split('\n').filter(Boolean)
  if (said.some(l => l.startsWith('other '))) {
    await repository.withoutMissing()
    throw new Error('what was written is not what is read back. The disk that keeps the backup may be failing')
  }
  if (!snapshots.every(s => said.includes(`whole ${s}`))) throw new Error('it could not be read back')
}
