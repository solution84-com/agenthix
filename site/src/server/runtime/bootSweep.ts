/**
 * Boot-time crash-recovery sweep over site's own AgentRun (plan 5d-2 task 8,
 * SC-342) — verbatim semantics from hq's setup.ts orphaned-run cleanup
 * (`status IN (PENDING, RUNNING) → FAILED`), now over the four models site
 * owns. A run swept here didn't just lose its in-memory record the way hq's
 * original cleanup assumed — a site restart mid-run means the run is
 * genuinely gone, and hq's task machine (and any open session view) needs to
 * hear about it. But the channel may not be open yet at the moment this
 * sweep runs (site's own boot races hq's reachability) — so every swept run
 * is ALSO buffered as a `RunStatusEvent` and flushed once the channel next
 * opens (`hqConnectionManager.onOpen`, wired from setup.ts), rather than
 * fired immediately and silently dropped by `siteStream.status`'s own
 * fire-and-forget posture.
 */
import { prisma } from '#db'
import { parseStoppedFor, runPausedReason, type RunFailedDetail, type RunStatusEvent, type RunStoppedDetail } from '@agenthix/core'
import type { AgentRun } from '@prisma/client'
import { ourSessions } from '../homes/homes'
import { siteStream } from '../../agents/runtime/SiteStreamEmitter'
import { Logger } from '../utils/logger'

const logger = new Logger('BootSweep')

export const BOOT_SWEEP_ERROR = 'Server restarted — run was orphaned'

/** What the conversation shows where a swept run's reply would have been. */
export const BOOT_SWEEP_REASON = 'The site restarted while the agent was working.'

/** Module-level by design — one process, one boot, one buffer; drained by
 *  flushBootSweepBuffer() once, on the channel's first open after this boot. */
export const bootSweepBuffer: RunStatusEvent[] = []

/**
 * A run that was going when the host service stopped the site, for an upgrade or a restore, ends as paused for that, so hq
 * carries its task on. Any other failed.
 */
export async function runCrashRecoverySweep(): Promise<{ swept: number }> {
  const orphaned = await prisma.agentRun.findMany({ where: { status: { in: ['PENDING', 'RUNNING'] }, session: ourSessions() } })
  if (orphaned.length === 0) return { swept: 0 }
  const stopped = parseStoppedFor(process.env)
  const paused = stopped ? orphaned.filter(r => r.createdAt < new Date(stopped.until)) : []
  await end(orphaned.filter(r => !paused.includes(r)), 'FAILED', BOOT_SWEEP_ERROR, {
    kind: 'RUN_FAILED', content: BOOT_SWEEP_REASON, detail: { reason: BOOT_SWEEP_REASON },
  })
  await end(paused, 'CANCELLED', runPausedReason(stopped?.by), { kind: 'RUN_STOPPED', content: '', detail: { cause: 'paused', by: stopped?.by ?? null } })
  logger.info(`cleaned up ${orphaned.length} orphaned run(s), ${paused.length} of them paused — buffered for flush on hq reconnect`)
  return { swept: orphaned.length }
}

type Said = { kind: 'RUN_FAILED'; content: string; detail: RunFailedDetail } | { kind: 'RUN_STOPPED'; content: string; detail: RunStoppedDetail }

async function end(runs: AgentRun[], status: 'FAILED' | 'CANCELLED', error: string, said: Said): Promise<void> {
  if (runs.length === 0) return
  const endedAt = new Date()
  await prisma.agentRun.updateMany({
    where: { id: { in: runs.map(r => r.id) }, status: { in: ['PENDING', 'RUNNING'] } },
    data: { status, error, endedAt },
  })
  // Each conversation says so where the reply would have been. Best effort: the sweep must finish.
  await prisma.transcriptEntry.createMany({
    data: runs.map(run => ({ sessionId: run.sessionId, runId: run.id, role: 'SYSTEM' as const, ...said, createdAt: endedAt })),
  }).catch((err: unknown) => logger.warn(`could not record the swept runs in their transcripts: ${err instanceof Error ? err.message : String(err)}`))
  for (const run of runs) {
    // Site has no Agent table, and the stored dispatch blob carries only
    // {kind} — no agent config (spec review, HIGH: no secret or provider key
    // at rest) — so agentHandle is the bare agentId, same fallback
    // dispatchHandler.ts's run.reject uses for the same reason.
    bootSweepBuffer.push({
      runId: run.id, sessionId: run.sessionId, taskId: run.taskId, agentId: run.agentId, agentHandle: run.agentId,
      status, error, sessionPatch: null, manifestPending: null,
    })
  }
}

/** Drains the buffer atomically before sending — a listener firing again
 *  mid-flush (unlikely, but `onOpen` never de-registers) sees nothing left. */
export function flushBootSweepBuffer(): void {
  if (bootSweepBuffer.length === 0) return
  const frames = bootSweepBuffer.splice(0, bootSweepBuffer.length)
  for (const event of frames) siteStream.status(event)
  logger.info(`flushed ${frames.length} buffered boot-sweep frame(s)`)
}
