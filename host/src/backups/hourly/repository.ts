/**
 * One machine's hourly backups (ADR-0245): a repository of restic's, an outside program in the host service's image,
 * which stores what changed since the hour before, encrypted under a key of its own. Each runs in a short-lived
 * container that is given the folders it names and no network.
 */
import type { BackupIO, Bytes, FolderSource } from '../io'
import type { RunResult } from '../../docker/docker'

export type ResticMount = { source: FolderSource; at: string; readOnly: boolean }
/** `script`: run by the image's shell in place of restic, with `args` as its own. */
export type ResticCall = { mounts: ResticMount[]; args: string[]; script?: string }

/** Every number of the hourly backups. */
export const HOURLY = {
  everyMs: 60 * 60_000,
  /** What is kept of a project: the last of each of so many hours, then the last of each of so many days. */
  hoursKept: 24,
  daysKept: 14,
  /** The part of its disk a machine must have free to be given another's backup. */
  diskFreePercent: 10,
  /** The first machine's copy goes to another machine once the one that keeps it has taken none for this long. */
  otherKeeperAfterMs: 24 * 60 * 60_000,
  /** One that didn't complete is tried again after this long, not only in the next hour. */
  againAfterMs: 10 * 60_000,
  /** How often it is looked at whether one is due, and whether a project is to be backed up at once. */
  lookMs: 15_000,
  /**
   * How many projects one container backs up, one after another, and for how long it begins another. Then the machine is
   * free for what waits, such as a move whose project is locked meanwhile.
   */
  atOnce: 20,
  atOnceSeconds: 60,
} as const

/** `folder` and `key`: on the machine this host service runs on. */
export type Place = { folder: string; key: string }

/** Where the folder that is backed up is, in the container. */
export const FILES = '/files'
export const projectTag = (id: string): string => `project=${id}`
/** A file beside a repository's own, made as its use begins: what is newer was added since (readBack.ts). */
export const BEGAN = '.began'

const REPOSITORY = '/repository'
const KEY = '/key'
const COMMON = ['--no-cache', '--repo', REPOSITORY, '--password-file', KEY, '--json']
/** What restic exits with when a few files could not be read: the backup is there without them. */
const SOME_UNREAD = 3
const NO_REPOSITORY = 10
const WRONG_KEY = 12

export class HourlyKeyRefused extends Error {}

export type Snapshot = { id: string; time: string; tags: string[]; paths: string[] }

const said = (r: RunResult): string => {
  const line = r.stderr.trim().split('\n').pop() || r.stdout.trim().split('\n').pop() || `it ended with ${r.code}`
  try {
    return (JSON.parse(line) as { message?: string }).message ?? line
  } catch {
    return line
  }
}

/** What isn't a file that could not be read: one deleted meanwhile, and one that is stored anew because an earlier copy was not there. */
const NOT_UNREAD = ['no such file or directory', 'storing the file again'] as const

/** The paths a backup says it could not read. `/`, which is all of it, for a line that names none. */
function unreadIn(lines: readonly string[]): string[] {
  return lines.filter(Boolean).flatMap((line) => {
    try {
      const { item, error, message_type: type } = JSON.parse(line) as { item?: unknown; error?: { message?: unknown }; message_type?: string }
      // Its last line only says that some could not be read.
      if (type === 'exit_error' || NOT_UNREAD.some(end => String(error?.message).endsWith(end))) return []
      return [typeof item === 'string' && item ? item : '/']
    } catch {
      return ['/']
    }
  })
}

/** So many lines of what one project's backup could not read are looked at; with more, it is taken to have failed. */
const LINES = 500

/**
 * Backs up projects one after another, and begins none after so many seconds. Each argument after those two is a project's
 * id and then its folders, a line for each. For each it prints `= <restic's exit code>`, restic's last line, and what it could not read, each behind a `!`.
 * The files that were deleted meanwhile may be very many, so they are left out here.
 */
export const EACH_PROJECT = `host=$1; until=$(($(date +%s) + $2)); shift 2
first=yes
nl='
'
for its; do
  [ -n "$first" ] || [ "$(date +%s)" -lt "$until" ] || break
  first=
  printf '%s\\n' "\${its#*"$nl"}" > /tmp/folders
  { restic ${COMMON.join(' ')} backup --host "$host" --group-by host,tags --tag "project=\${its%%"$nl"*}" --files-from-verbatim /tmp/folders 2> /tmp/errors; echo $? > /tmp/code; } | tail -n 1 > /tmp/last
  echo "= $(cat /tmp/code)"
  cat /tmp/last; echo
  grep -v 'no such file or directory"},"during":"' /tmp/errors | head -n ${LINES + 1} | sed 's/^/!/'
done
`

export type Taken = { snapshot: string; unread: string[] } | { error: string }

function takenIn(out: string): Taken[] {
  return `\n${out}`.split('\n= ').slice(1).map((block): Taken => {
    const [code = '', last = '', ...rest] = block.split('\n')
    const errors = rest.filter(l => l.startsWith('!')).map(l => l.slice(1))
    if (code !== '0' && code !== String(SOME_UNREAD)) return { error: said({ code: Number(code), stdout: last, stderr: errors.join('\n') }) }
    try {
      const { snapshot_id: snapshot } = JSON.parse(last) as { snapshot_id?: string }
      if (!snapshot) return { error: 'it did not say what it stored' }
      return { snapshot, unread: code === '0' ? [] : [...unreadIn(errors), ...(errors.length > LINES ? ['/'] : [])] }
    } catch {
      return { error: 'it did not say what it stored' }
    }
  })
}

/** `host`: the machine whose it is, as it is written on each backup; null to read them only. `stop` ends what is under way. */
export class Repository {
  constructor(private readonly io: BackupIO, readonly place: Place, private readonly host: string | null, private readonly stop?: AbortSignal) {}

  stoppedBy(stop: AbortSignal): Repository {
    return new Repository(this.io, this.place, this.host, stop)
  }

  private call(args: string[], mounts: ResticMount[] = [], readOnly = false): ResticCall {
    return {
      args: [...COMMON, ...(readOnly ? ['--no-lock'] : []), ...args],
      mounts: [
        { source: { machinePath: this.place.folder }, at: REPOSITORY, readOnly },
        { source: { machinePath: this.place.key }, at: KEY, readOnly: true },
        ...mounts,
      ],
    }
  }

  private async run(args: string[], { mounts, readOnly, input, also = [] }: { mounts?: ResticMount[]; readOnly?: boolean; input?: Bytes; also?: number[] } = {}): Promise<string> {
    const r = await this.io.restic(this.call(args, mounts, readOnly), input, this.stop)
    if (r.code === WRONG_KEY) throw new HourlyKeyRefused('That key does not open these backups.')
    if (r.code !== 0 && !also.includes(r.code)) throw new Error(said(r))
    return r.stdout
  }

  /** Made when it is not there. Nothing else uses it, so what an interrupted backup left locked is unlocked. */
  /** True when it was made just now. */
  async ready(): Promise<boolean> {
    const r = await this.io.restic(this.call(['cat', 'config'], [], true), undefined, this.stop)
    if (r.code === NO_REPOSITORY) {
      await this.run(['init'])
      return true
    }
    if (r.code === WRONG_KEY) throw new HourlyKeyRefused('That key does not open these backups.')
    if (r.code !== 0) throw new Error(said(r))
    await this.run(['unlock', '--remove-all'])
    return false
  }

  private async backUp(args: string[], mounts: ResticMount[], input?: Bytes): Promise<{ snapshot: string; unread: string[] }> {
    const r = await this.io.restic(this.call(['backup', '--host', this.host!, ...args], mounts), input, this.stop)
    const summary = r.stdout.trim().split('\n').pop() ?? ''
    if (r.code !== 0 && r.code !== SOME_UNREAD) throw new Error(said(r))
    const { snapshot_id: snapshot } = JSON.parse(summary) as { snapshot_id?: string }
    if (!snapshot) throw new Error('it did not say what it stored')
    return { snapshot, unread: r.code === SOME_UNREAD ? unreadIn(r.stderr.trim().split('\n')) : [] }
  }

  /** `unread`: the paths that could not be read, without which the backup is. A file that was deleted meanwhile is none of them. */
  folders(folders: readonly ResticMount[], paths: readonly string[], { tags, leaveOut = [] }: { tags: string[]; leaveOut?: string[] }) {
    return this.backUp([...tags.flatMap(t => ['--tag', t]), ...leaveOut.flatMap(p => ['--exclude', p]), '--', ...paths], folders.map(f => ({ ...f, readOnly: true })))
  }

  /** One backup of each, in one container. Those it had no time for are not in what it gives. `folder`: the Site's on that machine, and each project's own folders in it. */
  async projects(folder: string, projects: readonly { id: string; folders: readonly string[] }[]): Promise<Map<string, Taken>> {
    const { mounts } = this.call([], [{ source: { machinePath: folder }, at: FILES, readOnly: true }])
    const args = [this.host!, String(HOURLY.atOnceSeconds), ...projects.map(p => [p.id, ...p.folders.map(f => `${FILES}/${f}`)].join('\n'))]
    const r = await this.io.restic({ script: EACH_PROJECT, args, mounts }, undefined, this.stop)
    const all = takenIn(r.stdout)
    return new Map(projects.flatMap(({ id }, i) => (all[i] ? [[id, all[i]] as const] : r.code === 0 && i > 0 ? [] : [[id, { error: said(r) }] as const])))
  }

  stream(name: string, bytes: Bytes, tags: string[]) {
    return this.backUp([...tags.flatMap(t => ['--tag', t]), '--stdin', '--stdin-filename', name], [], bytes)
  }

  /** Newest first. */
  async snapshots(): Promise<Snapshot[]> {
    const out = JSON.parse(await this.run(['snapshots'], { readOnly: true })) as (Omit<Snapshot, 'tags'> & { tags?: string[] })[] | null
    return (out ?? []).map(s => ({ id: s.id, time: s.time, tags: s.tags ?? [], paths: s.paths })).sort((a, b) => b.time.localeCompare(a.time))
  }

  /** What `include` takes on a disk. */
  async sizeOf(snapshot: string, folder: string, include: readonly string[]): Promise<number> {
    const out = await this.run(['restore', `${snapshot}:${folder}`, '--target', '/tmp/none', '--dry-run', ...include.flatMap(p => ['--include', p])], { readOnly: true })
    return (JSON.parse(out.trim().split('\n').pop() ?? '{}') as { total_bytes?: number }).total_bytes ?? 0
  }

  /** `into` holds nothing yet. Attributes are left out: another machine's file server takes none. */
  async restore(snapshot: string, folder: string, include: readonly string[], into: string): Promise<void> {
    await this.run(['restore', `${snapshot}:${folder}`, '--target', '/into', '--exclude-xattr', '*', ...include.flatMap(p => ['--include', p])],
      { readOnly: true, mounts: [{ source: { machinePath: into }, at: '/into', readOnly: false }] })
  }

  file(snapshot: string, name: string): Bytes {
    return this.io.resticRead(this.call(['dump', snapshot, name], [], true))
  }

  /** A folder's contents, as the tar stream a restore writes. */
  tar(snapshot: string, folder: string): Bytes {
    return this.io.resticRead(this.call(['dump', '--archive', 'tar', `${snapshot}:${folder}`, '/'], [], true))
  }

  /** With what only they held. */
  async forget(snapshots: readonly string[]): Promise<void> {
    if (snapshots.length) await this.run(['forget', ...snapshots, '--prune'])
  }

  /** After a file of it was removed: what that held is stored again by the next backup of it. */
  async withoutMissing(): Promise<void> {
    await this.run(['repair', 'index'])
  }

  /** The key in `file`, on this machine, opens it as well as its own does, and no other. */
  async setOtherKey(file: string): Promise<void> {
    const keys = JSON.parse(await this.run(['key', 'list'], { readOnly: true })) as { id: string; current: boolean }[]
    for (const { id } of keys.filter(k => !k.current)) await this.run(['key', 'remove', id])
    await this.run(['key', 'add', '--new-password-file', '/new-key'], { mounts: [{ source: { machinePath: file }, at: '/new-key', readOnly: true }] })
  }
}
