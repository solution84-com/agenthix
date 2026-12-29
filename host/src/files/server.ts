/** Keeps what is served as the Site's list says (core's cluster/files.ts), one change at a time. */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { parseServed, SERVED_DONE, SERVED_FORMAT, SERVED_LIST, type ServedFolder } from '@agenthix/core'
import { exportsFor, SERVED } from './exports'

export type Run = (command: string, args: readonly string[]) => Promise<{ code: number; stderr: string }>

export type Served = { root: string; clients: readonly string[]; whole?: string; exportsFile: string; served?: string; run: Run; log: (line: string) => void }

export class FilesServer {
  private readonly bound = new Set<string>()
  private readonly closed = new Set<string>()
  private done = ''

  constructor(private readonly s: Served) {}

  private at(folder: string): string {
    return path.join(this.s.served ?? SERVED, folder)
  }

  private async ok(command: string, args: readonly string[]): Promise<void> {
    const r = await this.s.run(command, args)
    if (r.code !== 0) throw new Error(`${command} ${args.join(' ')}: ${r.stderr.trim().split('\n').pop()}`)
  }

  /**
   * Under a folder being served is an empty one it is mounted on, which a machine would see, and give a run, in the
   * moment before the folder itself is served. So the way to it is closed until the change is made: the machine tries again.
   */
  private async unseen(folders: readonly string[], change: () => Promise<void>): Promise<void> {
    for (const p of folders.map(f => path.dirname(this.at(f)))) {
      await fs.promises.mkdir(p, { recursive: true })
      // A machine is never root here (exports.ts).
      await fs.promises.chmod(p, 0o700)
      this.closed.add(p)
    }
    await change()
    for (const p of this.closed) await fs.promises.chmod(p, 0o755)
    this.closed.clear()
  }

  /**
   * True when what is served changed. Before the Site has written a list, the other machines are served the empty folder,
   * so that they can mount it. Later, a list that can't be read changes nothing.
   */
  async look(): Promise<boolean> {
    const text = await fs.promises.readFile(path.join(this.s.root, SERVED_LIST), 'utf8').catch(() => '')
    const list = createHash('sha256').update(text).digest('hex')
    if (list === this.done || (!text && this.done)) return false
    const folders = text ? parseServed(text) : []
    if (!folders) {
      this.done = list
      this.s.log("The Site's list of folders to serve is not one this server knows. What it serves stays as it was.")
      return false
    }
    const there: ServedFolder[] = []
    for (const f of folders) {
      const from = path.join(this.s.root, f.folder)
      // A folder is served as itself, never by a link to another.
      if (await fs.promises.realpath(from).catch(() => null) !== from) this.s.log(`${f.folder} is not a folder of the Site's, so it is not served.`)
      else there.push(f)
    }
    const wanted = new Set(there.map(f => f.folder))
    const added = [...wanted].filter(f => !this.bound.has(f))
    const ended = [...this.bound].filter(f => !wanted.has(f))
    await this.unseen([...added, ...ended], async () => {
      for (const folder of added) {
        await fs.promises.mkdir(this.at(folder), { recursive: true })
        await this.ok('mount', ['--bind', path.join(this.s.root, folder), this.at(folder)])
        this.bound.add(folder)
      }
      await fs.promises.writeFile(this.s.exportsFile, exportsFor(there, this.s.clients, this.s.whole))
      await this.ok('exportfs', ['-ra'])
      // Without it a machine keeps what it had open.
      await this.ok('exportfs', ['-f'])
      for (const folder of ended) {
        await this.ok('umount', ['-l', this.at(folder)])
        await fs.promises.rmdir(this.at(folder))
        this.bound.delete(folder)
      }
    })
    const word = path.join(this.s.root, SERVED_DONE)
    await fs.promises.writeFile(`${word}.new`, JSON.stringify({ format: SERVED_FORMAT, list }))
    await fs.promises.rename(`${word}.new`, word)
    this.done = list
    return true
  }
}
