/**
 * An hour's backups (ADR-0245), taken by the Site's first machine for all of them: one of each project, which it reads
 * over the mount it has of the project's machine, and one of all on itself that isn't a project's: the Site's database and
 * folder, and HQ where it runs there. What is of the first machine is kept on another, and the rest on the first. Each
 * machine's have a key that only the first machine holds, so whoever has a copy can't read it.
 */
import type { Context } from '../../service/context'
import { settledHomes } from '../sameHomes'
import { exclusiveWhenFree } from '../take'
import { clearPast, factsNow } from './clear'
import { atHome, backupsOf, newestOf } from './known'
import { cannotKeep, machinesNow, mostFreeFirst, type MachineNow } from './machines'
import { answerAsks } from './moveAsks'
import { backUpProjects, noneTaken, PROJECT, words, type Outcome } from './projects'
import { changeHourly, foldersHere, homesNow, readHourly, severalHere, type Backup } from './record'
import { HOURLY } from './repository'
import { backUpSite } from './siteItself'

export { ABOUT } from './siteItself'

/** The one that keeps them already, while it does and isn't leaving; else the one with the most free disk. */
export function keeperFor(before: Pick<Backup, 'keptOn' | 'at'> | null, others: readonly MachineNow[], now: Date): string | null {
  const recent = before && now.getTime() - Date.parse(before.at) < HOURLY.otherKeeperAfterMs
  const can = others.filter(m => m.answers && m.takesWork)
  if (before && others.some(m => m.machine === before.keptOn && (m.answers || recent) && (m.takesWork || !can.length))) return before.keptOn
  return can.sort(mostFreeFirst)[0]?.machine ?? before?.keptOn ?? null
}

/** Before `leaves` goes: never that one, nor one that is silent, but another that leaves later if there is no other. */
function keeperWithout(leaves: string, before: Backup | null, others: readonly MachineNow[], now: Date): string | null {
  const can = others.filter(m => m.machine !== leaves && m.answers)
  return keeperFor(can.some(m => m.machine === before?.keptOn) ? before : null, can, now) ?? can.sort(mostFreeFirst)[0]?.machine ?? null
}

/** By machine, the projects it is home to; null when that can't be told. One that is locked for its move is left out: its move backs it up. */
export function projectsByMachine(ctx: Context): Map<string, string[]> | null {
  const [homes, own] = [homesNow(ctx), foldersHere(ctx, 'projects')]
  if (!homes || !own) return null
  const { machine: first, others } = severalHere(ctx)!
  const listed = settledHomes(homes)
  return new Map([...others.map(o => o.machine), first].map(m => [
    m, (m === first ? own : listed[m] ?? []).filter(id => PROJECT.test(id) && atHome(homes, first, m, id) && (!homes.moving?.locked || homes.moving.project !== id)),
  ]))
}

/**
 * What the first machine's own backup must bring back: each project with files here, but for one that is still to arrive and
 * what a finished move left. By the folders, not by whose home the list says it is: where the two don't agree, it is here.
 */
export function comeBackWith(ctx: Context): string[] | null {
  const [homes, own] = [homesNow(ctx), foldersHere(ctx, 'projects')]
  if (!homes || !own) return null
  const { machine: first } = severalHere(ctx)!
  const { machines, moving, left } = homes
  const arrives = moving?.to === first && machines[moving.from]?.includes(moving.project) ? moving.project : null
  return own.filter(id => PROJECT.test(id) && id !== arrives && !left?.[first]?.includes(id))
}

export type Wanted = { project: (id: string) => boolean; site: boolean }
const ALL: Wanted = { project: () => true, site: true }

/** Those wanted, and how many were tried. `leaves`: the machine that is to go, on which none is kept. */
export async function takeHour(ctx: Context, wanted: Wanted = ALL, leaves?: string): Promise<number> {
  const here = severalHere(ctx)
  if (!here) return 0
  const by = projectsByMachine(ctx)
  if (!by) noneTaken(ctx, here.machine, Object.keys(readHourly(ctx).projects).filter(wanted.project), "which machine keeps it can't be told now")
  const its = [...by ?? []].map(([machine, ids]) => [machine, ids.filter(wanted.project)] as const)
  if (!wanted.site && !its.some(([, ids]) => ids.length)) return 0
  let tried = 0
  const now = await machinesNow(ctx)
  const named = (name: string) => now.find(m => m.machine === name)
  const others = now.filter(m => here.others.some(o => o.machine === m.machine))
  const before = newestOf(readHourly(ctx).site)
  const cannot: string[] = []
  const keeper = leaves ? keeperWithout(leaves, before, others, ctx.now()) : keeperFor(before, others, ctx.now())
  for (const [machine, ids] of its) {
    const keptOn = machine === here.machine ? keeper : here.machine
    // One that is silent has nothing to read: what is known of its projects' backups stays.
    if (!keptOn || !named(machine)?.answers) continue
    tried += ids.length
    const no = cannotKeep(named(keptOn))
    if (no) {
      noneTaken(ctx, machine, ids, no)
      continue
    }
    const at = ctx.now().toISOString()
    const its = await takeEach(ctx, machine, keptOn, ids)
    if (machine === here.machine) for (const [id, o] of its) if (!o.ok && !o.moved) cannot.push(id)
    if ([...its.values()].every(o => o.ok || o.moved) && wanted === ALL) changeHourly(ctx, (r) => { r.allAt = { ...r.allAt, [machine]: at } })
  }
  // After the projects, since it names the backup of each that comes back with it.
  if (wanted.site && keeper) {
    tried++
    // Those that wait for their move's backup go first, and again before each of its projects.
    await answerAsks(ctx)
    await backUpSite(ctx, here.machine, keeper, cannotKeep(named(keeper)), () => comeBackWith(ctx), cannot, ids => takeEach(ctx, here.machine, keeper, ids))
  }
  return tried
}

/** One of each, however many there are. A project that waits for its move's backup gets its turn in between. */
async function takeEach(ctx: Context, machine: string, keptOn: string, ids: readonly string[]): Promise<Map<string, Outcome>> {
  const all = new Map<string, Outcome>()
  for (let left = ids; left.length;) {
    await answerAsks(ctx)
    const now = left.slice(0, HOURLY.atOnce)
    const its = await exclusiveWhenFree(ctx, 'backup', () => backUpProjects(ctx, machine, keptOn, now))
    for (const [id, o] of its) all.set(id, o)
    left = [...now.filter((id) => { const o = its.get(id)!; return !o.ok && o.later }), ...left.slice(now.length)]
  }
  return all
}

/** What an hour of the clock takes. Past ones are cleared once a day, after it. */
export async function takeAll(ctx: Context): Promise<void> {
  await takeHour(ctx)
  await clearPast(ctx).catch((err: unknown) => ctx.log?.(`Past hourly backups were not cleared: ${words(err)}`))
}

/** The projects whose newest backup is on `machine`, and with it would go. */
export async function newestOn(ctx: Context, machine: string): Promise<string[]> {
  const { projects } = await factsNow(ctx)
  const r = readHourly(ctx)
  return Object.keys(r.projects).filter(id => (!projects || projects.has(id)) && backupsOf(r, id, m => m !== machine).away)
}

/** Once `machine` is out: what it kept went with it, and one that later has its name has none of it. */
export function wentWith(ctx: Context, machine: string): void {
  changeHourly(ctx, (r) => {
    for (const its of [r.site, ...Object.values(r.projects)]) its.backups = its.backups.filter(b => b.keptOn !== machine)
    if (r.keyOn) r.keyOn = r.keyOn.filter(m => m !== machine)
    if (r.allAt) delete r.allAt[machine]
  })
}
