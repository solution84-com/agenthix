/**
 * Notices are raised and cleared where their facts change. This brings them up to date with what no change announces:
 * an invitation turning a week old or expiring, and one left open when hq stopped between a change and its notice, or by
 * an earlier version of hq.
 */
import { syncAdminNotices } from './adminNotices'
import { settleAllTaskNotices } from './taskNotices'

const SWEEP_MS = 5 * 60 * 1000

export async function sweepNotices(): Promise<void> {
  await settleAllTaskNotices()
  await syncAdminNotices()
}

let timer: ReturnType<typeof setInterval> | null = null

/** Started once with the server: a sweep now and every five minutes. Neither part throws: each logs its own failure. */
export function startNoticeSweep(): void {
  if (timer) return
  void sweepNotices()
  timer = setInterval(() => void sweepNotices(), SWEEP_MS)
  timer.unref?.()
}
