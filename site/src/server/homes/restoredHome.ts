/**
 * A project of a machine that is lost, brought back by the host service from its last backup (ADR-0245): its folders lie
 * under `run/arriving` of the machine that is to keep it, and become the project's own here, as a moved one's do.
 */
import { hereInCluster } from '../../agents/cluster/here'
import { dropPlace } from '../../agents/cluster/sweep'
import { reportHealthNow } from '../hq/siteHealthReport'
import { SAFE_ID } from '../storage/paths'
import { Logger } from '../utils/logger'
import { homeLinks } from './homeLinks'
import { homesNow } from './homes'
import { ask } from './moveHome'
import { MOVE } from './moveSteps'
import { expecting, forgetHome, homeIsNow } from './placing'

const logger = new Logger('Moving')

/** Of a lost machine, so that nothing is taken from one that answers. */
function mustBeLost(projectId: string, from: string): void {
  const links = homeLinks()
  if (!links) throw new Error('This Site has one machine')
  if (homesNow()[projectId] !== from) throw new Error('That machine is no longer its home')
  if (links.ready().has(from)) throw new Error('Its machine is answering again, with the project on it as it was')
}

function parse(request: unknown): { projectId: string; from: string; to: string; folders: string[] } {
  const { projectId, from, to, folders } = (request ?? {}) as Record<string, unknown>
  if (typeof projectId !== 'string' || !SAFE_ID.test(projectId) || typeof from !== 'string' || typeof to !== 'string' || !Array.isArray(folders) || !folders.every(f => typeof f === 'string')) {
    throw new Error('A restored project names its machines and its folders')
  }
  return { projectId, from, to, folders }
}

export async function takeRestored(request: unknown): Promise<void> {
  const { projectId, from, to, folders } = parse(request)
  mustBeLost(projectId, from)
  if (to !== hereInCluster()!.site.machine && !homeLinks()!.ready().has(to)) throw new Error('The machine it was brought to is not answering')
  const noLonger = await expecting(projectId, to)
  try {
    // Its containers' volumes still name its folders on the lost machine.
    await dropPlace(hereInCluster()!.api, `project:${projectId}`, from, { lost: true })
    await ask(to, MOVE.adopt, { projectId, folders, restored: true })
    // The lost machine's own copy may be newer than the backup: it is set aside when that one answers again (homeUpkeep.ts).
    await homeIsNow(projectId, to, null)
    logger.info(`Project ${projectId}, which ${from} kept, is restored on ${to}`)
  } finally {
    await noLonger()
    // hq holds what waited for its files, and starts it with the next report.
    reportHealthNow()
  }
}

/** One that was never backed up: it is as a project without files, and is given a home when the first is written. */
export async function giveUpHome(request: unknown): Promise<void> {
  const { projectId, from } = (request ?? {}) as Record<string, unknown>
  if (typeof projectId !== 'string' || !SAFE_ID.test(projectId) || typeof from !== 'string') throw new Error('Name the project and its machine')
  mustBeLost(projectId, from)
  const { api, site: { machine: first } } = hereInCluster()!
  await dropPlace(api, `project:${projectId}`, from, { lost: true })
  // Without a home, what the first machine may still have of it would be its own again.
  await ask(first, MOVE.setAside, { projectId })
  await forgetHome(projectId)
  logger.info(`Project ${projectId} goes on without the files that ${from} kept`)
  reportHealthNow()
}
