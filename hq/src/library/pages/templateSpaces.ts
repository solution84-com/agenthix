/**
 * Which space a workforce template's projects go in (spaces screens N14): the team spaces the person administers, as
 * New project offers them (`newProjectSpaces`), General first. Never a person space: a template's projects are a
 * team's. Client-safe: nothing here reads the server.
 */
import { namesOr } from '../../spaces/components/spaceWords'
import { newProjectSpaces, type SpaceChoice, type SpaceRow } from '../../projects/screen/newProjectSpaces'

const GENERAL_KEY = 'general'

export function templateSpaces(rows: readonly SpaceRow[]): SpaceChoice[] {
  const team = newProjectSpaces(rows).filter(c => !c.personal)
  return [...team.filter(c => c.key === GENERAL_KEY), ...team.filter(c => c.key !== GENERAL_KEY)]
}

/** With no team space to put them in: why, and whom to ask, in New project's words for General. */
export function noTemplateSpaceWords(rows: readonly SpaceRow[]): string {
  const admins = rows.find(r => r.kind === 'TEAM' && r.key === GENERAL_KEY)?.admins ?? []
  const ask = admins.length > 0 ? `Ask ${namesOr(admins)}.` : 'Ask an organisation admin.'
  return `Its projects go in a team space you administer, and you administer none. Only General's admins create its projects. ${ask}`
}

/**
 * hq refused the space itself when applying (the person stopped being its admin while the page was open, or the space
 * is gone): said under the space field, not in a dialog, since trying again cannot work and another space can.
 */
export function isSpaceRefusal(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false
  const { statusCode, message } = err as { statusCode?: unknown; message?: unknown }
  if (typeof message !== 'string') return false
  return (statusCode === 403 && /admins create its projects/.test(message))
    || (statusCode === 400 && message.startsWith('That space does not exist'))
}
