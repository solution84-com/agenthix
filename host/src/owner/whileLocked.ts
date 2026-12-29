/**
 * What may be asked of a machine while an upgrade or a restore has it locked (`lifecycle/lock.ts`). Everything else is
 * refused here, before it begins, so a new request is refused until it is named. What the host service does by itself
 * asks the lock where it does it (`backups/take.ts`'s `exclusive`).
 */
import type { Context } from '../service/context'
import { readLock, refuseWhileLocked } from '../lifecycle/lock'
import type { OwnerRequest } from './requests'

type Op = OwnerRequest['op']

/** Reads, and what changes only the host service's own records. */
const ALWAYS: Op[] = [
  'machine.status', 'host.version', 'figures.read', 'computers.read', 'logs.read', 'scheduled.list', 'schedule', 'schedule.change', 'schedule.cancel',
  'upgrades.status', 'upgrades.check', 'upgrades.hostService', 'upgrades.set', 'machine.uninstallCheck',
  'backup.status', 'backup.list', 'backup.export', 'backup.exportRead', 'backup.exportDone', 'backup.saveKey', 'backup.fetch',
  // These ask the lock themselves: each may be what ends it.
  'unlock', 'upgrade', 'upgrades.built', 'backup.restore', 'erased.restore',
]
/** A way out once it can't end by itself. */
const WHEN_STUCK: Op[] = ['upgrades.hostSwitch']

const always = new Set<Op>(ALWAYS)
const whenStuck = new Set<Op>(WHEN_STUCK)

export function refuseByLock(ctx: Context, op: Op): void {
  if (always.has(op)) return
  if (whenStuck.has(op) && readLock(ctx)?.problem) return
  refuseWhileLocked(ctx)
}
