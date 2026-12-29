/**
 * Before a machine goes, the Site's first machine is backed up, since the machine's projects have just moved. Its last
 * hourly backup would still name the machine as their home: restored from it, the Site could never open them again. A Site
 * that is to have one machine again has no hourly backups any more, so then it is a backup of its own, which holds them.
 */
import { Refusal } from '../owner/results'
import type { Context } from '../service/context'
import { newestOf } from './hourly/known'
import { readHourly, severalHere } from './hourly/record'
import { newestOn, takeHour } from './hourly/take'
import { exclusiveWhenFree, takeBackup } from './take'

/** `several`: it was taken while other machines were to stay. */
type Taking = { state: 'underWay' | 'taken'; several?: boolean } | { state: 'failed'; why: string }
/** By press. `turn`: one after another, however many machines are to go. */
const taking = new WeakMap<Context, { by: Map<string, Taking>; turn: Promise<unknown> }>()

/** On another machine that stays, when there is one. */
async function firstsHourly(ctx: Context, leaves: string): Promise<void> {
  const began = ctx.now().toISOString()
  // A project whose newest backup is on the one that goes has another first. The first machine's own names each of its projects'.
  const only = await newestOn(ctx, leaves)
  await takeHour(ctx, { project: id => only.includes(id), site: true }, leaves)
  const { site, projects } = readHourly(ctx)
  const last = newestOf(site)
  if (site.failed && site.failed.at >= began) throw new Error(`${site.failed.why}${site.failed.file ? `: ${site.failed.file}` : ''}`)
  if (!last || last.at < began || last.keptOn === leaves) throw new Error('none of its other machines can keep the backup')
  const still = await newestOn(ctx, leaves)
  if (still.length) throw new Error(`the last backup of ${still.length === 1 ? 'a project' : `${still.length} projects`} is on it, and ${still.length === 1 ? 'its files' : 'their files'} could not be backed up on another machine. See why on the Site's page, then try again`)
  // One that came from it, and could not be backed up since, has its files and its only backup on the first machine.
  const first = severalHere(ctx)!.machine
  const bare = (last.without ?? []).filter(id => newestOf(projects[id])?.machine === leaves && !newestOf(projects[id], b => b.keptOn !== first && b.keptOn !== leaves))
  if (bare.length) throw new Error(`${bare.length === 1 ? 'a project that was on it has its' : `${bare.length} projects that were on it have their`} only backup beside ${bare.length === 1 ? 'its' : 'their'} files, and could not be backed up on another machine. See why on the Site's page, then try again`)
}

/**
 * `press`: the one that asked for `leaves` to go, so that a later one has a backup of its own. Begins it when it has not
 * begun, and gives whether it is taken. It may take long, so it is asked again.
 */
export async function backedUpFirst(ctx: Context, press: string, leaves: string): Promise<boolean> {
  const all = taking.get(ctx) ?? { by: new Map<string, Taking>(), turn: Promise.resolve() }
  taking.set(ctx, all)
  let its = all.by.get(press)
  // The backup may since be on another that has left, or on this one, for one that was to go as well.
  const several = severalHere(ctx)
  if (its?.state === 'taken' && several && several.others.length > 1) {
    const keptOn = newestOf(readHourly(ctx).site)?.keptOn
    if (keptOn === leaves || !several.others.some(o => o.machine === keptOn)) its = undefined
  }
  // With one other machine left, the backup that counts is the Site's own.
  if (its?.state === 'taken' && its.several && (several?.others.length ?? 0) < 2) its = undefined
  if (its) {
    if (its.state !== 'underWay') all.by.delete(press)
    if (its.state === 'failed') throw new Refusal('conflict', `The Site could not be backed up before it goes: ${its.why.replace(/\.?$/, '.')} It stays in the Site.`)
    return its.state === 'taken'
  }
  all.by.set(press, { state: 'underWay' })
  let staying = false
  const work = (): Promise<unknown> => ((staying = (severalHere(ctx)?.others.length ?? 0) > 1) ? firstsHourly(ctx, leaves) : exclusiveWhenFree(ctx, 'backup', () => takeBackup(ctx, 'now')))
  all.turn = all.turn.then(work).then(
    () => all.by.set(press, { state: 'taken', several: staying }),
    (err: unknown) => all.by.set(press, { state: 'failed', why: err instanceof Error ? err.message : String(err) }),
  )
  return false
}
