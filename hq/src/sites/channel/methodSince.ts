/**
 * The site protocol version each method was added in, for every method added after a major's `.0`
 * (docs/architecture/versioning.md). hq never calls a method on a site whose connection speaks an older version: the
 * call is refused here, before anything is sent, with words a screen can show. A method not listed is as old as its
 * major and is never refused.
 *
 * Adding a method to core's `SiteMethods` or `SiteContentMethods` with a new minor adds its line here.
 */
import { ARTEFACT_SITE_METHODS, COMPUTER_METHODS, FILE_CUT_PICTURE_METHOD, FILE_QUOTE_PART_METHOD, LOCATION_FILE_METHODS, RUN_STEER_METHOD, type ProtocolVersion } from '@agenthix/core'

export const SITE_METHOD_SINCE: Readonly<Record<string, ProtocolVersion>> = {
  [LOCATION_FILE_METHODS.uploadFile]: { major: 1, minor: 2 },
  [ARTEFACT_SITE_METHODS.collect]: { major: 1, minor: 2 },
  [ARTEFACT_SITE_METHODS.place]: { major: 1, minor: 2 },
  [FILE_QUOTE_PART_METHOD]: { major: 1, minor: 3 },
  [FILE_CUT_PICTURE_METHOD]: { major: 1, minor: 4 },
  [RUN_STEER_METHOD]: { major: 1, minor: 4 },
  [COMPUTER_METHODS.start]: { major: 1, minor: 7 },
  [COMPUTER_METHODS.list]: { major: 1, minor: 7 },
  [COMPUTER_METHODS.room]: { major: 1, minor: 7 },
  [COMPUTER_METHODS.save]: { major: 1, minor: 7 },
  [COMPUTER_METHODS.end]: { major: 1, minor: 7 },
  [COMPUTER_METHODS.openApp]: { major: 1, minor: 7 },
}

/** A run instruction whose definition names an environment (core's workflows/definition.ts): an older site refuses it. */
export const WORKFLOW_ENVIRONMENT_SINCE: ProtocolVersion = { major: 1, minor: 7 }

export const older = (a: ProtocolVersion, b: ProtocolVersion): boolean => a.major < b.major || (a.major === b.major && a.minor < b.minor)

/** The code a site itself answers for a method it does not serve: a refusal made here reads the same to every caller. */
export const METHOD_TOO_NEW_CODE = 'unknown_method'

/** Why `method` may not be sent on a connection speaking `spoken`; null when it may. */
export function methodRefusal(method: string, spoken: ProtocolVersion): string | null {
  const since = SITE_METHOD_SINCE[method]
  if (!since || !older(spoken, since)) return null
  return `This Execution Site speaks site protocol ${spoken.major}.${spoken.minor}, and this needs ${since.major}.${since.minor} or later. ` +
    'Upgrade the site, then try again. Nothing was changed.'
}
