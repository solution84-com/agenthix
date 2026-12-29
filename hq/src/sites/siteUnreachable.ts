/** Nothing hq asked of a site was answered, or nothing about one project was: its files are on a machine that is away. */
import { FILES_CUT_OFF, FILES_UNREACHED } from '@agenthix/core'
import { upgradeSide } from './siteStanding'

/** ExecutionSite.status values that matter to the messages below — see schema.prisma. */
const REVOKED = 'REVOKED'
const VERSION_MISMATCH = 'VERSION_MISMATCH'

export type SiteUnavailableReason = 'offline' | 'revoked' | 'version_mismatch'

export class SiteUnreachableError extends Error {
  readonly revoked: boolean

  constructor(
    public readonly siteLabel: string,
    public readonly logicalSiteId: string,
    public readonly reason: SiteUnavailableReason = 'offline',
    public readonly protocolVersion: string | null = null,
  ) {
    super(messageFor(siteLabel, reason, protocolVersion))
    this.name = 'SiteUnreachableError'
    this.revoked = reason === 'revoked'
  }
}

/**
 * The site answers, and the machine of it that keeps this project's files does not, or the project waits while its
 * files move to another machine (core's `filesUnreached.ts`).
 * Handled as a site that is away, for this project alone, in the site's own words, which name no machine.
 */
export class ProjectFilesUnreachedError extends SiteUnreachableError {
  /** Its files move to another machine; otherwise the one that keeps them doesn't answer. */
  readonly moving: boolean

  constructor(message: string, logicalSiteId: string) {
    super(logicalSiteId, logicalSiteId)
    this.message = message
    this.moving = message !== FILES_UNREACHED && message !== FILES_CUT_OFF
    this.name = 'ProjectFilesUnreachedError'
  }
}

function messageFor(label: string, reason: SiteUnavailableReason, version: string | null): string {
  switch (reason) {
    case 'revoked':
      return `Execution Site "${label}" has been revoked — its workspaces are unavailable`
    case 'version_mismatch': {
      // Not "until it reconnects": it is connected and refused, and stays so
      // until the side behind is upgraded. A missing header is recorded as
      // '', which must read as unknown rather than as a blank version.
      const known = version || null
      const until = upgradeSide(known) === 'hq' ? 'HQ is upgraded' : 'the site is upgraded'
      return known
        ? `Execution Site "${label}" runs protocol ${known}, which this HQ does not accept — its runs and workspaces are unavailable until ${until}`
        : `Execution Site "${label}" runs an incompatible protocol version, which this HQ does not accept — its runs and workspaces are unavailable until ${until}`
    }
    default:
      return `Execution Site "${label}" is unreachable — its runs and workspaces are unavailable until it reconnects`
  }
}

/** Maps an `ExecutionSite.status` value to the reason a `SiteUnreachableError` should carry. */
export function reasonFor(status: string | null): SiteUnavailableReason {
  if (status === REVOKED) return 'revoked'
  if (status === VERSION_MISMATCH) return 'version_mismatch'
  return 'offline'
}
