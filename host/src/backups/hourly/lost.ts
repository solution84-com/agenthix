/**
 * A lost machine's projects, brought back onto the Site's other machines from their last hourly backup (ADR-0245), when a
 * fleet admin asks. One after another: each is put together under its new machine's folder, where nothing reads it, and
 * then the Site makes it the project's own and writes down its new home.
 */
import { homeFolder, OVERFLOW, type LostProject, type LostProjects } from '@agenthix/core'
import { siteFolder } from '../../cluster/files'
import { Kubectl } from '../../cluster/kubectl'
import { homesOf, projectsOn } from '../../cluster/leaving'
import { Refusal } from '../../owner/results'
import { installed, type Context } from '../../service/context'
import { giveUpHome, siteContainerOf, takeRestoredHome } from '../../status/siteControl'
import { exclusiveWhenFree } from '../take'
import { machinesNow, mostFreeFirst, type MachineNow } from './machines'
import { whileReached } from './reached'
import { backupsOf } from './known'
import { keepFromBefore, readHourly, repositoryOf, severalHere } from './record'
import { FILES } from './repository'

type Job = { node: string; left: string[]; failed: Map<string, string> }
const jobs = new WeakMap<Context, Job>()
export const restoringNow = (ctx: Context): boolean => (jobs.get(ctx)?.left.length ?? 0) > 0

const words = (err: unknown): string => (err instanceof Error ? err.message : String(err))
const reachedIn = (now: readonly MachineNow[]) => (machine: string) => now.some(m => m.machine === machine && m.answers)

const fits = (m: MachineNow, bytes: number) => !!m.disk && m.disk.freeBytes - bytes >= m.disk.totalBytes * (OVERFLOW.diskFreePercent / 100)
const roomyFirst = (now: readonly MachineNow[], node: string, bytes = 0): MachineNow[] =>
  now.filter(m => m.machine !== node && m.answers && m.takesWork && fits(m, bytes)).sort(mostFreeFirst)

export async function lostProjects(ctx: Context, node: string): Promise<LostProjects> {
  const now = await machinesNow(ctx)
  const its = now.find(m => m.machine === node)
  const job = jobs.get(ctx)?.node === node ? jobs.get(ctx)! : null
  const kept = projectsOn(await homesOf(new Kubectl(ctx.machineItself!), await siteFolder(ctx)), node)
  const record = readHourly(ctx)
  const backupOf = (id: string): Pick<LostProject, 'backupAt' | 'from' | 'outOfReach'> => {
    const { use, away } = backupsOf(record, id, reachedIn(now))
    return { backupAt: use?.at ?? null, ...(use && use.machine !== node ? { from: use.machine } : {}), ...(away ? { outOfReach: { at: away.at, on: away.keptOn } } : {}) }
  }
  return {
    answers: its?.answers ?? false, since: its?.since ?? null,
    projects: kept.map((id): LostProject => ({
      id, ...backupOf(id), restoring: job?.left.includes(id) ?? false, ...(job?.failed.has(id) ? { problem: job.failed.get(id)! } : {}),
    })),
    to: roomyFirst(now, node)[0]?.machine ?? null,
  }
}

/** Gives once it has begun; `lostProjects` says how far it is. */
export async function restoreLost(ctx: Context, node: string, ids: readonly string[]): Promise<void> {
  if (restoringNow(ctx)) throw new Refusal('busy', "A machine's projects are being restored already. Try again when that is done.")
  if (!severalHere(ctx)) throw new Refusal('conflict', 'This Site has one machine. Nothing was changed.')
  const lost = await lostProjects(ctx, node)
  if (lost.answers) throw new Refusal('conflict', 'That machine is answering again, with the projects on it as they were. Nothing was changed.')
  const wanted = lost.projects.filter(p => ids.includes(p.id) && p.backupAt)
  if (!wanted.length) throw new Refusal('not_found', 'None of those projects has a backup to be restored from. Nothing was changed.')
  if (!lost.to) throw new Refusal('conflict', "None of the Site's other machines has the space for them. Free some space, or add a machine, then try again. Nothing was changed.")
  const job: Job = { node, left: wanted.map(p => p.id), failed: new Map() }
  jobs.set(ctx, job)
  void exclusiveWhenFree(ctx, 'restore', async () => {
    while (job.left.length) {
      const id = job.left[0]!
      await restoreOne(ctx, node, id).catch((err: unknown) => {
        job.failed.set(id, words(err))
        ctx.log?.(`Project ${id} of ${node} was not restored: ${words(err)}`)
      })
      job.left.shift()
    }
  }).catch((err: unknown) => {
    for (const id of job.left.splice(0)) job.failed.set(id, words(err))
  })
}

/** For one without a backup that can be used. Should its machine come back, its files are set aside there. */
export async function giveUpLost(ctx: Context, node: string, id: string): Promise<void> {
  const lost = await lostProjects(ctx, node)
  if (lost.answers) throw new Refusal('conflict', 'That machine is answering again, with the projects on it as they were. Nothing was changed.')
  const its = lost.projects.find(p => p.id === id)
  if (!its) throw new Refusal('not_found', 'That project is not kept on that machine any more. Nothing was changed.')
  if (its.backupAt) throw new Refusal('conflict', 'That project has a backup. Restore it instead. Nothing was changed.')
  const container = siteContainerOf(installed(ctx).site!.file)
  if (!container) throw new Refusal('failed', 'The Site is not running. Nothing was changed.')
  await giveUpHome(ctx.docker, container, { projectId: id, from: node })
  ctx.log?.(`Project ${id} goes on without the files that ${node} kept.`)
}

async function restoreOne(ctx: Context, node: string, id: string): Promise<void> {
  const { use } = backupsOf(readHourly(ctx), id, reachedIn(await machinesNow(ctx)))
  if (!use) throw new Error('it has no backup')
  const repository = await repositoryOf(ctx, use.machine, use.keptOn)
  await repository.ready()
  const include = [`/projects/${id}`, `/homes/projects/${id}`, `/homes/users/*/${id}`]
  const bytes = await repository.sizeOf(use.snapshot, FILES, include)
  const now = await machinesNow(ctx)
  if (now.find(m => m.machine === node)?.answers) throw new Error('its machine is answering again, with the project on it as it was')
  const to = roomyFirst(now, node, bytes)[0]?.machine
  if (!to) throw new Error("none of the Site's other machines has the space for it")

  const { machine: first } = severalHere(ctx)!
  const at = homeFolder(await siteFolder(ctx), first, to)
  const into = `${at}/run/arriving/${id}`
  const machine = ctx.machineItself!
  // As the user every container of the Site runs as: the Site takes it over from there.
  await machine.script('[ "$3" = here ] || mountpoint -q "$1" || { echo "its files cannot be reached" >&2; exit 1; }; rm -rf -- "$2"; mkdir -p "$2"; chown 1001:1001 "$1/run/arriving" "$2"; chmod 700 "$2"', [at, into, to === first ? 'here' : 'there'], { timeoutMs: 10 * 60_000 })
  await whileReached(ctx, [to, use.keptOn], gone => repository.stoppedBy(gone).restore(use.snapshot, FILES, include, into))
  const folders = (await machine.script('cd "$1"; for d in "projects/$2" "homes/projects/$2" homes/users/*/"$2"; do [ ! -d "$d" ] || echo "$d"; done; sync', [into, id], { timeoutMs: 10 * 60_000 })).split('\n').filter(Boolean)
  if (!folders.includes(`projects/${id}`)) throw new Error('its backup does not hold its files')
  const container = siteContainerOf(installed(ctx).site!.file)
  if (!container) throw new Error('the Site is not running')
  await takeRestoredHome(ctx.docker, container, { projectId: id, from: node, to, folders })
  // They stay: what the lost machine's last hour changed may be only there.
  keepFromBefore(ctx, id)
  ctx.log?.(`Project ${id}, which ${node} kept, was restored onto ${to}.`)
}
