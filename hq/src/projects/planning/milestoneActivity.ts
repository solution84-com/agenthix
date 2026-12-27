/**
 * A milestone's Activity as it is written (roadmap.md RD10): in the same transaction as the change it records, from
 * whichever side the change came (access.md A16). Reading it is `milestoneActivityRead.ts`.
 */
import type { MilestoneActivityKind, Prisma } from '@prisma/client'
import type { TaskActor } from '../taskActivity'

type Tx = Pick<Prisma.TransactionClient, 'milestoneActivity'>

/** What an edit changed; its name and date with what they were and became (`YYYY-MM-DD`), its description by name alone. */
export type MilestoneActivityDetail = {
  fields?: ('name' | 'date' | 'description')[]
  name?: { from: string; to: string }
  date?: { from: string | null; to: string | null }
}

type Entry = { milestoneId: string; kind: MilestoneActivityKind; taskId?: string; detail?: MilestoneActivityDetail }

export async function recordMilestoneActivity(tx: Tx, entries: readonly Entry[], actor: TaskActor): Promise<void> {
  if (entries.length === 0) return
  const by = { userId: actor?.kind === 'person' ? actor.userId : null, agentId: actor?.kind === 'agent' ? actor.agentId : null, viaConnection: actor?.kind === 'person' ? actor.via ?? null : null }
  await tx.milestoneActivity.createMany({ data: entries.map(e => ({ ...e, ...by, detail: e.detail ?? {} })) })
}

/** A task's milestone changed from one to another, either of them none: a row on each side there is. */
export async function recordMilestoneMove(tx: Tx, taskId: string, from: string | null, to: string | null, actor: TaskActor): Promise<void> {
  if (from === to) return
  await recordMilestoneActivity(tx, [
    ...(from ? [{ milestoneId: from, kind: 'TASK_TAKEN_OFF' as const, taskId }] : []), ...(to ? [{ milestoneId: to, kind: 'TASK_ADDED' as const, taskId }] : []),
  ], actor)
}
