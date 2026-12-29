/** How an upgrade ended: kept for `status`, and so that a version that was undone isn't applied by itself again. */
import type { Lock } from '../lifecycle/lock'
import { clockText } from '../scheduled/time'
import type { Context } from '../service/context'
import { builtText } from './builtUpgrade'
import { whoText } from './rules'
import { readUpgrades, writeUpgrades } from './settings'

export type UpgradeOutcome =
  | { version: string; rolledBack: false }
  /** `version` is the one running again; `reason` says what failed and what was put back. */
  | { version: string; rolledBack: true; reason: string }

type Upgraded = Extract<Lock, { why: 'upgrade' }>

const toText = (l: Upgraded) => (l.built ? builtText(l.built.tag) : l.to)

export function outcomeOf(ctx: Context, l: Upgraded): UpgradeOutcome {
  if (l.went === 'ahead') return { version: l.to, rolledBack: false }
  const hq = l.target === 'hq'
  if (!l.went) {
    return { version: l.from, rolledBack: true, reason: `The upgrade to ${toText(l)} stopped before anything was changed, so ${hq ? 'HQ and its site are' : `${whoText(ctx, l.target)} is`} started again on ${l.built ? 'the images it ran before' : l.from}.` }
  }
  return {
    version: l.from, rolledBack: true,
    reason: `${l.undone ?? `The upgrade to ${toText(l)} stopped partway.`} The host service restored ${hq ? 'the backup' : 'the site from the backup'} from ${clockText(new Date(l.backup!.takenAt))}, and ${hq ? 'HQ' : 'it'} ${l.built ? 'runs the images it ran before' : `is on ${l.from}`} again.`,
  }
}

export function noteUpgradeEnd(ctx: Context, l: Upgraded): void {
  const outcome = outcomeOf(ctx, l)
  const name = `${l.target}@${l.to}`
  writeUpgrades(ctx.state, (s) => {
    s.last = { target: l.target, to: toText(l), endedAt: ctx.now().toISOString(), rolledBack: outcome.rolledBack, reason: outcome.rolledBack ? outcome.reason : null }
    if (!outcome.rolledBack) s.rolledBack = s.rolledBack.filter(v => v !== name)
    // A build is no version to hold back from being applied by itself again.
    else if (l.went === 'back' && !l.built && !s.rolledBack.includes(name)) s.rolledBack.push(name)
  })
  ctx.log?.(outcome.rolledBack ? `Rolled back. ${outcome.reason}` : `The upgrade to ${toText(l)} is done.`)
}

/** A person brought back a backup, taken at `takenAt`, instead of what this upgrade could not end. */
export function noteReplaced(ctx: Context, l: Upgraded, takenAt: string): void {
  writeUpgrades(ctx.state, (s) => {
    const name = `${l.target}@${l.to}`
    s.last = { target: l.target, to: toText(l), endedAt: ctx.now().toISOString(), rolledBack: true, reason: `${l.undone ?? l.problem ?? ''} The backup from ${clockText(new Date(takenAt))} was restored instead.`.trim() }
    if (!l.built && !s.rolledBack.includes(name)) s.rolledBack.push(name)
  })
}

/** How the upgrade that `status` tells of ended, for whoever waited while the host service ended it. */
export function lastOutcome(ctx: Context, l: Upgraded): UpgradeOutcome {
  const last = readUpgrades(ctx.state).last
  return last?.rolledBack ? { version: l.from, rolledBack: true, reason: last.reason ?? '' } : { version: l.to, rolledBack: false }
}
