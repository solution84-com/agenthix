/**
 * Whatever happens to a project, and in whatever order: what is said of its backups, and what is cleared, against the
 * backups that are really there. A step moves it, writes to it, silences a machine, and so on.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installationOf, recordCluster } from '../../../state/installation'
import { backedUpFirst } from '../../beforeOneMachine'
import { backupsOf } from '../known'
import { readHourly } from '../record'
import { hourlyTick, SOON } from '../schedule'
import { wentWith } from '../take'
import { fakeSite, HOMES, hours, ROOT, type FakeSite } from './site'

vi.setConfig({ testTimeout: process.env.EVERY_CASE === '1' ? 30 * 60_000 : 240_000 })
const [ONE, TWO, THREE] = ['agenthix-1', 'agenthix-2', 'agenthix-3'] as const
const folderOf = (m: string) => (m === ONE ? ROOT : `${HOMES}/${m}`)
const NEVER = -1

let site: FakeSite | null = null
afterEach(() => { site?.cleanup(); site = null })

class World {
  readonly site = (site = fakeSite())
  home: string = TWO
  exists = true
  /** By machine: which state of the project's files is there. */
  files = new Map<string, number>([[TWO, 1]])
  /** By snapshot: the state it holds; none for one that files are missing from. */
  readonly held = new Map<string, { state: number; at: number; known: boolean }>()
  private version = 1
  private readonly repositories = this.site.backups.repositories

  constructor() {
    this.repositories.now = () => this.site.clock.now
    // In memory: each of thousands of rows writes them many times.
    const [{ state }, held] = [this.site.ctx, new Map<string, unknown>()]
    const [read, key] = [state.readJson.bind(state), (at: string | readonly string[]) => (typeof at === 'string' ? at : at.join('/'))]
    state.readJson = (...at) => structuredClone(held.has(key(at)) ? held.get(key(at)) : read(...at))
    state.writeJson = (at, value) => { held.set(key(at), structuredClone(value)); return key(at) }
    this.lay()
  }

  private lay(): void {
    for (const m of [ONE, TWO, THREE]) this.repositories.holds.set(folderOf(m), this.files.has(m) ? ['p'] : [])
    this.site.homes = this.exists && this.home !== ONE ? { [this.home]: ['p'] } : {}
  }

  /** Whether the list says where the project is. */
  private known = () => !this.site.homesUnread && (this.home === ONE ? !Object.keys(this.site.homes).length : !!this.site.homes[this.home])

  answers = (m: string) => !!this.site.nodes[m] && this.site.nodes[m]!.ready !== false

  /** When a list that says too little last had what a move left on the first machine taken for the project itself. */
  private misled = 0

  /** A machine that didn't answer was taken out, and what it kept went with it. */
  left = false

  async tick(): Promise<void> {
    await hourlyTick(this.site.ctx)
    await this.see()
  }

  private async see(): Promise<void> {
    if (this.exists && this.home !== ONE && !this.site.homesUnread && !this.site.homes[this.home] && this.files.has(ONE)) this.misled = this.site.clock.now.getTime()
    for (const { snapshots } of this.repositories.at.values()) {
      for (const s of snapshots) {
        if (this.held.has(s.id)) continue
        const machine = [ONE, TWO, THREE].find(m => s.from.some(f => f.endsWith(folderOf(m).slice(folderOf(m).lastIndexOf('/site/')))))
        const has = machine && s.paths.some(p => p.endsWith('/projects/p')) && !this.repositories.someUnread && this.files.has(machine)
        this.held.set(s.id, { state: has ? this.files.get(machine)! : NEVER, at: Date.parse(s.time), known: this.known() && machine === this.home })
      }
    }
  }

  readonly steps: Record<string, () => void | Promise<void>> = {
    write: () => { if (this.exists && this.answers(this.home)) this.files.set(this.home, ++this.version) },
    ...Object.fromEntries([ONE, TWO, THREE].flatMap(to => [false, true].map(leaves => [`to ${to}${leaves ? ', a copy stays' : ''}`, () => {
      if (!this.exists || this.home === to || !this.answers(to) || !this.answers(this.home)) return
      this.files.set(to, this.files.get(this.home)!)
      if (!leaves) this.files.delete(this.home)
      this.home = to
      this.lay()
    }]))),
    hour: async () => { hours(this.site, 1); await this.tick() },
    month: async () => { hours(this.site, 24 * 30); await this.tick() },
    push: async () => {
      if (!this.exists || !this.answers(this.home)) return
      this.files.set(this.home, ++this.version)
      this.site.soon[`${folderOf(this.home)}/${SOON}`] = ['p']
      this.site.clock.now = new Date(this.site.clock.now.getTime() + 60_000)
      await this.tick()
    },
    'silence 2': () => { this.site.nodes[TWO] = { ready: this.site.nodes[TWO]!.ready === false } },
    'silence 3': () => { if (this.site.nodes[THREE]) this.site.nodes[THREE] = { ready: this.site.nodes[THREE]!.ready === false } },
    'fail 2': () => { const f = `${HOMES}/${TWO}`; if (!this.site.away.delete(f)) this.site.away.add(f) },
    'list unread': () => { this.site.homesUnread = !this.site.homesUnread },
    'list says nothing': () => { this.site.homes = {} },
    'some unread': () => { this.repositories.someUnread = !this.repositories.someUnread },
    'push while it goes to agenthix-3': async () => {
      if (!this.exists || this.home === THREE || !this.answers(THREE) || !this.answers(this.home)) return
      const from = this.home
      this.files.set(THREE, ++this.version).delete(from)
      this.site.soon[`${folderOf(THREE)}/${SOON}`] = ['p']
      this.repositories.holds.set(folderOf(THREE), ['p'])
      this.site.homes = { ...(from === ONE ? {} : { [from]: ['p'] }), [THREE]: ['p'] }
      this.site.moving = { project: 'p', from, to: THREE }
      // What is there meanwhile is the same on both.
      this.files.set(from, this.version)
      this.site.clock.now = new Date(this.site.clock.now.getTime() + 60_000)
      await this.tick()
      this.files.delete(from)
      this.home = THREE
      delete this.site.moving
      this.lay()
      this.site.clock.now = new Date(this.site.clock.now.getTime() + 60_000)
      await this.tick()
    },
    '3 leaves': async () => {
      if (!this.site.nodes[THREE] || this.home === THREE || this.files.has(THREE)) return
      const press = `3 ${this.site.clock.now.getTime()}`
      try {
        for (let n = 0; !(await backedUpFirst(this.site.ctx, press, THREE)); n++) {
          if (n > 200) throw new Error('it is never backed up')
          await new Promise(r => setTimeout(r, 1))
        }
      } catch {
        // Nothing keeps one in the Site that is gone.
        if (this.answers(THREE)) return void await this.see()
        this.left = true
      }
      await this.see()
      const { cluster } = installationOf(this.site.ctx.state)
      recordCluster(this.site.ctx.state, { ...cluster!, others: cluster!.others!.filter(o => o.machine !== THREE) })
      wentWith(this.site.ctx, THREE)
      delete this.site.nodes[THREE]
      for (const at of this.repositories.at.keys()) if (at.includes(`/${THREE}/kept-backups/`)) this.repositories.at.delete(at)
    },
    '3 joins': () => {
      if (this.site.nodes[THREE]) return
      const { cluster } = installationOf(this.site.ctx.state)
      recordCluster(this.site.ctx.state, { ...cluster!, others: [...cluster!.others!, { machine: THREE, address: '192.168.1.22', fingerprint: '1'.repeat(64), membershipId: `member-${THREE}` }] })
      this.site.nodes[THREE] = {}
    },
  }

  /** The newest state among the backups there are, on machines that answer or on any. */
  newest(reached: boolean, which: (its: { at: number; known: boolean }) => boolean = () => true): number {
    return Math.max(NEVER, ...[...this.repositories.at].flatMap(([folder, { snapshots }]) => {
      const keptOn = folder.includes('/kept-backups/') ? [TWO, THREE].find(m => folder.includes(`/${m}/kept-backups/`))! : ONE
      return reached && !this.answers(keptOn) ? [] : snapshots.map(s => this.held.get(s.id)!).filter(which).map(h => h.state)
    }))
  }

  /** What is chosen must be there and be the newest of those taken where the project was known to be; that there is none, only when there is none. */
  wrong(): string | null {
    const { use, away } = backupsOf(readHourly(this.site.ctx), 'p', this.answers)
    const kept = this.site.clock.now.getTime() - 13 * 24 * 60 * 60_000
    const there = new Set([...this.repositories.at.values()].flatMap(r => r.snapshots.map(s => s.id)))
    for (const b of [use, away]) if (b && !there.has(b.snapshot)) return `names one that was cleared, of ${b.at}`
    if (!use && !away && this.newest(false) > NEVER) return 'says there is none, and there is'
    if (!use && this.newest(true, h => h.at > kept) > NEVER) return 'says none can be read, and one can'
    const known = (h: { at: number; known: boolean }) => h.known && h.at > this.misled
    const ever = Math.max(NEVER, ...[...this.held.values()].filter(h => h.known && h.at > kept).map(h => h.state))
    if (this.newest(false) < ever) return `has cleared the one of ${ever}`
    const chosen = use ? this.held.get(use.snapshot)!.state : NEVER
    const readable = this.newest(true, h => known(h) && (!away || h.at > kept))
    if (use && chosen === NEVER) return 'chooses one that files are missing from'
    if (chosen < readable) return `chooses one of ${chosen}, and one of ${readable} can be read`
    if (!away && this.newest(false, known) > chosen) return "doesn't say that a newer one is out of reach"
    return null
  }
}

/** Runs `names`, and gives what was wrong first. `best`: what was once backed up stays, or a newer one does. */
async function run(names: readonly string[]): Promise<string | null> {
  const w = new World()
  try {
    await w.tick()
    let best = w.newest(false)
    for (const [i, name] of names.entries()) {
      await w.steps[name]!()
      const its = w.wrong()
      const now = w.newest(false)
      if (w.left) best = Math.min(best, now)
      w.left = false
      const why = its ?? (now < best ? `the backup of ${best} is gone, the newest is ${now}` : null)
      if (why) return `${names.slice(0, i + 1).join(' / ')}: ${why}`
      best = now
    }
    return null
  } finally {
    w.site.cleanup()
    site = null
  }
}

const NAMES = (() => { const w = new World(); const names = Object.keys(w.steps); w.site.cleanup(); site = null; return names })()

/** All of them take minutes: EVERY_CASE=1 runs them, for a change to how backups are chosen or cleared. */
const ALL = process.env.EVERY_CASE === '1'

describe("what is known of a project's backups is what there is @SC-2681", () => {
  it('after every two steps, each followed by an hour', async () => {
    const wrong: string[] = []
    for (const a of NAMES) for (const b of NAMES) for (const c of ALL ? ['hour', 'month'] : ['hour']) {
      const its = await run([a, 'hour', b, c])
      if (its) wrong.push(its)
    }
    expect([...new Set(wrong)].join('\n')).toBe('')
  })

  it.runIf(ALL)('after every three steps, and then an hour', async () => {
    const wrong: string[] = []
    for (const a of NAMES) for (const b of NAMES) for (const c of NAMES) {
      const its = await run([a, b, c, 'hour'])
      if (its) wrong.push(its)
    }
    expect([...new Set(wrong)].slice(0, 12).join('\n')).toBe('')
  })

  it('after rows of steps in which one hides what another did', async () => {
    const wrong: (string | null)[] = []
    for (const row of [
      'to agenthix-1 / hour / silence 2',
      'to agenthix-1 / month / silence 2',
      'to agenthix-3, a copy stays / push / list unread / hour',
      'push / list says nothing / push',
      'to agenthix-1 / write / silence 2 / month / silence 2 / to agenthix-2 / 3 leaves',
      'to agenthix-1 / silence 2 / month / silence 3 / 3 leaves / 3 joins',
      'some unread / hour / month / push / hour',
      'to agenthix-1 / to agenthix-3 / silence 3 / list says nothing / month',
      'list says nothing / month / to agenthix-1 / hour / silence 2',
      'to agenthix-1, a copy stays / silence 2 / to agenthix-2 / to agenthix-3 / push / month / list says nothing / hour / month',
    ]) wrong.push(await run(row.split(' / ')))
    expect(wrong.filter(Boolean).join('\n')).toBe('')
  })

  it('after long rows of steps', async () => {
    let seed = 7
    const next = () => (seed = (seed * 48_271) % 2_147_483_647)
    const wrong: string[] = []
    for (let n = 0; n < (ALL ? 1_500 : 100); n++) {
      const its = await run(Array.from({ length: 14 }, () => NAMES[next() % NAMES.length]!))
      if (its) wrong.push(its)
    }
    expect(wrong.slice(0, 5).join('\n')).toBe('')
  })
})
