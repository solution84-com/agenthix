/**
 * An upgrade or a restore that has not ended (`lifecycle/lock.ts`), as `status`, `scheduled` and `upgrades` say it: since
 * when what runs here is locked, why, what happens next, and what a machine admin can do once it can't end by itself.
 */
import type { MachineLock } from '@agenthix/core'
import { clockText, whenText } from '../scheduled/time'
import { cmd, wrap } from './words'

const IN = '  '
const LABEL = 22

const row = (label: string, text: string) => {
  const lines = wrap(text, ' '.repeat(LABEL)).split('\n')
  return `${IN}${label.padEnd(LABEL - IN.length)}${lines[0].trimStart()}${lines.slice(1).map(l => `\n${l}`).join('')}`
}

export const lockedChange = (l: MachineLock) => (l.why === 'upgrade' ? `the upgrade to ${l.to}` : 'a restore')

export function lockLines(l: MachineLock | null | undefined, now: Date): string[] {
  if (!l) return []
  const what = l.target === 'hq' ? 'HQ and its site' : 'The site'
  const lines = [`${what}  locked since ${whenText(new Date(l.since), now)}`]
  if (!l.stuck) {
    return [...lines, row('Why', `${lockedChange(l)} is running.${l.undone ? ` It is being undone: ${l.undone}` : ''}`), row('Next', `${l.target === 'hq' ? 'they are unlocked by themselves' : 'it is unlocked by itself'} when that has ended`)]
  }
  return [
    ...lines,
    row('Why', `${lockedChange(l)} has not ended. ${l.undone ? `${l.undone} ` : ''}${l.stuck.why}`),
    row('Next', `the host service tries again by itself at ${clockText(new Date(l.stuck.againAt))}`),
    row('Try now', cmd(`${l.target} unlock`)),
    row('Use a backup', `${cmd(`${l.target} restore`)} lists those on this machine${l.backupAt ? `, first the one taken before it, from ${clockText(new Date(l.backupAt))}` : ''}`),
  ]
}
