/** The hourly backup of all on the first machine that isn't a project's: the databases, HQ's storage, and the Site's folder. */
import crypto from 'node:crypto'
import { installed, type Context } from '../../service/context'
import type { FolderSource } from '../io'
import { manifestOf, PART, sources } from '../parts'
import { newHeader, type BackupHeader } from '../seal'
import { exclusiveWhenFree, nightOf } from '../take'
import { newestOf } from './known'
import { stillUnread, unreadWhy, words, type Outcome } from './projects'
import { whileReached } from './reached'
import { readBack, readyRepository } from './readBack'
import { changeHourly, failed, readHourly, statePath } from './record'
import { FILES } from './repository'

/** Read without a key, as a sealed backup's is: what the newest one of HQ or the Site is. */
export const ABOUT = 'hourly-backup.json'
/** Inside the backup, and written last: without it, the rest of its parts are not a whole one. */
export const MANIFEST = 'manifest'
export const DUMPS = { [PART.hqDatabase]: 'hq-database', [PART.siteDatabase]: 'site-database' } as const
export const FOLDERS = { [PART.hqStorage]: `${FILES}/hq-storage`, [PART.siteData]: `${FILES}/site`, [PART.consoleState]: `${FILES}/console` } as const
export const idTag = (id: string): string => `id=${id}`

/** What of the Site's folder is a project's, or no use to a Site that comes back. */
const LEFT_OUT = ['projects/*', 'homes/projects/*', 'run/arriving', 'run/left', 'run/move-backups', 'run-scratch', 'run-staging', 'executor', 'git-file-reads']

/** The projects that come back with it, each from the backup named here: null for one that has none there. `older`: something of it since then could not be backed up beside it. */
export type WithIt = { id: string; at: string | null; snapshot: string | null; older?: true }

class Unread extends Error {
  constructor(readonly what: { why: string; file?: string }) { super(what.why) }
}

/** What is read before its projects, and is a whole backup only once the manifest names those. */
type Parts = { header: BackupHeader; manifest: Awaited<ReturnType<typeof manifestOf>>; snapshots: string[] }

/** How often it looks again for projects that came meanwhile. After that it is whole without them, and names them. */
const LOOKS = 10

/**
 * One of all here that isn't a project's, and, beside it on `keptOn`, the last backup of each project that must come back
 * with it. In the order a sealed backup reads them (parts.ts): the databases, the folders, and then the projects. `no`: why
 * `keptOn` can't take it. `projects`: those now; null when that can't be told. `cannot`: those that failed just now.
 * `backUp`: takes these, and gives how each went. One that can't be backed up keeps no other from its, and is named.
 * Writes down how it went, and holds the machine only while it reads or writes.
 */
export async function backUpSite(
  ctx: Context, machine: string, keptOn: string, no: string | null, projects: () => readonly string[] | null, cannot: Iterable<string>, backUp: (ids: readonly string[]) => Promise<Map<string, Outcome>>,
): Promise<void> {
  const at = ctx.now()
  const alone = <T>(does: (gone: AbortSignal) => Promise<T>) => exclusiveWhenFree(ctx, 'backup', () => whileReached(ctx, [keptOn], does))
  const now = () => {
    const ids = projects()
    if (!ids) throw new Error("which projects are kept there can't be told now")
    return ids
  }
  try {
    if (no) throw new Error(no)
    const before = now()
    const parts = await alone(gone => takeParts(ctx, machine, keptOn, at, before, gone))
    const given = new Set(cannot)
    const tried = new Set<string>()
    // From here to the manifest nothing may be awaited but what holds the machine: an upgrade, a restore or another of these
    // would come in between, and the databases would then be from before it.
    for (let look = 1; ; look++) {
      // The database may be from before one came or went meanwhile, or from after.
      const lacks = await alone(gone => finish(ctx, machine, keptOn, parts, [...new Set([...before, ...now()])], look === LOOKS ? null : given, gone))
      if (!lacks.length) return
      for (const [id, o] of await backUp(lacks)) {
        // One that isn't there by the list may have come only just now, and is looked for once more.
        if (!o.ok && (!o.moved || tried.has(id))) given.add(id)
        tried.add(id)
      }
    }
  } catch (err) {
    const what = err instanceof Unread ? err.what : { why: words(err) }
    changeHourly(ctx, r => failed(r.site, machine, at.toISOString(), what))
    ctx.log?.(`The hourly backup of ${machine} did not complete: ${what.why}${what.file ? `: ${what.file}` : ''}`)
  }
}

async function takeParts(ctx: Context, machine: string, keptOn: string, at: Date, projects: readonly string[], gone: AbortSignal): Promise<Parts> {
  const { hq, site } = installed(ctx)
  const repository = await readyRepository(ctx, machine, keptOn, gone)
  const header: BackupHeader = newHeader({
    id: crypto.randomBytes(4).toString('hex'), kind: 'hourly', namespace: ctx.names.namespace, machine: ctx.machine.name, siteName: site!.settings.name,
    holds: hq ? ['hq', 'site'] : ['site'], night: nightOf(at), takenAt: at.toISOString(), version: (hq ?? site)!.settings.version, hqAddress: hq?.settings.address ?? null,
  })
  const manifest = await manifestOf(ctx, hq?.settings ?? null, site!.settings)
  const src = sources(ctx.names, { state: await statePath(ctx) })
  const tags = [idTag(header.id)]
  const made: string[] = []
  for (const part of [...(manifest.hq ? [PART.hqDatabase] : []), PART.siteDatabase] as const) {
    made.push((await repository.stream(DUMPS[part], ctx.backupIO.dumpDatabase(src[part].container, src[part].database), tags)).snapshot)
  }
  const folders = [...(manifest.hq ? [PART.hqStorage] : []), PART.siteData, ...(manifest.console ? [PART.consoleState] : [])] as (keyof typeof FOLDERS)[]
  const siteAt = FOLDERS[PART.siteData]
  const r = readHourly(ctx)
  // A person's home in their own storage lies beside those in projects, so each project's is named.
  const known = [...new Set([...projects, ...Object.keys(r.projects)])].map(id => `homes/users/*/${id}`)
  const { snapshot, unread } = await repository.folders(
    folders.map(f => ({ source: src[f] as FolderSource, at: FOLDERS[f], readOnly: true })), folders.map(f => FOLDERS[f]),
    { tags, leaveOut: [...LEFT_OUT, ...known].map(p => `${siteAt}/${p}`) },
  )
  const file = unread.length ? await stillUnread(ctx, unread, src[PART.siteData].machinePath, siteAt) : null
  if (file) throw new Unread(unreadWhy(file))
  await readBack(ctx, repository, [...made, snapshot])
  return { header, manifest, snapshots: [...made, snapshot] }
}

/** Gives the projects whose last backup isn't beside it, or failed since, and that aren't given up (`given`; null: all are), or makes it whole. */
async function finish(ctx: Context, machine: string, keptOn: string, { header, manifest, snapshots }: Parts, projects: readonly string[], given: ReadonlySet<string> | null, gone: AbortSignal): Promise<string[]> {
  const repository = await readyRepository(ctx, machine, keptOn, gone)
  const there = new Set((await repository.snapshots()).map(s => s.id))
  if (!snapshots.every(s => there.has(s))) throw new Error('a part of it is gone from where it was kept')
  const r = readHourly(ctx)
  const without: string[] = []
  const its = projects.map((id): WithIt => {
    const b = newestOf(r.projects[id], x => x.machine === machine && x.keptOn === keptOn && there.has(x.snapshot))
    const last = !!b && newestOf(r.projects[id]) === b && !r.projects[id]?.failed
    if (!last) without.push(id)
    return { id, at: b?.at ?? null, snapshot: b?.snapshot ?? null, ...(b && !last ? { older: true } : {}) }
  })
  const lacks = given ? without.filter(id => !given.has(id)) : []
  if (lacks.length) return lacks
  await repository.stream(MANIFEST, (async function* () { yield Buffer.from(JSON.stringify({ header, manifest, projects: its })) })(), [idTag(header.id)])
  await ctx.backupIO.folder.write(repository.place.folder, ABOUT, (async function* () { yield Buffer.from(JSON.stringify(header)) })())
  changeHourly(ctx, (now) => {
    // Only the newest on a machine is ever brought back.
    const earlier = now.site.backups.map((b) => { const { with: _, without: __, ...rest } = b; return b.keptOn === keptOn ? rest : b })
    now.site = { backups: [...earlier, { machine, keptOn, at: header.takenAt, snapshot: header.id, with: its.flatMap(p => p.snapshot ?? []), ...(without.length ? { without } : {}) }] }
  })
  return []
}
