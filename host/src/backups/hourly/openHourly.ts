/**
 * The first machine's hourly backup, read where it was kept or was copied to, with a person's recovery key: the same
 * records a sealed backup gives (seal.ts), so a restore takes either. The Site's folder and each project that comes back
 * with it are backups of their own, and are given as the one part that they are in a sealed one.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import { WrongKey } from '../errors'
import type { Bytes } from '../io'
import { keyWords } from '../keys'
import { PART } from '../parts'
import { DamagedBackup, parseHeader, type OpenedBackup, type SealedRecord } from '../seal'
import type { Context } from '../../service/context'
import type { StateFolder } from '../../state/folder'
import { joinTars } from './joinTars'
import { statePath } from './record'
import { FILES, HourlyKeyRefused, Repository } from './repository'
import { DUMPS, FOLDERS, idTag, MANIFEST, type WithIt } from './siteItself'

async function* part(name: string, bytes: Bytes): AsyncGenerator<SealedRecord> {
  yield { type: 'begin', name }
  for await (const chunk of bytes) yield { type: 'data', bytes: chunk }
  yield { type: 'end' }
}

async function whole(bytes: Bytes): Promise<Buffer> {
  const parts: Buffer[] = []
  for await (const b of bytes) parts.push(b)
  return Buffer.concat(parts)
}

const OPENING = '.opening-'

/** At the start, when none is being read: what one cut short by a restart left. */
export function clearOpenings(state: StateFolder): void {
  const dir = state.path('backups')
  if (!fs.existsSync(dir)) return
  for (const name of fs.readdirSync(dir)) if (name.startsWith(OPENING)) fs.rmSync(`${dir}/${name}`, { force: true })
}

/** `records` must be read to the end or closed: the key is on this machine until then. */
export async function openHourly(ctx: Context, dir: string, key: Buffer): Promise<OpenedBackup> {
  const file = ['backups', `${OPENING}${crypto.randomBytes(4).toString('hex')}`]
  ctx.state.writePrivate(file, keyWords(key))
  const done = () => fs.rmSync(ctx.state.path(...file), { force: true })
  try {
    const repository = new Repository(ctx.backupIO, { folder: dir, key: `${await statePath(ctx)}/${file.join('/')}` }, null)
    const all = await repository.snapshots()
    // The manifest is written last: the newest one is of the newest whole backup.
    const last = all.find(s => s.paths.includes(`/${MANIFEST}`))
    if (!last) throw new DamagedBackup('no whole backup is in it')
    const { header: said, manifest, projects } = JSON.parse((await whole(repository.file(last.id, `/${MANIFEST}`))).toString('utf8')) as { header: unknown; manifest: { hq: unknown; console?: unknown }; projects: WithIt[] }
    const header = parseHeader(Buffer.from(JSON.stringify(said)))
    const its = all.filter(s => s.tags.includes(idTag(header.id)))
    const of = (path: string) => {
      const found = its.find(s => s.paths.includes(path))
      if (!found) throw new DamagedBackup('a part of it is missing')
      return found.id
    }
    // Every part is looked for before any is given.
    const dumps = [...(manifest.hq ? [PART.hqDatabase] : []), PART.siteDatabase].map(p => ({ name: p, from: of(`/${DUMPS[p]}`), at: `/${DUMPS[p]}` }))
    const folders = [...(manifest.hq ? [PART.hqStorage] : []), PART.siteData, ...(manifest.console ? [PART.consoleState] : [])].map(p => ({ name: p, from: of(FOLDERS[p]), at: FOLDERS[p] }))
    for (const p of projects) {
      if (p.snapshot && !all.some(x => x.id === p.snapshot)) p.snapshot = null
      if (!p.snapshot) ctx.log?.(`Project ${p.id} has no backup beside this one, so it comes back without its files.`)
      else if (p.older) ctx.log?.(`Project ${p.id} comes back as of ${p.at}: it could not be backed up since.`)
    }
    const siteData = function* () {
      yield repository.tar(of(FOLDERS[PART.siteData]), FOLDERS[PART.siteData])
      for (const p of projects) if (p.snapshot) yield repository.tar(p.snapshot, FILES)
    }
    const records = (async function* (): AsyncGenerator<SealedRecord> {
      try {
        yield* part(PART.manifest, (async function* () { yield Buffer.from(JSON.stringify(manifest)) })())
        for (const { name, from, at } of dumps) yield* part(name, repository.file(from, at))
        for (const { name, from, at } of folders) yield* part(name, name === PART.siteData ? joinTars(siteData()) : repository.tar(from, at))
      } finally {
        done()
      }
    })()
    // Closed before anything was read of it, it never reaches its own end.
    const close = records.return.bind(records)
    records.return = async (value) => { try { return await close(value) } finally { done() } }
    return { header, records, withoutFiles: projects.filter(p => !p.snapshot).map(p => p.id), older: projects.flatMap(p => (p.snapshot && p.older ? [{ id: p.id, at: p.at! }] : [])) }
  } catch (err) {
    done()
    throw err instanceof HourlyKeyRefused ? new WrongKey() : err
  }
}
