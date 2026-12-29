/** A Site of several machines for the hourly backups' tests: its first machine, with the cluster's answers. */
import fs from 'node:fs'
import path from 'node:path'
import { DISK_ANNOTATION, HOMES_FILE, homesList, type MovingNow } from '@agenthix/core'
import { fakeMachine, type FakeMachine } from '../../../__tests__/fakeMachine'
import type { Machine } from '../../../cluster/machine'
import { recordCluster } from '../../../state/installation'
import { installSecrets } from '../../../state/secrets'

type Node = { ready?: boolean; free?: number; cordoned?: boolean; joining?: boolean }
export type FakeSite = FakeMachine & {
  nodes: Record<string, Node>
  homes: Record<string, string[]>
  moving?: MovingNow
  /** What moved projects left, by machine. */
  left?: Record<string, string[]>
  /** The list of them can't be read. */
  homesUnread: boolean
  /** What was run on the machine: a script's arguments. */
  ran: string[]
  /** The host service's own log. */
  said: string[]
  /** Asked for at once, by the folder of requests. */
  soon: Record<string, string[]>
  /** Folders of machines that are not mounted. */
  away: Set<string>
  /** Which mount a machine's files are on. */
  mounts: Record<string, string>
  clock: { now: Date }
  /** Files that a backup could not read and that are gone when they are looked for, under their machine's folder. */
  gone: Set<string>
}

export const ROOT = '/home/sam/.agenthix/site/data'
export const HOMES = `${ROOT}-homes`

export function fakeSite({ hq = true, others = 2 } = {}): FakeSite {
  const fake = fakeMachine()
  const { ctx } = fake
  const clock = { now: new Date('2026-12-24T03:20:00.000Z') }
  const nodes: FakeSite['nodes'] = { 'agenthix-1': {} }
  for (let n = 2; n <= others + 1; n++) nodes[`agenthix-${n}`] = {}
  ctx.log = line => { site.said.push(line) }
  const site: FakeSite = { ...fake, nodes, homes: {}, homesUnread: false, ran: [], said: [], soon: {}, away: new Set(), mounts: {}, clock, gone: new Set() }
  const { repositories } = site.backups
  const homes = () => homesList({ machines: site.homes, ...(site.moving ? { moving: site.moving } : {}), ...(site.left ? { left: site.left } : {}) })
  // The first machine's own folder is read as it is: it is made as the test says whenever its place is asked for.
  const place = ctx.state.path.bind(ctx.state)
  let laid = ''
  ctx.state.path = (...at) => {
    const now = JSON.stringify([site.homesUnread || homes(), repositories.holds.get(ROOT), site.soon[`${ROOT}/run/back-up-soon`]])
    if (at[0] === 'site' && at[1] === 'data' && now !== laid) {
      laid = now
      for (const of of ['projects', 'run/back-up-soon', HOMES_FILE]) fs.rmSync(place('site', 'data', of), { recursive: true, force: true })
      fs.mkdirSync(place('site', 'data', 'run/back-up-soon'), { recursive: true })
      if (!site.homesUnread) fs.writeFileSync(place('site', 'data', HOMES_FILE), homes())
      for (const p of repositories.holds.get(ROOT) ?? []) fs.mkdirSync(place('site', 'data', 'projects', p), { recursive: true })
      for (const p of site.soon[`${ROOT}/run/back-up-soon`] ?? []) fs.writeFileSync(place('site', 'data', 'run/back-up-soon', p), '')
    }
    // What is asked for by its own path is taken away by it.
    if (at[2] === 'run/back-up-soon' && at[3]) site.soon[`${ROOT}/run/back-up-soon`] = (site.soon[`${ROOT}/run/back-up-soon`] ?? []).filter(n => n !== at[3])
    return place(...at)
  }
  const machine = {
    ok: (command: readonly string[]) => Promise.resolve(command.join(' ').includes('get nodes') ? JSON.stringify({
      items: Object.entries(site.nodes).map(([name, n]) => ({
        metadata: { name, annotations: { [DISK_ANNOTATION]: JSON.stringify({ freeBytes: (n.free ?? 50) * 1e9, totalBytes: 100e9 }) } },
        spec: { ...(n.cordoned ? { unschedulable: true } : {}), ...(n.joining ? { taints: [{ key: 'agenthix.io/joining' }] } : {}) },
        status: { conditions: [{ type: 'Ready', status: n.ready === false ? 'Unknown' : 'True', lastTransitionTime: '2026-12-24T02:42:00Z' }] },
      })),
    }) : ''),
    script: (text: string, args: readonly string[] = []) => {
      site.ran.push(args.join(' '))
      if (args[0]?.endsWith(HOMES_FILE)) return Promise.resolve(site.homesUnread ? '' : homes())
      if (text.startsWith('for at')) return Promise.resolve(args.map(at => site.mounts[at.split('/').pop()!] ?? '811').join('\n'))
      if (text.includes('mountpoint') && args[1] !== 'here' && args[2] !== 'here' && site.away.has(args[0]!)) return Promise.reject(new Error('its files cannot be reached'))
      if (text.includes('under projects 1')) return Promise.resolve((repositories.holds.get(args[0]!) ?? []).flatMap(p => [`projects/${p}`, `homes/projects/${p}`]).concat('homes/users/ann/personal').join('\n'))
      if (text.includes('find data index')) return Promise.resolve(repositories.damages ? 'other data/ab' : (repositories.at.get(args[0]!)?.snapshots ?? []).map(s => `whole ${s.id}`).join('\n'))
      if (text.includes('LC_ALL=C ls')) {
        const n = args.slice(1).findIndex(f => !site.gone.has(f))
        return Promise.resolve(n < 0 ? '' : String(n))
      }
      if (text.includes('du -sk')) return Promise.resolve(String(repositories.sizeBytes / 1024))
      if (text.includes('ls -A')) return Promise.resolve((site.soon[args[0]!] ?? []).join('\n'))
      if (text.includes('rm -f -- "$@"')) {
        site.soon[args[0]!] = (site.soon[args[0]!] ?? []).filter(n => !args.slice(1).includes(n))
        return Promise.resolve('')
      }
      if (text.startsWith('cd ')) return Promise.resolve(`projects/${args[1]}\nhomes/projects/${args[1]}\n`)
      // As the machine makes a repository's folder; the stand-in for its folders is a real one.
      if (text.includes('mountpoint') && args[2] === '.began') fs.mkdirSync(site.backups.onMachine(args[1]!), { recursive: true })
      if (text.includes('mv --')) {
        const [from, to] = [args[2]!, args[3]!].map(n => path.posix.join(args[0]!, args[1]!, n))
        repositories.at.set(to!, repositories.at.get(from!)!)
        repositories.at.delete(from!)
      }
      return Promise.resolve('')
    },
  }
  Object.assign(ctx, { machineItself: machine as unknown as Machine, now: () => clock.now, sleep: () => new Promise<void>(r => { setTimeout(r, 1) }) })
  fake.backups.repositories.now = () => clock.now
  recordCluster(ctx.state, { machine: 'agenthix-1', address: '192.168.1.20', others: Object.keys(nodes).slice(1).map((m, i) => ({ machine: m, address: `192.168.1.${21 + i}`, fingerprint: String(i).repeat(64), membershipId: `member-${m}` })) })
  installSecrets(ctx.state)
  const at = '2026-12-01T09:00:00.000Z'
  if (hq) ctx.state.writeJson(['hq', 'settings.json'], { version: '0.2.0', address: 'https://hq.acme.example', bind: '127.0.0.1', images: {}, installedAt: at })
  ctx.state.writeJson(['site', 'settings.json'], { name: 'box-1', version: '0.2.0', images: {}, installedAt: at, ...(hq ? {} : { hqUrl: 'https://hq.acme.example' }) })
  return site
}

export const hours = (site: FakeSite, n: number) => { site.clock.now = new Date(site.clock.now.getTime() + n * 60 * 60_000) }
