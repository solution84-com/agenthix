/**
 * EVERY_CASE=1 runs all of them, for a change to what that backup holds.
 *
 * The first machine's own backup is all that is left of its projects once it is lost. So each that counts as whole must
 * bring back every project that its copy of the Site's database has on that machine, from the last backup of its files, or
 * say that it doesn't, which it may only of one that could not be backed up: whatever moved, failed or left before it or
 * while it was taken, and whatever else lies among the projects.
 */
import fs from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hourlyTick } from '../schedule'
import { MANIFEST } from '../siteItself'
import { fakeSite, HOMES, ROOT, type FakeSite } from './site'

const ALL = process.env.EVERY_CASE === '1'
vi.setConfig({ testTimeout: ALL ? 30 * 60_000 : 240_000 })
const [ONE, TWO, THREE] = ['agenthix-1', 'agenthix-2', 'agenthix-3'] as const
const folderOf = (m: string) => (m === ONE ? ROOT : `${HOMES}/${m}`)

let site: FakeSite | null = null
afterEach(() => { site?.cleanup(); site = null })

class World {
  readonly site = (site = fakeSite())
  private readonly repositories = this.site.backups.repositories
  /** The Site's database: where each project is kept. */
  readonly homes = new Map<string, string>([['p', ONE], ['q', ONE], ['r', TWO]])
  /** `machine project`: which state of its files is there. */
  private readonly files = new Map<string, number>([[`${ONE} p`, 1], [`${ONE} q`, 1], [`${TWO} r`, 1]])
  /** Each backup of a project, as they were taken. */
  private readonly taken = new Map<string, { project: string; machine: string; state: number }>()
  private readonly seen = new Set<string>()
  private readonly unread = new Set<string>()
  /** Of which the list says otherwise than the database. */
  private wrongly = new Set<string>()
  private version = 1
  private moving: { project: string; from: string; to: string; locked?: { at: string; for: 'backup' } } | null = null
  private readonly left: Record<string, string[]> = {}
  /** What happens once, just before a database is read. */
  private during = new Map<'hq' | 'site', () => void>()

  constructor() {
    this.repositories.now = () => this.site.clock.now
    const { state, names, backupIO } = this.site.ctx
    const [held, read, key] = [new Map<string, unknown>(), state.readJson.bind(state), (at: string | readonly string[]) => (typeof at === 'string' ? at : at.join('/'))]
    // Asked for with the folder, as any other name in it.
    const place = state.path.bind(state)
    state.path = (...at) => {
      const its = place(...at)
      if (at.at(-1) === 'projects' && this.strays) { fs.mkdirSync(its, { recursive: true }); fs.writeFileSync(`${its}/notes`, '') }
      return its
    }
    state.readJson = (...at) => structuredClone(held.has(key(at)) ? held.get(key(at)) : read(...at))
    state.writeJson = (at, value) => { held.set(key(at), structuredClone(value)); return key(at) }
    const dump = backupIO.dumpDatabase.bind(backupIO)
    const world = this
    backupIO.dumpDatabase = async function* (container, database) {
      const which = database === names.siteDatabase ? 'site' : 'hq'
      const its = world.during.get(which)
      world.during.delete(which)
      its?.()
      if (which === 'site') world.site.backups.databases.set(database, Buffer.from(JSON.stringify([...world.homes])))
      yield* dump(container, database)
    }
    const run = this.repositories.run
    this.repositories.run = async (call, input) => {
      const r = await run(call, input)
      const project = call.args.find(a => a.startsWith('project='))?.slice('project='.length)
      const id = project && r.code === 0 && [...this.repositories.at.values()].map(x => x.snapshots.at(-1)).find(s => s && r.stdout.includes(`"${s.id}"`))
      if (id) {
        const machine = [TWO, THREE].find(m => id.from.some(f => f.includes(`${HOMES}/${m}`))) ?? ONE
        this.taken.set(id.id, { project, machine, state: this.files.get(`${machine} ${project}`)! })
      }
      return r
    }
    this.lay()
  }

  /** `says`: homes that the list has otherwise than the database, for a moment. */
  private lay(says: Record<string, string> = {}): void {
    for (const m of [ONE, TWO, THREE]) this.repositories.holds.set(folderOf(m), [...this.files.keys()].filter(k => k.startsWith(`${m} `)).map(k => k.slice(m.length + 1)))
    this.site.homes = {}
    this.wrongly = new Set(Object.keys(says))
    for (const [id, home] of this.homes) {
      const at = new Set([says[id] ?? home, ...(this.moving?.project === id ? [this.moving.to] : [])])
      for (const m of at) if (m !== ONE) (this.site.homes[m] ??= []).push(id)
    }
    this.site.left = Object.values(this.left).some(ids => ids.length) ? structuredClone(this.left) : undefined
    if (this.moving) this.site.moving = this.moving
    else delete this.site.moving
  }

  private answers = (m: string) => this.site.nodes[m]!.ready !== false
  private tick = async (minutes: number) => {
    this.site.clock.now = new Date(this.site.clock.now.getTime() + minutes * 60_000)
    await hourlyTick(this.site.ctx)
  }

  private begins(project: string, to: string): boolean {
    const from = this.homes.get(project)
    if (this.moving || !from || from === to || !this.answers(from) || !this.answers(to) || Object.values(this.left).some(ids => ids.includes(project))) return false
    this.moving = { project, from, to }
    this.files.set(`${to} ${project}`, this.files.get(`${from} ${project}`)!)
    this.lay()
    return true
  }
  private switches(): void {
    if (!this.moving) return
    const { project, from, to } = this.moving
    if (this.homes.get(project) === to) return
    this.files.set(`${to} ${project}`, this.files.get(`${from} ${project}`)!)
    this.homes.set(project, to)
    ;(this.left[from] ??= []).push(project)
    this.lay()
  }
  private ends(): void {
    if (!this.moving) return
    const { project, to } = this.moving
    if (this.homes.get(project) !== to) this.files.delete(`${to} ${project}`)
    this.moving = null
    this.lay()
  }
  private leftGoes(): void {
    for (const [m, ids] of Object.entries(this.left)) for (const id of ids) this.files.delete(`${m} ${id}`)
    for (const m of Object.keys(this.left)) delete this.left[m]
    this.lay()
  }
  private moves(project: string, to: string): void {
    if (!this.begins(project, to)) return
    this.switches()
    this.ends()
  }

  readonly steps: Record<string, () => void | Promise<void>> = {
    hour: () => this.tick(60),
    'ten minutes': () => this.tick(11),
    write: () => { for (const [id, m] of this.homes) if (this.moving?.locked === undefined && this.answers(m)) this.files.set(`${m} ${id}`, ++this.version) },
    'p to 1': () => this.moves('p', ONE),
    'p to 2': () => this.moves('p', TWO),
    'p to 3': () => this.moves('p', THREE),
    'r to 1': () => this.moves('r', ONE),
    'p begins to 3': () => { this.begins('p', THREE) },
    'r begins to 1': () => { this.begins('r', ONE) },
    'it is locked': () => { if (this.moving) { this.moving.locked = { at: this.site.clock.now.toISOString(), for: 'backup' }; this.lay() } },
    'it switches': () => this.switches(),
    'the move ends': () => this.ends(),
    'what is left goes': () => this.leftGoes(),
    'the list has p on 3 for a moment': () => { if (this.homes.get('p') === ONE && !this.moving) this.lay({ p: THREE }) },
    'the list is right': () => this.lay(),
    'r comes as HQ is read': () => { this.during.set('hq', () => this.moves('r', ONE)) },
    'r comes as the Site is read': () => { this.during.set('site', () => { this.begins('r', ONE); this.switches() }) },
    'p goes as HQ is read': () => { this.during.set('hq', () => this.moves('p', THREE)) },
    's is made as the Site is read': () => { this.during.set('site', () => this.make('s')) },
    's is made': () => this.make('s'),
    'what is left is forgotten': () => { for (const m of Object.keys(this.left)) delete this.left[m]; this.lay() },
    'a file lies among the projects': () => { this.strays = !this.strays },
    'p is pushed': () => { if (this.homes.get('p') === ONE) { this.files.set(`${ONE} p`, ++this.version); this.site.soon[`${ROOT}/run/back-up-soon`] = ['p'] } },
    'q is deleted': () => { for (const m of [ONE, TWO, THREE]) this.files.delete(`${m} q`); this.homes.delete('q'); this.lay() },
    'p unread': () => {
      if (!this.unread.delete('p')) this.unread.add('p')
      this.repositories.someUnread = this.unread.size ? ['/files/projects/p/secret'] : false
    },
    'the Site is not read': () => { const { failDump } = this.site.backups; const n = this.site.ctx.names.siteDatabase; if (!failDump.delete(n)) failDump.add(n) },
    '2 leaves': () => { this.site.nodes[TWO]!.cordoned = !this.site.nodes[TWO]!.cordoned },
    '3 leaves': () => { this.site.nodes[THREE]!.cordoned = !this.site.nodes[THREE]!.cordoned },
    'silence 2': () => { this.site.nodes[TWO]!.ready = this.site.nodes[TWO]!.ready === false },
    'silence 3': () => { this.site.nodes[THREE]!.ready = this.site.nodes[THREE]!.ready === false },
  }
  private strays = false
  private make(id: string): void {
    if (this.homes.has(id)) return
    this.homes.set(id, ONE)
    this.files.set(`${ONE} ${id}`, ++this.version)
    this.lay()
  }

  /** Of each own backup taken since the last look: what it would bring back, against what there was. */
  wrong(): string | null {
    for (const [folder, { snapshots }] of this.repositories.at) {
      const last = snapshots.filter(s => s.paths.includes(`/${MANIFEST}`)).at(-1)
      if (!last || this.seen.has(last.id)) continue
      this.seen.add(last.id)
      const { projects } = JSON.parse(last.content) as { projects: { id: string; snapshot: string | null; older?: true }[] }
      const database = snapshots.find(s => s.paths.includes('/site-database') && s.tags.some(t => last.tags.includes(t)))!
      const then = JSON.parse(database.content.replace('PGDMP ', '')) as [string, string][]
      const before = [...this.taken].filter(([id]) => Number(id.slice(1)) < Number(last.id.slice(1)))
      for (const [id, home] of then) {
        if (home !== ONE) continue
        const its = projects.find(p => p.id === id)
        const at = `the own backup in ${folder.slice(folder.indexOf('agenthix-'))}`
        if (!its) return `${at} doesn't name ${id}`
        const newest = Math.max(-1, ...before.filter(([, t]) => t.project === id).map(([, t]) => t.state))
        // It could not be, or the list has it elsewhere, or it went away meanwhile.
        const could = !this.unread.has(id) && !this.wrongly.has(id) && this.homes.get(id) === ONE
        if (!its.snapshot || its.older) {
          if (could) return `${at} has ${id} ${its.snapshot ? 'as an older one' : 'without its files'}`
          continue
        }
        if (!snapshots.some(s => s.id === its.snapshot)) return `${at} names a backup of ${id} that isn't there`
        const { state } = this.taken.get(its.snapshot)!
        if (state < newest) return `${at} has ${id} as of ${state}, and ${newest} was backed up`
      }
    }
    return null
  }

  /** Whether the last thing that was tried left a whole own backup. */
  whole = () => { const r = this.site.ctx.state.readJson('backups', 'hourly', 'record.json') as { site: { backups: unknown[]; failed?: unknown } }; return !!r.site.backups.length && !r.site.failed }
  settle(): void {
    this.site.backups.failDump.clear()
    this.unread.clear()
    this.repositories.someUnread = false
    for (const m of [TWO, THREE]) this.site.nodes[m] = {}
    this.during.clear()
    this.strays = false
    this.lay()
  }
}

async function run(names: readonly string[]): Promise<string | null> {
  const w = new World()
  try {
    await w.steps.hour!()
    for (const [i, name] of names.entries()) {
      await w.steps[name]!()
      const why = w.wrong()
      if (why) return `${names.slice(0, i + 1).join(' / ')}: ${why}`
    }
    // Once nothing is in the way any more, there is a whole one within the hour.
    w.settle()
    await w.steps.hour!()
    const why = w.wrong()
    return why ? `${names.join(' / ')} / an hour: ${why}` : (w.whole() ? null : `${names.join(' / ')}: none is whole afterwards`)
  } finally {
    w.site.cleanup()
    site = null
  }
}

const NAMES = (() => { const w = new World(); const names = Object.keys(w.steps); w.site.cleanup(); site = null; return names })()

describe("the first machine's own backup brings back each of its projects @SC-2678 @SC-2681", () => {
  it.runIf(ALL)('after every two steps, each followed by a look', async () => {
    const wrong: string[] = []
    for (const a of NAMES) for (const b of NAMES) for (const c of ALL ? ['ten minutes', 'hour'] : ['ten minutes']) {
      const its = await run([a, b, c, 'hour'])
      if (its) wrong.push(its)
    }
    expect([...new Set(wrong)].slice(0, 25).join('\n')).toBe('')
  })

  it('after long rows of steps', async () => {
    let seed = 11
    const next = () => (seed = (seed * 48_271) % 2_147_483_647)
    const wrong: string[] = []
    for (let n = 0; n < (ALL ? 6_000 : 300); n++) {
      const its = await run(Array.from({ length: 14 }, () => NAMES[next() % NAMES.length]!))
      if (its) wrong.push(its)
    }
    expect(wrong.slice(0, 12).join('\n')).toBe('')
  })
})
