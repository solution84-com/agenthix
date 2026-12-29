/**
 * What the screens of a project say while its runs wait: for its files, which move to another machine, or for its site,
 * which is being changed. Times in the reader's own zone. Pure, so each wording is tested on its own.
 */
import { beingChanged, clockIn, dayIn } from '../../sites/scheduled/noticeWords'
import type { ProjectLockShown, SiteChangeShown } from '@agenthix/core'

/** A lock older than this takes longer than usual, so nothing is said of how long it takes. */
const USUAL_LOCK_MS = 10 * 60_000
const USUAL_CHANGE_MS = 30 * 60_000

export const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** "14:02", or "Sun 18 Oct at 14:02" when that is not today. */
function timeOf(at: string, now: Date, zone: string): string {
  const d = new Date(at)
  return dayIn(d, zone) === dayIn(now, zone) ? clockIn(d, zone) : `${dayIn(d, zone)} at ${clockIn(d, zone)}`
}

const olderThan = (since: string, ms: number, now: Date) => now.getTime() - new Date(since).getTime() >= ms

export function lockWords(name: string, lock: ProjectLockShown, now: Date, zone: string): string {
  const machines = lock.from && lock.to ? ` They move from ${lock.from} to ${lock.to}.` : ''
  if ('until' in lock) {
    return `${name}'s files are about to move to another machine. New tasks wait, and start by themselves afterwards. Agents at work have until ${
      timeOf(lock.until, now, zone)}, then they are stopped. Their tasks start again by themselves; in a conversation, ask again.${machines}`
  }
  const usual = olderThan(lock.since, USUAL_LOCK_MS, now) ? '' : ' This usually takes a few minutes.'
  return `${name} is locked since ${timeOf(lock.since, now, zone)} while its files move to another machine.${usual} Meanwhile its files can't be opened. Tasks wait, and start by themselves afterwards. If you ask for work in a conversation, ask again afterwards.${machines}`
}

export function siteChangeWords(siteName: string, change: SiteChangeShown, now: Date, zone: string): string {
  const paused = `Runs are paused since ${timeOf(change.since, now, zone)} while ${siteName} ${beingChanged(change.kind)}.`
  return olderThan(change.since, USUAL_CHANGE_MS, now)
    ? `${paused} It isn't finished yet. Tasks start by themselves once it is, and fleet admins can see in the Fleet Console how it goes. If you ask for work in a conversation, ask again afterwards.`
    : `${paused} Tasks start by themselves afterwards. If you ask for work in a conversation, ask again afterwards.`
}

type Waiting = {
  name: string
  executionSite: { label: string; filesAway?: unknown; lock?: ProjectLockShown; change?: SiteChangeShown } | null
}

/** What the place's notice says of a lock or a change to its site, or null for neither. Files that can't be reached go first, with words of their own. */
export function waitWords({ name, executionSite: site }: Waiting): ((now: Date) => string) | null {
  const { lock, change } = site ?? {}
  if (!site || site.filesAway) return null
  if (lock) return now => lockWords(name, lock, now, browserZone())
  if (change) return now => siteChangeWords(site.label, change, now, browserZone())
  return null
}

/** The same while the site takes nothing of the project's: before a lock begins, its files are read as ever. */
export const unreachedWords = (project: Waiting) => (project.executionSite?.lock && 'until' in project.executionSite.lock ? null : waitWords(project))
