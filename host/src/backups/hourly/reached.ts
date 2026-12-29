/**
 * What reads or writes another machine's files, stopped once they can no longer be reached. restic would try each file
 * again for a quarter of an hour, and no other backup, upgrade or restore can begin meanwhile.
 */
import { homeFolder } from '@agenthix/core'
import { siteFolder } from '../../cluster/files'
import type { Context } from '../../service/context'
import { machinesNow } from './machines'
import { severalHere } from './record'
import { HOURLY } from './repository'

export class NotReached extends Error {}

/** `machines`: whose files `work` uses; the first machine's own are always there. */
export async function whileReached<T>(ctx: Context, machines: readonly string[], work: (gone: AbortSignal) => Promise<T>, everyMs: number = HOURLY.lookMs): Promise<T> {
  const gone = new AbortController()
  const here = severalHere(ctx)
  const others = here ? [...new Set(machines)].filter(m => m !== here.machine) : []
  if (!others.length) return work(gone.signal)
  const root = await siteFolder(ctx)
  const folders = others.map(m => homeFolder(root, here!.machine, m))
  // A machine that left and is back has its files mounted anew, and what was begun still uses the mount before.
  const mounts = () => ctx.machineItself!.script(`for at; do awk -v at="$at" '$5 == at { print at, $1 }' /proc/self/mountinfo; done`, folders)
  const before = await mounts()
  const stopped = () => new NotReached(`${others.join(' or ')} stopped answering`)
  let looking = false
  const timer = setInterval(() => {
    if (looking) return
    looking = true
    void (async () => {
      const now = await machinesNow(ctx)
      if (!others.every(o => now.some(m => m.machine === o && m.answers)) || await mounts() !== before) gone.abort(stopped())
    })().catch(() => {}).finally(() => { looking = false })
  }, everyMs)
  timer.unref()
  try {
    const done = await work(gone.signal)
    // Between two looks it may have been away, and its folder empty meanwhile.
    if (await mounts() !== before) throw stopped()
    return done
  } finally {
    clearInterval(timer)
  }
}
