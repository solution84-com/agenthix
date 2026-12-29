/**
 * The backups that a project's move asks for (ADR-0242, ADR-0245): the Site writes what it asks in its own folder on this
 * machine, and what came of it is written beside it (core's cluster/moveBackups.ts). Each is answered once. While something
 * else has the machine, or an upgrade or a restore has it locked, an ask waits; the Site gives up by itself.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import { homeFolder, MOVE_BACKUPS, moveBackupFiles, OVERFLOW, parseMoveBackupAnswer, parseMoveBackupAsk, type MoveBackupAnswer, type MoveBackupAsk } from '@agenthix/core'
import { siteFolder } from '../../cluster/files'
import { readLock } from '../../lifecycle/lock'
import { anySuspended } from '../../lifecycle/suspend'
import { installed, type Context } from '../../service/context'
import { restorePartway } from '../partway'
import { exclusive, holding } from '../take'
import { newestOf } from './known'
import { cannotKeep, machinesNow, mostFreeFirst, type MachineNow } from './machines'
import { backUpProjects, foldersOn, words, type Outcome } from './projects'
import { namesHere, readHourly, severalHere } from './record'

const LOOK_MS = 1000

/** Whether a backup may be taken now. */
export const mayBackUp = (ctx: Context): boolean =>
  !!severalHere(ctx) && !!installed(ctx).site && !!ctx.machineItself && !anySuspended(ctx) && !restorePartway(ctx) && !readLock(ctx) && !holding()

const at = (ctx: Context, file: string) => ctx.state.path('site', 'data', file)
const read = (ctx: Context, file: string): string => {
  try {
    return fs.readFileSync(at(ctx, file), 'utf8')
  } catch {
    return ''
  }
}
const askNow = (ctx: Context, project: string): MoveBackupAsk | null => parseMoveBackupAsk(read(ctx, moveBackupFiles(project).ask))

/** Of a project that moved to this machine: the hourly backups answer it (schedule.ts), since the Site's own must follow. */
const isArrivedHere = (ctx: Context, ask: MoveBackupAsk) => ask.when === 'arrived' && ask.to === severalHere(ctx)?.machine
export const arrivedHere = (ctx: Context): MoveBackupAsk[] => unanswered(ctx).filter(a => isArrivedHere(ctx, a))

/** Those without an answer, first those whose project is locked meanwhile, once the files of asks that are gone are removed. */
function unanswered(ctx: Context): MoveBackupAsk[] {
  const names = namesHere(ctx, MOVE_BACKUPS) ?? []
  for (const name of names) {
    const [, project] = /^(.+)\.answer\.json(?:\.[0-9a-f]+)?$/.exec(name) ?? []
    if (project && !names.includes(`${project}.ask.json`)) fs.rmSync(at(ctx, `${MOVE_BACKUPS}/${name}`), { force: true })
  }
  return names.flatMap((name) => {
    const [, project] = /^(.+)\.ask\.json$/.exec(name) ?? []
    const ask = project ? askNow(ctx, project) : null
    return ask && ask.project === project && parseMoveBackupAnswer(read(ctx, moveBackupFiles(project).answer))?.id !== ask.id ? [ask] : []
  }).sort((a, b) => Number(b.when === 'locked') - Number(a.when === 'locked'))
}

/** The Site, which runs as a user of its own, reads it. */
function answer(ctx: Context, ask: MoveBackupAsk, its: MoveBackupAnswer): void {
  // Asked no more, or asked anew.
  if (askNow(ctx, ask.project)?.id !== ask.id) return
  const file = at(ctx, moveBackupFiles(ask.project).answer)
  const tmp = `${file}.${crypto.randomBytes(4).toString('hex')}`
  const fd = fs.openSync(tmp, 'wx', 0o644)
  try {
    fs.writeSync(fd, JSON.stringify(its))
    fs.fchmodSync(fd, 0o644)
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
  fs.renameSync(tmp, file)
}

/**
 * The machines that may keep it, each group before the next: a third one, else the one the project comes from. A machine
 * that is to leave keeps none. When that is the one it comes from and there is only one other, that one keeps it.
 */
export function mayKeep({ from, to, when }: Pick<MoveBackupAsk, 'from' | 'to' | 'when'>, now: readonly MachineNow[], inSite: number): MachineNow[][] {
  const can = now.filter(m => m.answers && m.takesWork)
  const leaves = now.some(m => m.machine === from && !m.takesWork)
  return [
    can.filter(m => m.machine !== from && m.machine !== to),
    can.filter(m => m.machine === from),
    when !== 'arrived' && leaves && inSite === 2 ? now.filter(m => m.machine === to && m.answers) : [],
  ].filter(group => group.length)
}

const fits = (m: MachineNow, bytes: number) => !m.disk || m.disk.freeBytes - bytes >= m.disk.totalBytes * (OVERFLOW.diskFreePercent / 100)

/** Where it is kept: where an earlier one of the same files is, if it can be, since only what changed is added there. */
async function keeperOf(ctx: Context, ask: MoveBackupAsk, machine: string): Promise<{ keptOn: string } | Extract<MoveBackupAnswer, { ok: false }>> {
  const { others } = severalHere(ctx)!
  const now = await machinesNow(ctx)
  const groups = mayKeep(ask, now, others.length + 1)
  if (!groups.length || !now.some(m => m.machine === machine && m.answers)) return { id: ask.id, ok: false, why: 'silent' }
  const earlier = readHourly(ctx).projects[ask.project]?.backups ?? []
  const has = (m: MachineNow) => earlier.some(b => b.machine === machine && b.keptOn === m.machine)
  let bytes: number | null = null
  for (const group of groups) {
    for (const m of [...group].sort((a, b) => Number(has(b)) - Number(has(a)) || mostFreeFirst(a, b))) {
      if (cannotKeep(m)) continue
      if (has(m) || fits(m, bytes ??= await sizeOf(ctx, machine, ask.project))) return { keptOn: m.machine }
    }
  }
  return { id: ask.id, ok: false, why: 'room', needsBytes: bytes ?? await sizeOf(ctx, machine, ask.project) }
}

async function sizeOf(ctx: Context, machine: string, id: string): Promise<number> {
  const folders = (await foldersOn(ctx, machine)).get(id)
  if (!folders) throw new Error('its files are not there')
  const root = homeFolder(await siteFolder(ctx), severalHere(ctx)!.machine, machine)
  const said = await ctx.machineItself!.script('cd "$1"; shift; du -sk -- "$@" | awk \'{ n += $1 } END { print n }\'', [root, ...folders], { timeoutMs: 10 * 60_000 })
  return Number(said.trim()) * 1024
}

function answerOf(id: string, keptOn: string, o: Outcome): MoveBackupAnswer {
  if (o.ok) return { id, ok: true, at: o.at, keptOn }
  if (o.file || /can't be read/.test(o.why)) return { id, ok: false, why: 'unread', ...(o.file ? { file: o.file } : {}) }
  return { id, ok: false, why: o.silent ? 'silent' : /no space left/i.test(o.why) ? 'room' : 'failed' }
}

/** Once an hour's backups of this machine, begun at `began`, were taken. One counts only when the Site's own that followed names it. */
export async function answerArrived(ctx: Context, asks: readonly MoveBackupAsk[], began: string): Promise<void> {
  const now = await machinesNow(ctx)
  const { machine: first, others } = severalHere(ctx)!
  const r = readHourly(ctx)
  const own = newestOf(r.site)
  for (const ask of asks) {
    const its = r.projects[ask.project]
    const snapshot = own && newestOf(its, b => b.machine === first && b.keptOn === own.keptOn && b.at >= began)?.snapshot
    const may = mayKeep(ask, now, others.length + 1).flat().map(m => m.machine)
    const failure = its?.failed ?? r.site.failed
    answer(ctx, ask, own && own.at >= began && snapshot && own.with?.includes(snapshot)
      ? may.includes(own.keptOn) ? { id: ask.id, ok: true, at: own.at, keptOn: own.keptOn } : { id: ask.id, ok: false, why: 'silent' }
      : !may.length ? { id: ask.id, ok: false, why: 'silent' } : answerOf(ask.id, '', { ok: false, why: failure?.why ?? 'it was not taken', ...(failure?.file ? { file: failure.file } : {}) }))
  }
}

/** By ask, what came of those whose answer could not be written yet, so that none is taken twice for it. */
const unsaid = new WeakMap<Context, Map<string, MoveBackupAnswer>>()

async function takeOne(ctx: Context, ask: MoveBackupAsk): Promise<void> {
  const waits = unsaid.get(ctx) ?? new Map<string, MoveBackupAnswer>()
  unsaid.set(ctx, waits)
  const its = waits.get(ask.id) ?? await backUpFor(ctx, ask)
  waits.clear()
  waits.set(ask.id, its)
  answer(ctx, ask, its)
  waits.clear()
}

async function backUpFor(ctx: Context, ask: MoveBackupAsk): Promise<MoveBackupAnswer> {
  const machine = ask.when === 'arrived' ? ask.to : ask.from
  try {
    const where = await keeperOf(ctx, ask, machine)
    return 'ok' in where ? where : answerOf(ask.id, where.keptOn, (await backUpProjects(ctx, machine, where.keptOn, [ask.project])).get(ask.project)!)
  } catch (err) {
    ctx.log?.(`The backup that the move of project ${ask.project} asked for was not taken: ${words(err)}`)
    return { id: ask.id, ok: false, why: 'failed' }
  }
}

const answering = new WeakMap<Context, Promise<void>>()

/** Answers those that wait, one after another, while nothing else has the machine. */
export function answerAsks(ctx: Context): Promise<void> {
  const now = answering.get(ctx) ?? (async () => {
    if (!severalHere(ctx)) return
    for (;;) {
      const [ask] = unanswered(ctx).filter(a => !isArrivedHere(ctx, a))
      if (!ask || !mayBackUp(ctx)) return
      // Nothing awaits in between, so nothing can have taken the machine.
      await exclusive(ctx, 'backup', () => takeOne(ctx, ask))
    }
  })().finally(() => answering.delete(ctx))
  answering.set(ctx, now)
  return now
}

export function startMoveBackups(ctx: Context, everyMs: number = LOOK_MS): () => void {
  const timer = setInterval(() => {
    answerAsks(ctx).catch((err: unknown) => ctx.log?.(`The backups that moves ask for could not be taken: ${words(err)}`))
  }, everyMs)
  timer.unref()
  return () => clearInterval(timer)
}
