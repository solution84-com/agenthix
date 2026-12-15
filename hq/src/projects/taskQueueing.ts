/**
 * What every write that puts a task in its agent's line records (adr-0089,
 * adr-0091, adr-0175): what started it, who did, and how deep it is in a chain
 * of work agents started for each other.
 *
 * A task is only ever in line because someone started it — a person's Run or an
 * agent's Start, approving a tool request, a start time, an agent's tool. It
 * starts as soon as its agent is free, in rank order. A person's start counts
 * from depth 0; an agent's is one deeper than the run that started it
 * (server/controlplane/startGate.ts). (`claimTask` in agents/taskSlotClaim.ts
 * writes the same when it claims.)
 */
import { withExecutionState } from './executionState'
import type { Prisma } from '@prisma/client'
import type { ExplicitStarter } from '../agents/agentLineOrder'
import { queuedBy, type Queuer } from './taskOnBehalfOf'
import { REWORDED_REASON, WAITING_FOR_ANSWER_REASON } from '../agents/taskExecutionReasons'

/**
 * Where a person's Run again may queue a task: no run pending, or over a failed or blocked one, which running again
 * clears (spec §6). Never over one waiting for another agent's answer: that answer wakes it (agent conversations).
 * Each caller still refuses a block for lost access first, with its own words.
 */
export const RUNNABLE_AGAIN: Prisma.TaskWhereInput = {
  OR: [
    { runState: { in: ['RUN_NONE', 'RUN_FAILED'] } },
    { runState: 'RUN_BLOCKED', runStateReason: null },
    { runState: 'RUN_BLOCKED', NOT: { runStateReason: WAITING_FOR_ANSWER_REASON } },
  ],
}

/**
 * A start that has not begun: in its agent's line, or held there until a member reads what the task says now
 * (taskWords.ts). Whatever takes a waiting start away takes either, so none goes on after it.
 */
export const WAITING_START: Prisma.TaskWhereInput = {
  OR: [{ runState: 'RUN_QUEUED' }, { runState: 'RUN_BLOCKED', runStateReason: REWORDED_REASON }],
}

/** The fields of a task someone started: in its agent's line, at `depth` (0 unless an agent started it). */
export function askedToStart(
  startedBy: ExplicitStarter,
  queuer: Queuer | null,
  reason: string | null,
  depth = 0,
): Prisma.TaskUpdateManyMutationInput {
  return {
    ...withExecutionState({ runState: 'RUN_QUEUED', runStateReason: reason }),
    runStartedBy: startedBy,
    // Whose behalf the run is on is written now, with what started it (adr-0095): a person's start is theirs, any
    // other nobody's. A run's end then claims the next task in line with it, never with a name left from an earlier run.
    runOnBehalfOfUserId: startedBy === 'person' && queuer?.kind === 'person' ? queuer.userId : null,
    queueDepth: startedBy === 'agent' ? depth : 0,
    ...queuedBy(queuer),
  }
}
