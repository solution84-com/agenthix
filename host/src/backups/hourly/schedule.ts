/**
 * When the hourly backups run: once in every hour of the clock, and as soon as the machine is free when the hour finds a
 * change or another backup under way. A project without any has its first at once, and one that failed is tried again
 * after ten minutes. A project a Computer has pushed to is backed up at once.
 */
import fs from 'node:fs'
import { homeFolder } from '@agenthix/core'
import { siteFolder } from '../../cluster/files'
import type { Context } from '../../service/context'
import { installationOf } from '../../state/installation'
import { BackupStore } from '../store'
import { forgetHourly } from './clear'
import { newestOf } from './known'
import { answerArrived, arrivedHere, mayBackUp, startMoveBackups } from './moveAsks'
import { PROJECT, words } from './projects'
import { changeHourly, namesHere, readHourly, severalHere, type Kept } from './record'
import { HOURLY } from './repository'
import { projectsByMachine, takeAll, takeHour } from './take'

/** Under a machine's folder, written by the Site: one empty file for each project that is to be backed up at once. */
export const SOON = 'run/back-up-soon'

/** On a Site that has one machine again, one of its own backups since then holds all there is. */
async function onItsOwn(ctx: Context): Promise<void> {
  const { projects, site, aloneSince } = readHourly(ctx)
  if (!site.backups.length && !Object.values(projects).some(its => its.failed || its.backups.some(b => !b.before))) return
  if (!aloneSince) return changeHourly(ctx, (r) => { r.aloneSince = ctx.now().toISOString() })
  const own = await new BackupStore(ctx.state).list()
  if (own.some(b => ['nightly', 'now'].includes(b.header.kind) && b.header.takenAt > aloneSince)) forgetHourly(ctx)
}

export async function hourlyTick(ctx: Context): Promise<'taken' | 'soon' | null> {
  if (!severalHere(ctx) && !installationOf(ctx.state).cluster?.joined) await onItsOwn(ctx)
  if (!mayBackUp(ctx)) return null
  if (readHourly(ctx).aloneSince) changeHourly(ctx, (r) => { delete r.aloneSince })
  const hour = new Date(Math.floor(ctx.now().getTime() / HOURLY.everyMs) * HOURLY.everyMs).toISOString()
  if (readHourly(ctx).triedHour !== hour) {
    await takeAll(ctx)
    // Only now: one that an upgrade or a restore kept from ending is taken once that has.
    changeHourly(ctx, (r) => { r.triedHour = hour })
    return 'taken'
  }
  if (await takeArrived(ctx)) return 'taken'
  const { projects, site } = readHourly(ctx)
  const due = (its: Kept | undefined) => (its?.failed ? !justFailed(ctx, its) : !its?.backups.some(b => !b.before))
  if ((await takeHour(ctx, { project: id => due(projects[id]), site: due(site) || mayHaveMore(ctx) })) > 0) return 'taken'
  return (await takeSoon(ctx)) ? 'soon' : null
}

/** The own one was taken without the last backup of a project, and that is beside it by now. */
function mayHaveMore(ctx: Context): boolean {
  const { projects, site } = readHourly(ctx)
  const own = newestOf(site)
  return !site.failed && !!own?.without?.some(id => newestOf(projects[id], b => b.machine === own.machine && b.keptOn === own.keptOn && b.at > own.at))
}

/**
 * For projects that moved to this machine: they come back with it only from a backup of the Site's database that has them
 * here and that names their own, so both are taken as an hour takes them. False when none waits.
 */
async function takeArrived(ctx: Context): Promise<boolean> {
  const asks = arrivedHere(ctx)
  if (!asks.length) return false
  const here = new Set(projectsByMachine(ctx)?.get(severalHere(ctx)!.machine) ?? asks.map(a => a.project))
  const began = ctx.now().toISOString()
  await takeHour(ctx, { project: id => here.has(id), site: true })
  await answerArrived(ctx, asks, began)
  return true
}

const justFailed = (ctx: Context, its: Kept | undefined): boolean => !!its?.failed && ctx.now().getTime() - Date.parse(its.failed.at) < HOURLY.againAfterMs

/** True when any was asked for. One that is on its way to a machine is asked for there, and waits until that is its home. */
async function takeSoon(ctx: Context): Promise<boolean> {
  const { machine: first } = severalHere(ctx)!
  const root = await siteFolder(ctx)
  const { projects } = readHourly(ctx)
  const asked = new Set<string>()
  for (const [machine, ids] of projectsByMachine(ctx) ?? []) {
    if (!ids.length) continue
    const folder = `${homeFolder(root, first, machine)}/${SOON}`
    const names = machine === first ? namesHere(ctx, SOON) ?? []
      : (await ctx.machineItself!.script('[ ! -d "$1" ] || ls -A "$1"', [folder]).catch(() => '')).split('\n')
    const now = names.filter(id => PROJECT.test(id) && ids.includes(id) && !justFailed(ctx, projects[id]))
    if (!now.length) continue
    // Taken away first, so that a push that comes meanwhile asks again. One that fails is tried again by itself.
    if (machine === first) for (const id of now) fs.rmSync(ctx.state.path('site', 'data', SOON, id), { force: true })
    else if (!(await ctx.machineItself!.script('cd "$1"; shift; rm -f -- "$@"', [folder, ...now]).then(() => true, () => false))) continue
    for (const id of now) asked.add(id)
  }
  if (!asked.size) return false
  await takeHour(ctx, { project: id => asked.has(id), site: false })
  return true
}

export function startHourlyBackups(ctx: Context, everyMs: number = HOURLY.lookMs): () => void {
  let busy = false
  let stopMoves = () => {}
  let ended = false
  const begin = async () => {
    await ctx.backupIO.endRestic()
    ended = true
    stopMoves = startMoveBackups(ctx)
  }
  const timer = setInterval(() => {
    if (busy) return
    busy = true
    ;(ended ? hourlyTick(ctx) : begin()).catch((err: unknown) => ctx.log?.(`The hourly backups could not be taken: ${words(err)}`)).finally(() => { busy = false })
  }, everyMs)
  timer.unref()
  return () => {
    clearInterval(timer)
    stopMoves()
  }
}
