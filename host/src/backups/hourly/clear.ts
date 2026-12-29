/** Which hourly backups go, and when. */
import fs from 'node:fs'
import type { Context } from '../../service/context'
import { exclusiveWhenFree } from '../take'
import { thinned, type Facts } from './known'
import { machinesNow } from './machines'
import { answerAsks } from './moveAsks'
import { foldersOn } from './projects'
import { whileReached } from './reached'
import { readyRepository } from './readBack'
import { changeHourly, homesNow, readHourly, type HourlyRecord } from './record'

const DAY_MS = 24 * 60 * 60_000

/** Every project that a machine has files of, whatever the list says; null when one of them can't be asked. */
async function withFiles(ctx: Context, machines: readonly string[]): Promise<string[] | null> {
  const all: string[] = []
  for (const machine of machines) {
    const its = await foldersOn(ctx, machine).catch(() => null)
    if (!its) return null
    all.push(...its.keys())
  }
  return all
}

export async function factsNow(ctx: Context): Promise<Facts> {
  const now = await machinesNow(ctx)
  const homes = homesNow(ctx)
  const there = homes && now.every(m => m.answers) ? await withFiles(ctx, now.map(m => m.machine)) : null
  return {
    projects: homes && there && new Set([...Object.values(homes.machines).flat(), ...there]),
    moving: new Set([...(homes?.moving ? [homes.moving.project] : []), ...Object.values(homes?.left ?? {}).flat()]),
    now: ctx.now(),
    answers: machine => now.some(m => m.machine === machine && m.answers),
  }
}

const allOf = (r: HourlyRecord) => [r.site, ...Object.values(r.projects)].flatMap(k => k.backups)

/** Once a day. What the record doesn't name is no whole backup, or needn't stay, and goes with what only it held. */
export async function clearPast(ctx: Context): Promise<void> {
  const { clearedAt } = readHourly(ctx)
  if (clearedAt && ctx.now().getTime() - Date.parse(clearedAt) < DAY_MS) return
  // Without the list it can't be told which project moves.
  if (clearedAt && !homesNow(ctx)) return
  if (clearedAt) {
    const places = new Map(allOf(readHourly(ctx)).map(b => [`${b.machine} ${b.keptOn}`, b]))
    const facts = await exclusiveWhenFree(ctx, 'backup', async () => {
      const its = await factsNow(ctx)
      changeHourly(ctx, r => thinned(r, its))
      return its
    })
    for (const { machine, keptOn } of places.values()) {
      if (!facts.answers(keptOn)) continue
      await answerAsks(ctx)
      await exclusiveWhenFree(ctx, 'backup', () => whileReached(ctx, [keptOn], async (gone) => {
        const repository = await readyRepository(ctx, machine, keptOn, gone)
        const named = new Set(allOf(readHourly(ctx)).map(b => b.snapshot))
        const past = (await repository.snapshots()).filter(s => !named.has(s.id) && !s.tags.some(t => t.startsWith('id=') && named.has(t.slice(3))))
        await repository.forget(past.map(s => s.id))
      }))
    }
  }
  changeHourly(ctx, (r) => { r.clearedAt = ctx.now().toISOString() })
}

/** On a Site that has one machine again and a backup of its own since. Those from before a person restored a project stay. */
export function forgetHourly(ctx: Context): void {
  const folder = ctx.state.folder('backups', 'hourly')
  const names = fs.readdirSync(folder)
  changeHourly(ctx, (r) => {
    // The machines that kept others' have left (`wentWith` in take.ts), so what is left is here.
    r.projects = Object.fromEntries(Object.entries(r.projects).map(([id, its]) => [id, { backups: its.backups.filter(b => b.before) }] as const).filter(([, its]) => its.backups.length))
    r.site = { backups: [] }
    delete r.allAt
    delete r.clearedAt
  })
  const kept = new Set(allOf(readHourly(ctx)).map(b => b.machine))
  for (const name of names) {
    if (['record.json', 'recovery-key'].includes(name) || /-before-\d+$/.test(name) || kept.has(name.replace(/\.key$/, ''))) continue
    fs.rmSync(ctx.state.path('backups', 'hourly', name), { recursive: true, force: true })
  }
}
