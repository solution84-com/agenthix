/**
 * Backups of projects, each of its own and each whole or failed. The hour's, those right after a push and those that a
 * move asks for are all taken here.
 */
import { homeFolder } from '@agenthix/core'
import { siteFolder } from '../../cluster/files'
import type { Context } from '../../service/context'
import { atHome } from './known'
import { NotReached, whileReached } from './reached'
import { readBack, readyRepository } from './readBack'
import { changeHourly, failed, homesNow, severalHere } from './record'
import { FILES, type Taken } from './repository'

/**
 * `moved`: it isn't kept on that machine any more, or is gone, so there is nothing to tell a person. `later`: there was no
 * time for it with the others.
 */
export type Outcome = { ok: true; at: string } | { ok: false; why: string; file?: string; silent?: true; moved?: true; later?: true }

export const words = (err: unknown): string => (err instanceof Error ? err.message : String(err))
export const PROJECT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/
/** A person's home in their own storage has this name where a project's has its id (site/src/agents/runtime/harnessHomes.ts). */
const PERSONAL = 'personal'

const FOLDERS_THERE = `[ "$2" = here ] || mountpoint -q "$1" || { echo "its files cannot be reached" >&2; exit 1; }
cd "$1"
under() { [ ! -d "$1" ] || find "$1" -mindepth "$2" -maxdepth "$2" -type d; }
under projects 1; under homes/projects 1; under homes/users 2`

/** Each project with files on a machine, with its own folders there. */
export async function foldersOn(ctx: Context, machine: string): Promise<Map<string, string[]>> {
  const first = severalHere(ctx)!.machine
  const at = homeFolder(await siteFolder(ctx), first, machine)
  const all = (await ctx.machineItself!.script(FOLDERS_THERE, [at, machine === first ? 'here' : 'there'])).split('\n').filter(Boolean).sort()
  const by = new Map<string, string[]>(all.flatMap(f => (f.startsWith('projects/') && PROJECT.test(f.slice('projects/'.length)) ? [[f.slice('projects/'.length), [f]] as [string, string[]]] : [])))
  for (const f of all) if (f.startsWith('homes/')) by.get(f.slice(f.lastIndexOf('/') + 1))?.push(f)
  by.delete(PERSONAL)
  return by
}

/** Of `items`, as a backup names them, the first that is still there; one that isn't was deleted meanwhile. */
export async function stillUnread(ctx: Context, items: readonly string[], folder: string, at = FILES): Promise<string | null> {
  const [its, others] = [items.filter(i => i.startsWith(`${at}/`)), items.filter(i => !i.startsWith(`${at}/`))]
  if (others.length) return others[0]!
  if (!its.length) return null
  const there = await ctx.machineItself!.script(
    'cd "$1"; shift; n=0; for f; do said=$(LC_ALL=C ls -d -- "./$f" 2>&1 >/dev/null || true); case $said in *": No such file or directory"|*": Not a directory") ;; *) echo $n; exit 0;; esac; n=$((n+1)); done',
    [folder, ...its.map(i => i.slice(at.length + 1))])
  return there.trim() ? its[Number(there)]! : null
}

/** For `file`: null when it isn't said which. */
export const unreadWhy = (file: string): { why: string; file?: string } =>
  (file === '/' ? { why: "some of its files can't be read" } : { why: "this file can't be read", file: file.replace(`${FILES}/`, '') })

const changesOf = (its: ReadonlyMap<string, Outcome>, ctx: Context, machine: string, at: string) => changeHourly(ctx, (r) => {
  for (const [id, o] of its) if (!o.ok && !o.moved && !o.later) failed(r.projects[id] ??= { backups: [] }, machine, at, o)
})

/** Writes down that none of these could be backed up. */
export function noneTaken(ctx: Context, machine: string, ids: readonly string[], why: string): void {
  if (ids.length) changesOf(new Map(ids.map(id => [id, { ok: false, why }])), ctx, machine, ctx.now().toISOString())
}

/**
 * One of each, kept on `keptOn`, and written down however it went. The caller holds the machine (`exclusive`). It never
 * throws: what stops all of them is each one's failure.
 */
export async function backUpProjects(ctx: Context, machine: string, keptOn: string, ids: readonly string[]): Promise<Map<string, Outcome>> {
  const at = ctx.now().toISOString()
  const its = new Map<string, Outcome>()
  const whole = new Map<string, string>()
  try {
    await whileReached(ctx, [machine, keptOn], async (gone) => {
      const first = severalHere(ctx)!.machine
      const folder = homeFolder(await siteFolder(ctx), first, machine)
      const [homes, there] = [homesNow(ctx), await foldersOn(ctx, machine)]
      const now = ids.filter(id => atHome(homes, first, machine, id) && there.has(id))
      const repository = await readyRepository(ctx, machine, keptOn, gone)
      const taken = now.length ? await repository.projects(folder, now.map(id => ({ id, folders: there.get(id)! }))) : new Map<string, Taken>()
      for (const [id, t] of taken) {
        if ('error' in t) {
          its.set(id, { ok: false, why: t.error })
          continue
        }
        const file = t.unread.length ? await stillUnread(ctx, t.unread, folder) : null
        if (file) its.set(id, { ok: false, ...unreadWhy(file) })
        else whole.set(id, t.snapshot)
      }
      await readBack(ctx, repository, [...whole.values()])
      // Asked again: a project that left meanwhile may not be whole in it.
      const [homesAfter, after] = [homesNow(ctx), await foldersOn(ctx, machine)]
      for (const id of ids) {
        const home = atHome(homesAfter, first, machine, id)
        const has = after.has(id)
        if (home === null) its.set(id, { ok: false, why: "which machine keeps it can't be told now" })
        else if (!home || (!has && machine === first)) its.set(id, { ok: false, why: 'it is not kept there any more', moved: true })
        else if (!has) its.set(id, { ok: false, why: 'its files are not on the machine that keeps it' })
        else if (whole.has(id)) its.set(id, { ok: true, at })
        else if (now.includes(id) && !taken.has(id)) its.set(id, { ok: false, why: 'there was no time for it', later: true })
        // It came only after the first look.
        else if (!its.has(id)) its.set(id, { ok: false, why: 'it was not there yet', moved: true })
      }
    })
    changeHourly(ctx, (r) => {
      for (const [id, snapshot] of whole) {
        if (its.get(id)?.ok) r.projects[id] = { backups: [...r.projects[id]?.backups ?? [], { machine, keptOn, at, snapshot }] }
      }
    })
  } catch (err) {
    const o: Outcome = { ok: false, why: words(err), ...(err instanceof NotReached ? { silent: true } : {}) }
    for (const id of ids) if (its.get(id)?.ok !== false) its.set(id, o)
  }
  changesOf(its, ctx, machine, at)
  for (const [id, o] of its) if (!o.ok && !o.moved && !o.later) ctx.log?.(`Project ${id} on ${machine} was not backed up: ${o.why}${o.file ? `: ${o.file}` : ''}`)
  return its
}
