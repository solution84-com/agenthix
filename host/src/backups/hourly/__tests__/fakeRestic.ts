/** restic without restic: repositories in memory, answering what `repository.ts` asks as the program does. */
import type { RunResult } from '../../../docker/docker'
import type { Bytes } from '../../io'
import type { ResticCall } from '../repository'

type Kept = { id: string; time: string; host: string; tags: string[]; paths: string[]; content: string; from: string[] }
export type FakeRestic = {
  /** By the folder each is in. */
  at: Map<string, { keys: string[]; locked: boolean; snapshots: Kept[] }>
  /** The projects in a folder of the machine. */
  holds: Map<string, string[]>
  sizeBytes: number
  /** How many projects one container has time for. */
  inTime: number
  /** Each call's arguments after the ones every call has. */
  asked: string[][]
  restored: { snapshot: string; include: string[]; into: string }[]
  /** Commands that fail, with what they print. */
  fails: Map<string, string>
  /** Backups of folders leave files they could not read: these, or some that aren't said. */
  someUnread: boolean | string[]
  /** What is said of each of those. */
  unreadSays: string
  /** Its folder is there, and what a backup writes to it is not what is read back. */
  damages: boolean
  now: () => Date
  run(call: ResticCall, input?: Bytes): Promise<RunResult>
  read(call: ResticCall): Bytes
}

/** A tar with one file. */
export function tarOf(name: string, text: string): Buffer {
  const header = Buffer.alloc(512)
  header.write(name, 0)
  header.write(`${text.length.toString(8).padStart(11, '0')}\0`, 124)
  header.write('0', 156)
  return Buffer.concat([header, Buffer.from(text.padEnd(Math.ceil(text.length / 512) * 512, '\0')), Buffer.alloc(1024)])
}

const all = (args: string[], name: string) => args.flatMap((a, i) => (a === name ? [args[i + 1]!] : []))

export function fakeRestic(): FakeRestic {
  let made = 0
  const said = (code: number, out: unknown = '', stderr = ''): RunResult => ({ code, stdout: typeof out === 'string' ? out : JSON.stringify(out), stderr })
  const mounted = (call: ResticCall, at: string) => {
    const source = call.mounts.find(m => m.at === at)?.source
    return source && ('volume' in source ? `volume:${source.volume}` : source.machinePath)
  }
  /** The lines of what could not be read under these paths; null when all could. */
  const unreadOf = (paths: string[]): string[] | null => {
    const items = Array.isArray(fake.someUnread) ? fake.someUnread.filter(i => paths.some(p => i.startsWith(`${p}/`))) : []
    if (!items.length && fake.someUnread !== true) return null
    return [
      ...items.map(item => JSON.stringify({ message_type: 'error', error: { message: fake.unreadSays }, during: 'archival', item })),
      ...(items.length ? [] : ['unknown']),
      JSON.stringify({ message_type: 'exit_error', code: 3, message: 'Warning: at least one source file could not be read' }),
    ]
  }
  /** What the script for projects does: a backup of each, as `restic` itself is asked for one. */
  const each = async (call: ResticCall): Promise<RunResult> => {
    const [host, , ...projects] = call.args
    let out = ''
    for (const its of projects.slice(0, fake.inTime)) {
      const [id, ...paths] = its.split('\n')
      const r = await fake.run({ mounts: call.mounts, args: ['--json', 'backup', '--host', host!, '--tag', `project=${id}`, '--', ...paths] })
      out += `= ${r.code}\n${r.stdout.trim().split('\n').pop() ?? ''}\n\n${r.stderr.split('\n').filter(Boolean).map(l => `!${l}\n`).join('')}`
    }
    return said(0, out)
  }
  const fake: FakeRestic = {
    at: new Map(), holds: new Map(), sizeBytes: 1_000, inTime: Infinity, asked: [], restored: [], fails: new Map(), someUnread: false, unreadSays: 'input/output error', damages: false, now: () => new Date(),
    async run(call, input) {
      if (call.script) return each(call)
      const args = call.args.slice(call.args.indexOf('--json') + 1).filter(a => a !== '--no-lock')
      fake.asked.push(args)
      const [folder, key] = [mounted(call, '/repository')!, mounted(call, '/key')!]
      const [command] = args
      if (fake.fails.has(command!)) return said(1, '', fake.fails.get(command!))
      const repository = fake.at.get(folder)
      if (command === 'init') {
        fake.at.set(folder, { keys: [key], locked: false, snapshots: [] })
        return said(0)
      }
      if (!repository) return said(10, '', '{"message":"repository does not exist"}')
      if (!repository.keys.includes(key) && !repository.keys.includes('any')) return said(12, '', '{"message":"wrong password or no key found"}')
      switch (command) {
        case 'cat': return said(0)
        case 'unlock': return said(0)
        case 'repair': return said(0)
        case 'backup': {
          const paths = args.includes('--stdin') ? all(args, '--stdin-filename').map(n => `/${n}`) : args.slice(args.indexOf('--') + 1)
          const parts: Buffer[] = []
          for await (const b of input ?? []) parts.push(b as Buffer)
          const id = `s${++made}`
          repository.snapshots.push({
            id, time: fake.now().toISOString(), host: all(args, '--host')[0]!, tags: all(args, '--tag'), paths, content: Buffer.concat(parts).toString(),
            from: call.mounts.slice(2).map(m => ('volume' in m.source ? `volume:${m.source.volume}` : m.source.machinePath)),
          })
          const unread = input ? null : unreadOf(paths)
          return said(unread ? 3 : 0, `${JSON.stringify({ message_type: 'status' })}\n${JSON.stringify({ message_type: 'summary', snapshot_id: id })}\n`, unread?.join('\n'))
        }
        case 'snapshots': return said(0, repository.snapshots)
        case 'restore':
          if (!args.includes('--dry-run')) fake.restored.push({ snapshot: args[1]!, include: all(args, '--include'), into: mounted(call, '/into')! })
          return said(0, { message_type: 'summary', total_bytes: fake.sizeBytes })
        case 'forget': {
          const ids = args.filter(a => /^s\d+$/.test(a))
          repository.snapshots = repository.snapshots.filter(s => !ids.includes(s.id))
          return said(0)
        }
        case 'key':
          if (args[1] === 'list') return said(0, repository.keys.map(k => ({ id: k, current: k === key })))
          if (args[1] === 'remove') repository.keys = repository.keys.filter(k => k !== args[2])
          else repository.keys.push(mounted(call, '/new-key')!)
          return said(0)
        default: return said(1, '', `unknown command ${command}`)
      }
    },
    async *read(call) {
      const args = call.args.slice(call.args.indexOf('--json') + 1).filter(a => a !== '--no-lock')
      const [id, folder] = args[args.indexOf('dump') + (args.includes('--archive') ? 3 : 1)]!.split(':')
      const its = fake.at.get(mounted(call, '/repository')!)!.snapshots.find(s => s.id === id)!
      yield folder ? tarOf(`${its.tags.find(t => t.startsWith('project='))?.slice(8) ?? 'site'}.txt`, `${folder} in ${id}`) : Buffer.from(its.content)
    },
  }
  return fake
}
