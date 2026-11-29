import type { Server as HttpServer } from 'node:http'
import { prisma } from 'wasp/server'
import { SITE_PROTOCOL_VERSION, checkProtocolCompatibility, type ProtocolVersion } from '@agenthix/core'
import { authenticateSite, siteExists } from '../registrationService'
import { replacedSiteAt } from '../../fleet/replacedSite'
import { prismaSiteStatusStore } from '../channel/siteStatusStore'
import { ContentChannelRegistry } from './contentChannelRegistry'
import { attachContentChannel } from './contentChannelServer'
import { ContentStreamFailed, type ContentStream } from './contentStream'
import { METHOD_TOO_NEW_CODE, SITE_METHOD_SINCE, methodRefusal } from '../channel/methodSince'

/**
 * The one content registry. Two production methods open their streams
 * through `openContentStream`:
 *
 *  - `packages.put` (../../../packages/packageDelivery.ts); and
 *  - `location.readFile` (../../../storage/locationFileStore.ts), which is how
 *    every byte of a location's files crosses — there is no size threshold
 *    sending a small file the other way.
 *
 * A live app's bytes go through a relay (adr-0169), never this registry.
 */
export const contentChannelRegistry = new ContentChannelRegistry()

export function startContentChannel(server: HttpServer): void {
  attachContentChannel(server, {
    registry: contentChannelRegistry,
    authenticate: (siteId, credential) => authenticateSite(siteId, credential),
    siteExists,
    replacedAt: replacedSiteAt,
    recordProtocolVersion: (siteId, version) => prismaSiteStatusStore.recordProtocolVersion(siteId, version),
    markVersionMismatch: (siteId, version, attemptedAt) => prismaSiteStatusStore.markVersionMismatch(siteId, version, attemptedAt),
  })
}

/**
 * The version hq speaks with a site, for a method opened on its content connection, which states none of its own:
 * that of its live control connection, else the one the site last stated at a handshake (the same compatibility
 * rule, `speak`). Null when neither is known.
 */
export async function spokenWith(siteId: string): Promise<ProtocolVersion | null> {
  const { siteChannelRegistry } = await import('../channel')
  const live = siteChannelRegistry.get(siteId)?.protocol
  if (live) return live
  const site = await prisma.executionSite.findUnique({ where: { siteId }, select: { protocolVersion: true } })
  const stated = checkProtocolCompatibility(SITE_PROTOCOL_VERSION, site?.protocolVersion)
  return stated.ok ? stated.speak : null
}

/**
 * A method added after the protocol's `.0` is opened only on a site that speaks its version (channel/methodSince.ts).
 * A site whose version is not known is not sent it.
 */
export async function openContentStream(
  siteId: string, method: string, params: unknown, spoken: (siteId: string) => Promise<ProtocolVersion | null> = spokenWith,
): Promise<ContentStream> {
  if (SITE_METHOD_SINCE[method]) {
    const version = await spoken(siteId)
    if (!version) throw new ContentStreamFailed(`Execution Site ${siteId} has stated no protocol version, so it is not sent this. Nothing was changed.`, 'offline')
    const tooNew = methodRefusal(method, version)
    if (tooNew) throw new ContentStreamFailed(tooNew, METHOD_TOO_NEW_CODE)
  }
  return contentChannelRegistry.open(siteId, method, params)
}

export { ContentStream, ContentStreamFailed } from './contentStream'
