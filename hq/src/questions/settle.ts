/**
 * Settling a question: answered, dismissed, closed or withdrawn by the agent that asked, or put back. Each is one conditional
 * write, so an answer given here and a close from a chat can't both win: the later one is told what happened first.
 */
import type { Prisma, QuestionState } from '@prisma/client'
import { HttpError, prisma } from 'wasp/server'
import { Logger } from '../server/utils/logger'
import { clearQuestionNotice, raiseQuestionNotice } from './notice'
import type { Answer } from './questionArgs'
import { wakeIfAnswered } from '../conversations/agentConversations/wake'

const logger = new Logger('Questions')

const SETTLED_WORDS: Record<QuestionState, string> = {
  OPEN: 'It is open again. Nothing was changed.',
  ANSWERED: 'It was already answered. Nothing was changed.',
  DISMISSED: 'It was dismissed. Nothing was changed.',
  NOT_THEIRS: 'It was already sent back as not for them. Nothing was changed.',
  CLOSED: 'It was closed, with an answer given elsewhere. Nothing was changed.',
  WITHDRAWN: 'The agent that asked has withdrawn it, so it needs no answer. Nothing was changed.',
}

async function change(id: string, where: Prisma.QuestionWhereInput, data: Prisma.QuestionUpdateManyMutationInput): Promise<void> {
  const { count } = await prisma.question.updateMany({ where: { AND: [{ id }, where] }, data })
  if (count === 1) return
  const now = await prisma.question.findUnique({ where: { id }, select: { state: true } })
  throw now ? new HttpError(409, SETTLED_WORDS[now.state]) : new HttpError(404, 'The question is gone')
}

/** The answer stands whether or not the bell follows; a missed notice is logged, never told as a failed answer. */
async function bell(work: Promise<unknown>, id: string): Promise<void> {
  await work.catch(err => logger.error(`could not bring the notice of question ${id} up to date`, err))
}

export async function settleQuestion(id: string, state: Exclude<QuestionState, 'OPEN' | 'WITHDRAWN'>, answer: Answer | null, readBack = false): Promise<void> {
  const now = new Date()
  await change(id, { state: 'OPEN' }, {
    state, answerOptionIds: answer?.optionIds ?? [], answerText: answer?.text ?? null, settledAt: now, readBackAt: readBack ? now : null,
  })
  await bell(clearQuestionNotice(id), id)
  // The task an agent's run left waiting for it carries on, once nothing else holds it up.
  const asked = await prisma.question.findUnique({ where: { id }, select: { taskId: true, askedByAgentId: true } })
  if (asked?.taskId && asked.askedByAgentId) await wakeIfAnswered(asked.taskId, false)
}

/** Taken back by the connection that asked, which has nothing left to read. Only one that is still open: an answer stands. */
export async function withdrawQuestion(id: string, reason: string | null): Promise<void> {
  const now = new Date()
  await change(id, { state: 'OPEN' }, { state: 'WITHDRAWN', withdrawnReason: reason, settledAt: now, readBackAt: now })
  await bell(clearQuestionNotice(id), id)
}

/** A connection that ended, or every one of a person who left: nobody can read an answer to what it asked. Never fails the ending, which stands. */
export async function withdrawAskedThrough(where: { connectionId: string } | { askedByUserId: string }): Promise<void> {
  try {
    const open = await prisma.question.findMany({ where: { ...where, state: 'OPEN' }, select: { id: true } })
    // One settled at the same moment needs nothing more.
    for (const q of open) await withdrawQuestion(q.id, 'The connection that asked was revoked').catch(err => logger.warn(`could not withdraw question ${q.id}`, err))
  } catch (err) {
    logger.error('could not withdraw the questions of a connection that ended', err)
  }
}

export const READ_BACK = 'The agent has read this answer, so it can’t be taken back. Tell the agent where it asked you.'

const CARRIED_ON = 'The agent is already carrying on with this, so it can’t be taken back. Nothing was changed.'

const SENT_BACK = 'The agent has seen that this isn’t for you, and may have asked someone else. Nothing was changed.'

/** A dismissal can be taken back, an answer or a "Not me" until the agent has read it; and nothing a run was given. */
export async function reopenQuestion(q: { id: string; title: string; forUserId: string; state: QuestionState; readBackAt: Date | null; askedByAgentId: string | null }): Promise<void> {
  if (q.state === 'CLOSED') throw new HttpError(409, SETTLED_WORDS.CLOSED)
  if (q.askedByAgentId && q.readBackAt) throw new HttpError(409, CARRIED_ON)
  if (q.state === 'ANSWERED' && q.readBackAt) throw new HttpError(409, READ_BACK)
  if (q.state === 'NOT_THEIRS' && q.readBackAt) throw new HttpError(409, SENT_BACK)
  try {
    await change(q.id, { OR: [{ state: 'DISMISSED', askedByAgentId: null }, { state: 'DISMISSED', readBackAt: null }, { state: { in: ['ANSWERED', 'NOT_THEIRS'] }, readBackAt: null }] }, {
      state: 'OPEN', answerOptionIds: [], answerText: null, settledAt: null, readBackAt: null,
    })
  } catch (err) {
    if (err instanceof HttpError && err.statusCode === 409 && q.askedByAgentId) throw new HttpError(409, CARRIED_ON)
    // Read back between the look and the write: the state alone would say "already answered", which is no reason.
    if (err instanceof HttpError && err.message === SETTLED_WORDS.ANSWERED) throw new HttpError(409, READ_BACK)
    if (err instanceof HttpError && err.message === SETTLED_WORDS.NOT_THEIRS) throw new HttpError(409, SENT_BACK)
    throw err
  }
  await bell(raiseQuestionNotice(q).then(async () => {
    // Closed or withdrawn by its agent before the notice was back: it asks for nothing.
    if ((await prisma.question.count({ where: { id: q.id, state: 'OPEN' } })) === 0) await clearQuestionNotice(q.id)
  }), q.id)
}
