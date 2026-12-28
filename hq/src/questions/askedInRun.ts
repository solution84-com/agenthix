/**
 * What a task's runs asked people (Home and Questions spec, Q14), as the task that waits for it reads it: whether it still waits, and
 * what its next run is given. agentConversations/wake.ts starts that run, for these and for what a run asked other
 * agents alike.
 *
 * An answer is given once (`givenToRunAt`), and only when the site holds the run it went with. It can't be taken back
 * from when that run is about to start (`readBackAt`), so no run starts without an answer it was woken for.
 */
import { prisma } from 'wasp/server'
import type { Prisma } from '@prisma/client'
import { ANSWER_WAITS } from '../agents/taskExecutionReasons'
import { usernames } from '../projects/onBehalfOfOperations'
import { labelsOf, type QuestionOption } from './questionArgs'

const askedInRunsOf = (taskId: string): Prisma.QuestionWhereInput => ({ taskId, askedByAgentId: { not: null } })
/** Settled, and no run has been given it. */
const ungiven = (taskId: string): Prisma.QuestionWhereInput => ({ ...askedInRunsOf(taskId), state: { not: 'OPEN' }, givenToRunAt: null })

/** Whether a run of the task that ends now leaves it waiting: on a question that holds it up, open or not yet given to a run. */
export async function awaitsPeople(taskId: string): Promise<boolean> {
  return (await prisma.question.count({ where: { ...askedInRunsOf(taskId), holdsUpWork: true, givenToRunAt: null } })) > 0
}

class StillOpen extends Error {}

/**
 * Before the waiting task is started again: `open` while a question still holds it up, `none` when it waits for no
 * person, `ready` when each has been settled, which nobody can take back from here on.
 */
export async function claimAnswers(taskId: string): Promise<'none' | 'open' | 'ready'> {
  const holding: Prisma.QuestionWhereInput = { ...askedInRunsOf(taskId), holdsUpWork: true, givenToRunAt: null }
  if ((await prisma.question.count({ where: holding })) === 0) return 'none'
  const waits = await prisma.task.count({ where: { id: taskId, runState: 'RUN_BLOCKED', runStateReason: { in: [...ANSWER_WAITS] } } })
  if (waits === 0) return 'none'
  try {
    await prisma.$transaction(async tx => {
      await tx.question.updateMany({ where: { ...ungiven(taskId), readBackAt: null }, data: { readBackAt: new Date() } })
      // Counted after: one taken back a moment ago is open again here, and one settled can't be taken back any more.
      if ((await tx.question.count({ where: { ...holding, state: 'OPEN' } })) > 0) throw new StillOpen()
    })
    return 'ready'
  } catch (err) {
    if (err instanceof StillOpen) return 'open'
    throw err
  }
}

export type GivenAnswer = { id: string; person: string; question: string; holdsUpWork: boolean } & (
  | { came: 'answer'; options: string[]; words: string | null }
  | { came: 'dismissed' }
  | { came: 'notTheirs' })

/** What the run about to start is given, oldest first; from here on none of it can be taken back. */
export async function answersToGive(taskId: string): Promise<GivenAnswer[]> {
  await prisma.question.updateMany({ where: { ...ungiven(taskId), readBackAt: null }, data: { readBackAt: new Date() } })
  const rows = await prisma.question.findMany({
    where: ungiven(taskId), orderBy: { settledAt: 'asc' },
    select: { id: true, title: true, forUserId: true, state: true, options: true, answerOptionIds: true, answerText: true, holdsUpWork: true },
  })
  const names = await usernames([...new Set(rows.map(r => r.forUserId))])
  return rows.map(r => {
    const base = { id: r.id, person: names.get(r.forUserId) ?? 'Someone', question: r.title, holdsUpWork: r.holdsUpWork }
    if (r.state === 'DISMISSED') return { ...base, came: 'dismissed' }
    if (r.state === 'NOT_THEIRS') return { ...base, came: 'notTheirs' }
    return { ...base, came: 'answer', options: labelsOf(r.options as unknown as QuestionOption[], r.answerOptionIds), words: r.answerText }
  })
}

export async function markGiven(ids: readonly string[]): Promise<void> {
  await prisma.question.updateMany({ where: { id: { in: [...ids] }, givenToRunAt: null }, data: { givenToRunAt: new Date() } })
}

/** *Stop waiting*: nobody's question is settled for them. It stays open, and the task's next run is given what comes of it. */
export async function stopHoldingUp(tx: Prisma.TransactionClient, taskId: string): Promise<void> {
  await tx.question.updateMany({ where: { ...askedInRunsOf(taskId), holdsUpWork: true, givenToRunAt: null }, data: { holdsUpWork: false } })
}
