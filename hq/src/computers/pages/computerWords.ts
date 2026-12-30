import type { EndedComputer, ShownComputer } from '../operations'
import { clockText } from '../../projects/workroom/workroomWords'

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(n: number): string {
  const tens = n % 100
  const end = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'
  return `${n}${end}`
}

/** Whom it was asked for: "Ana's agent Builder", "Ana". */
export function askedBy(c: Pick<ShownComputer, 'forPerson' | 'byAgent'>): string {
  const person = c.forPerson ?? 'Someone'
  return c.byAgent ? `${person}'s agent ${c.byAgent}` : person
}

/** Who works on it now: "Builder for SHOP-12, Scout for Ana". */
export const usedBy = (users: ShownComputer['users']): string => users.map(u => `${u.agent} for ${u.task ?? u.forPerson ?? 'someone'}`).join(', ')

/** Whose secrets it has, and what to do once these have changed: a Computer is given them only as it starts. */
export function environmentWords(e: ShownComputer['environment']): string {
  if (!e) return 'Environment: none. It has no secrets or variables from the Vault.'
  if (e.since === 'refused') return `Environment: ${e.name}. Computers may no longer use it, but this one still has its values. Release it to remove them.`
  return `Environment: ${e.name}.${e.since === 'changed' ? ' Its secrets or variables have changed since this Computer started. To use the new ones, release it and start another.' : ''}`
}

/** Where one that waits stands. */
export const waitWords = ({ place, shortOfMemory }: Pick<ShownComputer, 'place' | 'shortOfMemory'>) =>
  `${shortOfMemory ? 'It waits until a machine of the site is less busy.' : 'The site has no room for it yet.'}${place ? ` It is ${ordinal(place)} in line.` : ''} Agents' runs go first.`

const SAVED_FIRST = (saved: EndedComputer['saved']) => (saved.length
  ? ` Its work is on ${saved.length === 1 ? 'the branch' : 'the branches'} ${saved.map(s => s.branch).join(', ')}.`
  : '')

/** Why each ended, for the people of its project. */
export function endWords(c: Pick<EndedComputer, 'why' | 'by' | 'saved' | 'gaveUpWork'>): string {
  const said: Record<string, string> = {
    released: c.by ? `Released by ${c.by}.` : 'Released.',
    withdrawn: c.by ? `${c.by} left the line.` : 'Left the line.',
    idle: 'Released, since nobody was using it.',
    lost: 'Lost with the machine it was on. What was not pushed is gone.',
    cannotRun: "This project's site has no machine that can run Computers.",
    tooSmall: "The machines of this project's site are too small for a Computer.",
    turnedOff: 'Computers were turned off in this organisation.',
    projectClosed: 'Released when the project was closed.',
    machineLeaves: 'Released because a fleet admin took its machine out of the site.',
    siteTooOld: "This project's site has an older version of Agenthix, without Computers.",
  }
  return `${said[c.why ?? ''] ?? 'Ended.'}${SAVED_FIRST(c.saved)}${c.gaveUpWork ? ' Its unsaved work was given up.' : ''}`
}

export const releaseWords = (at: Date | string) => `Nobody is using it, so it is released at ${clockText(new Date(at).toISOString())}.`
