/** An upgrade or a restore that has not ended: what is locked for it since when, and what waits until it has. */
import type { MachineLock } from '@agenthix/core'
import type { Refusal } from '@agenthix/ui/primitives'
import type { FleetHost } from '../dashboard/types'
import { whenIs } from '../dashboard/words'

/** Null too while its machine doesn't answer: how that ended isn't known then. */
export const lockOf = (h: Pick<FleetHost, 'online' | 'figures'> | null | undefined): MachineLock | null => (h?.online && h.figures?.lock) || null

const change = (l: MachineLock) => (l.why === 'upgrade' ? (l.to ? `the upgrade to ${l.to}` : 'an upgrade') : 'a restore')
const capital = (s: string) => s.replace(/^./, c => c.toUpperCase())
const ended = (s: string) => s.trim().replace(/\.*$/, '.')
/** "14:02" today, "yesterday 14:02" before. */
const clock = (iso: string, now: Date) => whenIs(iso, now).replace(/^today /, '')

export function lockWords(l: MachineLock, now: Date): { since: string; why: string; next: string } {
  const since = `Locked since ${clock(l.since, now)}.`
  const hq = l.target === 'hq'
  if (!l.stuck) {
    return {
      since,
      why: l.undone ? `${capital(change(l))} is being undone. ${ended(l.undone)}` : `${capital(change(l))} is under way.`,
      next: `${hq ? 'Nobody can sign in to HQ' : "Its projects can't be used"} meanwhile. ${hq ? 'HQ and its site are' : 'It is'} unlocked when that has ended.`,
    }
  }
  return {
    since,
    why: [`${capital(change(l))} has not ended.`, l.undone && ended(l.undone), ended(l.stuck.why)].filter(Boolean).join(' '),
    next: `${hq ? 'Nobody can sign in to HQ' : "Its projects can't be used"} until it has ended. Put right what is in the way if you can. ${Date.parse(l.stuck.againAt) > now.getTime() ? `It tries again by itself at ${clock(l.stuck.againAt, now)}.` : 'It tries again by itself.'}`,
  }
}

/** For a control that the machine would refuse until the lock has ended. */
export function lockRefusal(l: MachineLock | null | undefined): Refusal | undefined {
  if (!l) return undefined
  const what = l.target === 'hq' ? 'HQ and its site are' : 'The site is'
  const reason = l.stuck
    ? `${what} locked, because ${change(l)} has not ended. Try now, or use another backup, on ${l.target === 'hq' ? "HQ's page" : "the site's page"}.`
    : `${what} locked for ${change(l)}. This works again when that has ended.`
  return { reason, title: 'Not possible while it is locked' }
}
