/** A site is erased or moved from its first machine alone: its other machines would be left in a cluster with no site. */
import { Refusal } from '../owner/results'
import type { Context } from '../service/context'
import { installationOf } from '../state/installation'

export function refuseWithOtherMachines(ctx: Context, done: 'erased' | 'moved'): void {
  const others = installationOf(ctx.state).cluster?.others?.length ?? 0
  if (!others) return
  throw new Refusal('conflict', `Not ${done}: ${others === 1 ? 'another machine is' : `${others} other machines are`} part of the site on ${ctx.machine.name}. Remove ${others === 1 ? 'it' : 'them'} from the site first, in the Fleet Console. Nothing changed.`)
}
