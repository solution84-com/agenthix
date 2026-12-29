import { decodeFilesUnreached } from '@agenthix/core'
import { ProjectFilesUnreachedError } from './siteUnreachable'

/** A site's failure as what asked reads it: that a project's files can't be reached is told from every other. */
export function filesUnreachedOr<E extends Error>(failure: E, siteId: string): E | ProjectFilesUnreachedError {
  const message = decodeFilesUnreached(failure.message)
  return message === null ? failure : new ProjectFilesUnreachedError(message, siteId)
}
