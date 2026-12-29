/**
 * Files of a project on a machine that isn't its home, and that no finished move left there: of a machine that came
 * back after its projects were restored on another, or that joined again after the Site's first machine was lost. They
 * may hold work that the project's own files don't, so they are moved into a folder of their own and never removed.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { OLDER_COPIES, type OlderCopy } from '@agenthix/core'
import { getSiteRoot } from '../../agents/agentDiskPaths'
import { SAFE_ID } from '../storage/paths'
import { Logger } from '../utils/logger'

const logger = new Logger('Moving')

const ABOUT = 'about.json'
const all = () => path.join(getSiteRoot(), OLDER_COPIES)
const NAME = /^(.+)-\d{13}$/

/** `folders`: under the Site's folder, and under the copy's own as they were. */
export async function setAside(projectId: string, folders: readonly string[]): Promise<void> {
  // One that holds nothing is no copy.
  await fs.rmdir(path.join(getSiteRoot(), 'projects', projectId)).catch(() => {})
  const its = path.join(all(), `${projectId}-${Date.now()}`)
  for (const folder of folders) {
    const from = path.join(getSiteRoot(), folder)
    if (!(await fs.lstat(from).then(() => true, () => false))) continue
    const to = path.join(its, folder)
    await fs.mkdir(path.dirname(to), { recursive: true, mode: 0o700 })
    await fs.rename(from, to)
    logger.info(`An older copy of project ${projectId} is kept in ${to}`)
  }
}

/** When a file of it last changed. */
async function newest(at: string): Promise<number> {
  const stat = await fs.lstat(at)
  if (!stat.isDirectory()) return stat.mtimeMs
  let last = 0
  for (const name of await fs.readdir(at)) last = Math.max(last, await newest(path.join(at, name)))
  return last
}

const reading = new Set<string>()
/** Read once for each copy, which nothing changes any more. It may take minutes, so nobody waits for it. */
function readOnce(copy: string): void {
  if (reading.has(copy)) return
  reading.add(copy)
  void (async () => {
    const at = path.join(all(), copy)
    const last = await newest(at)
    await fs.writeFile(path.join(at, `${ABOUT}.new`), JSON.stringify({ lastChanged: last ? new Date(last).toISOString() : null }))
    await fs.rename(path.join(at, `${ABOUT}.new`), path.join(at, ABOUT))
  })().catch(err => logger.warn(`When the older copy ${copy} last changed could not be read: ${String(err)}`)).finally(() => reading.delete(copy))
}

export async function olderCopies(): Promise<OlderCopy[]> {
  const names = await fs.readdir(all()).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return []
    throw err
  })
  return Promise.all(names.sort().flatMap((folder) => {
    const project = NAME.exec(folder)?.[1]
    return project && SAFE_ID.test(project) ? [aboutOf(folder, project)] : []
  }))
}

async function aboutOf(folder: string, project: string): Promise<OlderCopy> {
  const about = await fs.readFile(path.join(all(), folder, ABOUT), 'utf8').then(t => JSON.parse(t) as { lastChanged?: unknown }, () => null)
  if (!about) readOnce(folder)
  return { project, folder, lastChanged: typeof about?.lastChanged === 'string' ? about.lastChanged : null }
}
