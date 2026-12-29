/**
 * The key a person keeps to open the first machine's own hourly backup, which another machine has (ADR-0245). Without
 * one, only the first machine can open that copy: it is of no use once that machine is lost. It is kept beside the key
 * that machine opens the copy with anyway, so that a copy begun on another machine opens with it too.
 */
import fs from 'node:fs'
import { keyWords, newPersonKey, parseKeyWords } from '../keys'
import { Refusal } from '../../owner/results'
import type { Context } from '../../service/context'
import { exclusiveWhenFree } from '../take'
import { newestOf } from './known'
import { changeHourly, readHourly, repositoryOf, severalHere, statePath } from './record'
import { whileReached } from './reached'
import type { Repository } from './repository'

const FILE = ['backups', 'hourly', 'recovery-key']

export type RecoveryKeySet = { keptOn: string | null }

function refuseOnOne(ctx: Context): string {
  const here = severalHere(ctx)
  if (!here) throw new Refusal('conflict', 'A recovery key opens the hourly backup of a Site of several machines, on the first of them. This machine takes none. Nothing was changed.')
  return here.machine
}

export function newRecoveryKey(ctx: Context): { key: string } {
  refuseOnOne(ctx)
  return { key: newPersonKey().words }
}

/** From now on this one opens it, and no earlier one does. */
export async function setRecoveryKey(ctx: Context, typed: string): Promise<RecoveryKeySet> {
  const machine = refuseOnOne(ctx)
  const bytes = parseKeyWords(typed)
  if (!bytes) throw new Refusal('malformed', 'That is not a key this host service made. Nothing was changed.')
  return exclusiveWhenFree(ctx, 'backup', async () => {
    ctx.state.writePrivate(FILE, keyWords(bytes))
    changeHourly(ctx, (r) => { r.keyMadeAt = ctx.now().toISOString(); delete r.keyOn })
    const { keptOn } = newestOf(readHourly(ctx).site) ?? {}
    if (!keptOn) return { keptOn: null }
    await whileReached(ctx, [keptOn], async (gone) => {
      const repository = await repositoryOf(ctx, machine, keptOn, gone)
      await repository.ready()
      await giveRecoveryKey(ctx, repository, keptOn)
    })
    return { keptOn }
  })
}

/** The person's key opens this repository, once. `made`: it is a new one, whatever its place had before. */
export async function giveRecoveryKey(ctx: Context, repository: Repository, keptOn: string, made = false): Promise<void> {
  // Forgotten first: giving it may fail, and the next hour finds the new one already there.
  if (made) changeHourly(ctx, (r) => { if (r.keyOn) r.keyOn = r.keyOn.filter(m => m !== keptOn) })
  if (readHourly(ctx).keyOn?.includes(keptOn) || !fs.existsSync(ctx.state.path(...FILE))) return
  await repository.setOtherKey(`${await statePath(ctx)}/${FILE.join('/')}`)
  changeHourly(ctx, (r) => { r.keyOn = [...new Set([...r.keyOn ?? [], keptOn])] })
}
