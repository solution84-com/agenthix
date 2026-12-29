/**
 * What each process of the Site does with its own machine's folder when a project's home moves (moveHome.ts). Asked by
 * the Site's own process, of itself or over the line: hq can ask for none of it (homeBoot.ts adds them to that line's).
 *
 * A copy is put together under `run/`, which nothing else reads, and becomes the project's folders only once it is
 * whole. A folder of a project that this machine keeps is never removed or replaced here, whatever is asked.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { getSiteRoot } from '../../agents/agentDiskPaths'
import type { ContentStream } from '../hq/content/contentStream'
import type { ContentHandler } from '../hq/content/contentMethods'
import type { ChannelMethod } from '../hq/channelMethods'
import { SAFE_ID } from '../storage/paths'
import { backUpSoon } from '../storage/backUpSoon'
import { keepOnDisk } from '../storage/keepOnDisk'
import { Logger } from '../utils/logger'
import { quiet, stopWork } from './atWork'
import { isOurs } from './homes'
import { olderCopies, setAside } from './olderCopies'
import { receiveTrees, removeTree, sendTrees, type Sent } from './treeCopy'

const logger = new Logger('Moving')

export const MOVE = {
  quiet: 'move.quiet', stop: 'move.stop', size: 'move.size', send: 'move.send', receive: 'move.receive', adopt: 'move.adopt', leave: 'move.leave', forget: 'move.forget', list: 'move.list',
  setAside: 'move.setAside', firstHome: 'move.firstHome', older: 'move.older',
} as const

const arriving = () => path.join(getSiteRoot(), 'run', 'arriving')
const left = () => path.join(getSiteRoot(), 'run', 'left')

function idIn(params: unknown): string {
  const id = (params as { projectId?: unknown } | null)?.projectId
  if (typeof id !== 'string' || !SAFE_ID.test(id)) throw new Error('A move names one project')
  return id
}
const ofProject = (ownerId: string) => ({ ownerType: 'project', ownerId })
const notOurs = (projectId: string) => {
  if (isOurs(ofProject(projectId))) throw new Error('This machine keeps that project')
}

/** Its folders that go with it. What is staged for a run, and a run's scratch folder, are made again for each. */
async function foldersOf(projectId: string): Promise<string[]> {
  return [`projects/${projectId}`, `homes/projects/${projectId}`, ...await perPerson('homes', projectId)]
}
async function perPerson(kind: string, projectId: string): Promise<string[]> {
  const people = await fs.readdir(path.join(getSiteRoot(), kind, 'users')).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return []
    throw err
  })
  const its = await Promise.all(people.map(async (person) => {
    const at = `${kind}/users/${person}/${projectId}`
    return await fs.lstat(path.join(getSiteRoot(), at)).then(() => [at], () => [])
  }))
  return its.flat()
}
const mayArrive = (projectId: string) => (folder: string) => {
  const [kind, group, person, id, ...more] = folder.split('/')
  if (kind === 'projects') return group === projectId && person === undefined
  return kind === 'homes' && !more.length && (group === 'projects' ? person === projectId && id === undefined : group === 'users' && !!person && SAFE_ID.test(person) && id === projectId)
}

/** What its folders take of the disk. */
async function sizeOf(at: string): Promise<number> {
  const stat = await fs.lstat(at).catch(() => null)
  if (!stat) return 0
  if (!stat.isDirectory()) return stat.blocks * 512
  let total = 0
  for (const name of await fs.readdir(at).catch(() => [])) total += await sizeOf(path.join(at, name))
  return total
}

/** `first`: everything is sent. `last`: nothing more is to come. */
export type Copy = { first: boolean; last: boolean }

/** One move at a time in the whole Site, so what was sent is kept for one project alone. */
let sending: { projectId: string; sent: Sent; changed: Set<string> } | null = null

export async function sendProject(projectId: string, { first, last }: Copy, sink: (bytes: Buffer) => Promise<void>): Promise<void> {
  if (first || sending?.projectId !== projectId) sending = { projectId, sent: new Map(), changed: new Set() }
  const { sent, changed } = sending
  await sendTrees(getSiteRoot(), await foldersOf(projectId), sent, sink, { changed, last })
  if (first) changed.clear()
}

export async function receiveProject(projectId: string, last: boolean, from: AsyncIterable<Buffer>): Promise<string[]> {
  notOurs(projectId)
  const into = path.join(arriving(), projectId)
  await fs.mkdir(into, { recursive: true, mode: 0o700 })
  return receiveTrees(from, into, mayArrive(projectId), last)
}

async function putAside(projectId: string, folders: string[]): Promise<void> {
  const aside = path.join(left(), `${projectId}-${Date.now()}`)
  for (const [i, folder] of folders.entries()) {
    await fs.mkdir(aside, { recursive: true, mode: 0o700 })
    await fs.rename(path.join(getSiteRoot(), folder), path.join(aside, String(i))).catch((err: NodeJS.ErrnoException) => { if (err.code !== 'ENOENT') throw err })
  }
  // Large, and in nobody's way.
  void removeTree(aside).catch(err => logger.warn(`What is left of project ${projectId} on this machine is not all removed: ${String(err)}`))
}

/**
 * The copy becomes the project's folders. Its home changes only after this. What is there of it is kept as an older copy.
 * `restored`: the backups of the machine it was on are not looked at once this one is its home, so it is backed up soon.
 */
async function adopt(projectId: string, folders: string[], restored: boolean): Promise<void> {
  notOurs(projectId)
  if (!folders.every(mayArrive(projectId))) throw new Error('Those are not folders of that project')
  await setAside(projectId, await foldersOf(projectId))
  for (const folder of folders) {
    const to = path.join(getSiteRoot(), folder)
    await fs.mkdir(path.dirname(to), { recursive: true })
    await fs.rename(path.join(arriving(), projectId, folder), to)
    await keepOnDisk(path.dirname(to))
  }
  await removeTree(path.join(arriving(), projectId))
  if (restored) await backUpSoon(projectId)
}

/** What the project leaves where it was, once its home is elsewhere. */
async function leave(projectId: string): Promise<void> {
  notOurs(projectId)
  await putAside(projectId, [...await foldersOf(projectId),
    ...(await Promise.all(['run-staging', 'run-scratch'].map(async kind => [`${kind}/projects/${projectId}`, ...await perPerson(kind, projectId)]))).flat()])
}

/** Nothing of an earlier move is of use to a process that starts. */
export async function clearMoves(): Promise<void> {
  for (const at of [arriving(), left()]) await removeTree(at).catch(err => logger.warn(`What an earlier move left is not all removed: ${String(err)}`))
}

export const moveMethods: Readonly<Record<string, ChannelMethod>> = {
  /** The projects that have files on this machine. */
  [MOVE.list]: async () => (await fs.readdir(path.join(getSiteRoot(), 'projects')).catch(() => [])).filter(id => SAFE_ID.test(id)),
  [MOVE.quiet]: params => quiet(idIn(params), (params as { stopped?: unknown }).stopped === true),
  [MOVE.stop]: params => stopWork(idIn(params)),
  [MOVE.size]: async params => (await Promise.all((await foldersOf(idIn(params))).map(f => sizeOf(path.join(getSiteRoot(), f))))).reduce((a, b) => a + b, 0),
  [MOVE.adopt]: params => adopt(idIn(params), (params as { folders: string[] }).folders, (params as { restored?: unknown }).restored === true),
  [MOVE.leave]: params => leave(idIn(params)),
  [MOVE.setAside]: async (params) => {
    notOurs(idIn(params))
    await setAside(idIn(params), await foldersOf(idIn(params)))
  },
  /** Before the project is written down as kept here: a home without a folder could be neither backed up nor moved. */
  [MOVE.firstHome]: async (params) => {
    notOurs(idIn(params))
    await setAside(idIn(params), await foldersOf(idIn(params)))
    await fs.mkdir(path.join(getSiteRoot(), 'projects', idIn(params)), { recursive: true })
  },
  [MOVE.older]: () => olderCopies(),
  [MOVE.forget]: async (params) => {
    if (sending?.projectId === idIn(params)) sending = null
    await removeTree(path.join(arriving(), idIn(params)))
  },
}

/** Taken as fast as it goes. */
export const intoStream = (stream: ContentStream) => async (bytes: Buffer): Promise<void> => {
  if (stream.destroyed) throw new Error('The copy was given up')
  if (stream.write(bytes)) return
  await new Promise<void>((resolve) => {
    const go = () => {
      stream.off('drain', go).off('close', go)
      resolve()
    }
    stream.on('drain', go).on('close', go)
  })
}

export const moveStreams: Readonly<Record<string, ContentHandler>> = {
  [MOVE.send]: async (stream, params) => {
    const { first, last } = params as Partial<Record<keyof Copy, unknown>>
    await sendProject(idIn(params), { first: first === true, last: last === true }, intoStream(stream))
    stream.end()
  },
  // Its answer is the folders that arrived, once all are written.
  [MOVE.receive]: async (stream, params) => {
    const folders = await receiveProject(idIn(params), (params as { last?: unknown }).last === true, stream.iterator({ destroyOnReturn: false }))
    stream.end(JSON.stringify(folders))
  },
}
