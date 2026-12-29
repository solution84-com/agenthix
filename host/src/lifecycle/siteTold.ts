/**
 * How a site's machine knows HQ heard of what is about to happen to the site (host-management spec §15). HQ hears of a
 * change on a site's machine only from the site, which reads the notices with the machine's figures and passes them up
 * its channel. So before the site is taken down, an erase, an upgrade or a restore waits for the site, while connected
 * to HQ, to read the figures once after its notice was made.
 */
import type { ScheduledChangeNotice } from '@agenthix/core'
import { readStore, withStore } from '../scheduled/store'
import type { Lock } from './lock'
import type { Step } from './steps'
import { installed, type Context } from '../service/context'
import { readSiteReport, siteContainerOf } from '../status/siteControl'

/** Longer than the site's figures refresh (30 seconds), so one read falls inside it. */
export const TOLD_WAIT_MS = 45_000
const POLL_MS = 1_000

const lastRead = new Map<string, number>()

/** The figures socket calls this on every read. */
export function noteFiguresRead(ctx: Context): void {
  lastRead.set(ctx.state.root, ctx.now().getTime())
}

/** Whether HQ was told: the site is connected and read the figures at or after `since`. */
export async function waitForSiteToTellHq(ctx: Context, since: Date): Promise<boolean> {
  const site = installed(ctx).site
  const container = site ? siteContainerOf(site.file) : null
  const report = container ? await readSiteReport(ctx.docker, container).catch(() => null) : null
  if (!report?.connected) return false
  const until = since.getTime() + TOLD_WAIT_MS
  for (;;) {
    if ((lastRead.get(ctx.state.root) ?? 0) >= since.getTime()) return true
    if (ctx.now().getTime() >= until) return false
    await ctx.sleep(POLL_MS)
  }
}

/** The notices of the last upgrades and restores of the site here that a person pressed: what was scheduled has its own. */
const FILE = 'locked-notices.json'
/** More than can end before the site reads them, so that HQ hears the end of each. */
const KEPT = 10

export const lockedNotices = (ctx: Pick<Context, 'state'>): ScheduledChangeNotice[] => (ctx.state.readJson(FILE) as ScheduledChangeNotice[] | null) ?? []
const write = (ctx: Pick<Context, 'state'>, notice: ScheduledChangeNotice) =>
  ctx.state.writeJson([FILE], [...lockedNotices(ctx).filter(n => n.change.id !== notice.change.id), notice].slice(-KEPT))

/** So that HQ, which stays open, can say why its site is away. HQ's own machine has nobody to tell. */
export async function tellHqLocked(ctx: Context, l: Lock, step: Step): Promise<void> {
  const { hq, site } = installed(ctx)
  if (hq || !site || readStore(ctx.state).entries.some(e => !e.endedAt && e.change.state === 'running')) return
  const notice: ScheduledChangeNotice = {
    update: 'started', sentAt: ctx.now().toISOString(), reason: null,
    change: {
      id: l.id, kind: l.why, target: 'site', siteName: site.settings.name, state: 'running', atOnce: true,
      machine: { name: ctx.machine.name, fingerprint: await withStore(ctx.state, file => file.machineId) },
      at: l.at, scheduledAt: l.at, scheduledBy: { kind: 'machineAdmin' }, detail: null, expectedMinutes: null,
    },
  }
  write(ctx, notice)
  await step('Telling HQ', () => waitForSiteToTellHq(ctx, new Date(notice.sentAt)), told => (told ? 'done' : 'the site has no connection to it now'))
}

/** Its end, which the site passes on once it is back. */
export function noteUnlocked(ctx: Pick<Context, 'state' | 'now'>, l: Lock): void {
  const notice = lockedNotices(ctx).findLast(n => n.update === 'started')
  if (!notice) return
  const back = l.went !== 'ahead'
  write(ctx, { ...notice, update: back ? 'failed' : 'completed', sentAt: ctx.now().toISOString(), reason: l.undone ?? null, change: { ...notice.change, state: back ? 'rolledBack' : 'done' } })
}
