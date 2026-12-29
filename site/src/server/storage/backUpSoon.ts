import fs from 'node:fs/promises'
import path from 'node:path'
import { getSiteRoot } from '../../agents/agentDiskPaths'
import { Logger } from '../utils/logger'

const logger = new Logger('Backups')
/** Watched by the first machine's host service (host/src/backups/hourly/schedule.ts). */
const SOON = 'run/back-up-soon'

/** Of a project this machine keeps, when its hour's backup is too long to wait for. */
export async function backUpSoon(projectId: string): Promise<void> {
  const dir = path.join(getSiteRoot(), SOON)
  await fs.mkdir(dir, { recursive: true }).then(() => fs.writeFile(path.join(dir, projectId), '')).catch((err: unknown) => {
    logger.warn(`project ${projectId} is not backed up at once: ${String(err)}`)
  })
}
