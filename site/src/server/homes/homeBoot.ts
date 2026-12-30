/**
 * The boot of a process that works for the projects of a machine after the Site's first (homes.ts): the runs, files and
 * workflows of those projects, and nothing the whole Site has one of. Pairing, health, packages, sign-ins, the log and
 * the line to hq stay with the Site's own process.
 */
import { CLUSTER_ENV, FILES_SERVE_METHOD, isUpgradeTrial } from '@agenthix/core'
import { getSiteRoot } from '../../agents/agentDiskPaths'
import { setContainerSiteId } from '../../agents/runtime/containerLabels'
import { channelMethods } from '../hq/channelMethods'
import { contentMethods, type ContentHandler } from '../hq/content/contentMethods'
import { hqConnectionManager } from '../hq/hqConnection'
import { startKnowledgePruning } from '../knowledge/pruning'
import { usageOutbox } from '../modelRelay/usageOutbox'
import { createFilesServe } from '../relay/filesServe'
import { hqKeySet } from '../relay/hqKeySet'
import { fileReadSlots } from '../relay/readSlots'
import { flushBootSweepBuffer, runCrashRecoverySweep } from '../runtime/bootSweep'
import { bringBackOnceOpen, clearWorkflowLeftovers, followHostFigures, startContainerUpkeep, startTokenUpkeep } from '../upkeep'
import { sendLogLinesTo } from '../utils/logFile'
import { Logger } from '../utils/logger'
import { validateEnv } from '../validateEnv'
import { HomeLine } from './homeLine'
import { siteLinkAddress } from './homes'
import { clearMoves, moveMethods, moveStreams } from './moveSteps'
import { askComputersBy } from '../../computers/ask'
import { COMPUTER_GIT, serveGitToSite } from '../../computers/git'

const logger = new Logger('startup')

/** The Site's own process says which line the request came on, which the ticket is checked against (forward.ts). */
const filesServe = (siteId: string): ContentHandler => async (stream, given) => {
  const { relayId, params } = given as { relayId: string; params: unknown }
  return createFilesServe({ siteId, relayId, keys: hqKeySet, slots: fileReadSlots })(stream, params)
}

/** `open`: takes work, for once it listens, since that work calls it. `stop`: ends its line. */
export type Home = { open: () => void; stop: () => void }

export async function bootHome(): Promise<Home> {
  const problems = validateEnv()
  if (problems.length > 0) throw new Error(`Missing required env vars:\n${problems.join('\n')}`)

  // The Site's own process checks the upgrade, and takes no line from here until it has ended (server/trial.ts).
  if (isUpgradeTrial(process.env)) return { open: () => {}, stop: () => {} }

  const machine = process.env[CLUSTER_ENV.machine]!
  const methods = { ...channelMethods, ...moveMethods }
  let streams: Readonly<Record<string, ContentHandler>> = {}
  const line = new HomeLine({
    address: siteLinkAddress()!, machine, root: getSiteRoot(),
    methods: () => methods, streams: () => streams, onHqOpen: () => carried.opened(),
  })
  const carried = hqConnectionManager.carryBy({ state: () => line.state(), sendEvent: (event, data) => line.sendEvent(event, data) })
  askComputersBy((what, params) => line.ask(what, params))
  // Where every project is comes with this, so nothing before it may ask.
  const siteId = await line.start()
  sendLogLinesTo(l => line.sendLog(l))
  setContainerSiteId(siteId)
  streams = { ...contentMethods, [FILES_SERVE_METHOD]: filesServe(siteId), [COMPUTER_GIT]: serveGitToSite, ...moveStreams }
  // Until they answer, the folder is the empty one they are mounted on: what is swept by it would all look removed.
  await line.filesAnswer()
  await clearMoves()

  hqConnectionManager.onOpen(flushBootSweepBuffer)
  const { swept } = await runCrashRecoverySweep()
  if (swept > 0) logger.info(`Cleaned up ${swept} orphaned run(s) of the projects on ${machine}`)
  await clearWorkflowLeftovers()
  await followHostFigures()
  bringBackOnceOpen()
  startKnowledgePruning()
  await startContainerUpkeep()
  startTokenUpkeep()
  usageOutbox().start()
  return {
    open: () => {
      line.open()
      logger.info(`Working for the projects on ${machine}`)
    },
    stop: () => line.stop(),
  }
}
