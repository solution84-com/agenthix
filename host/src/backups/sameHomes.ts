/**
 * Which of a Site's machines keeps which project, recorded with each backup (ADR-0242). A backup of the first machine
 * holds the list, and the files of the first machine alone: put back after a project has moved, the list would name a
 * machine that no longer has it. So an earlier night is restored over what runs here only when every project is still
 * where it was, also once the Site has one machine again: the others' projects came to it when they left.
 */
import { homesList, parseHomes, type HomesList } from '@agenthix/core'
import { homesOf } from '../cluster/leaving'
import { siteFolder } from '../cluster/files'
import { Kubectl } from '../cluster/kubectl'
import { Refusal } from '../owner/results'
import type { Context } from '../service/context'
import { installationOf } from '../state/installation'
import type { NotAll } from './seal'

/** By machine, without the first one's. Null when it could not be told. */
export type HomesRecorded = HomesList['machines'] | null

/** As the Site's database has them: a project on its way is still where it was, until what it left there is to be removed. */
export function settledHomes({ machines, moving, left }: HomesList): HomesList['machines'] {
  if (!moving || left?.[moving.from]?.includes(moving.project)) return machines
  return Object.fromEntries(Object.entries(machines).map(([m, ids]) => [m, m === moving.to ? ids.filter(id => id !== moving.project) : ids]))
}

export async function homesToRecord(ctx: Context): Promise<HomesRecorded> {
  const here = installationOf(ctx.state).cluster
  if (!here?.others?.length || !ctx.machineItself) return {}
  return await homesOf(new Kubectl(ctx.machineItself), await siteFolder(ctx), true).then(h => h && settledHomes(h), () => null)
}

/** As a backup holds it. */
export const readHomes = (recorded: unknown): HomesRecorded | undefined =>
  (recorded === undefined ? undefined : recorded && typeof recorded === 'object' ? parseHomes(homesList({ machines: recorded as HomesList['machines'] }))?.machines ?? null : null)

/** What a backup of the first machine leaves out: the files of the projects that another machine kept. */
export function filesElsewhere(recorded: HomesRecorded | undefined, others: readonly string[] = []): Pick<NotAll, 'withoutFiles' | 'filesUntold'> {
  const ids = [...new Set([...others, ...Object.values(recorded ?? {}).flat()])]
  return { ...(ids.length ? { withoutFiles: ids } : {}), ...(recorded === null ? { filesUntold: true } : {}) }
}

/** One that is listed on two machines is on neither for certain. */
function byProject(homes: HomesList['machines'], unsure: Set<string>): Map<string, string> {
  const at = new Map<string, string>()
  for (const [machine, projects] of Object.entries(homes)) {
    for (const p of projects) {
      if (at.has(p)) unsure.add(p)
      at.set(p, machine)
    }
  }
  return at
}

export function movedSince(then: HomesList['machines'], now: HomesList['machines']): string[] {
  const unsure = new Set<string>()
  const [before, after] = [byProject(then, unsure), byProject(now, unsure)]
  return [...new Set([...before.keys(), ...after.keys()])].filter(p => unsure.has(p) || before.get(p) !== after.get(p)).sort()
}

/** `then`: absent in a backup from before it was recorded. `now`: when it is known otherwise than from the Site. */
export async function refuseWhereMoved(ctx: Context, then: HomesRecorded | undefined, now?: HomesRecorded): Promise<HomesRecorded> {
  const several = !!installationOf(ctx.state).cluster?.others?.length
  // From before it was recorded, and so from before the Site could have had other machines.
  if (!several && then === undefined) return {}
  const homes = now === undefined ? await homesToRecord(ctx) : now
  const instead = 'Choose a later night, or restore this one onto a new machine. Nothing was changed.'
  if (!homes) throw new Refusal('conflict', "Which of the site's machines keeps which project can't be told now, so an earlier night can't be restored safely. Try again once the site runs. Nothing was changed.")
  if (!then) throw new Refusal('conflict', `This backup doesn't say which of the site's machines kept which project, so it can't be restored safely. ${instead}`)
  const moved = movedSince(then, homes)
  if (!moved.length) return homes
  throw new Refusal('conflict', `${moved.length === 1 ? 'A project is' : `${moved.length} projects are`} not on the machine that kept ${moved.length === 1 ? 'it' : 'them'} that night: ${moved.join(', ')}. Restoring that night would lose track of ${moved.length === 1 ? 'its' : 'their'} files. ${instead}`, moved)
}
