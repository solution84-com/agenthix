/**
 * Whether the asked place's Execution Site can hold an answering run (core's answeringRun.ts). A site older than site
 * protocol 1.4 does not know the `answer` session type or the `answering` claim, so it could run the worker as an
 * ordinary run, read-write and with the network. Sites that old cannot be changed, so hq refuses: before the ask
 * spends an exchange (askAgent.ts), and again before the answering run is dispatched (answeringWorker.ts).
 *
 * The version is the one the site's live connection speaks; with no connection, the one it stated last (a site that
 * stated none is refused). A site with no connection cannot take the dispatch anyway.
 */
import { prisma } from 'wasp/server'
import { siteUnderstandsAnsweringRuns } from '@agenthix/core'
import { siteChannelRegistry } from '../../sites/channel'
import { resolveStorageSite } from '../../storage/storageSite'

export const ANSWERING_SITE_TOO_OLD =
  "This place's Execution Site is too old to answer another agent: it must speak site protocol 1.4 or later. Upgrade the site."

/** The words to refuse with when this site cannot hold an answering run, or null when it can. */
export async function siteRefusesAnswering(siteId: string): Promise<string | null> {
  const spoken = siteChannelRegistry.spokenBy(siteId)
  const version = spoken
    ? `${spoken.major}.${spoken.minor}`
    : (await prisma.executionSite.findUnique({ where: { siteId }, select: { protocolVersion: true } }))?.protocolVersion ?? null
  return siteUnderstandsAnsweringRuns(version) ? null : ANSWERING_SITE_TOO_OLD
}

/** The same, for the site that holds a project's storage. */
export async function answeringSiteRefusal(projectId: string): Promise<string | null> {
  return siteRefusesAnswering(await resolveStorageSite({ ownerType: 'project', ownerId: projectId }))
}
