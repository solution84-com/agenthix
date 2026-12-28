/**
 * A task's questions as lines of its Activity (Q12): one when it was asked and one when it was settled, with the answer,
 * or with why the agent withdrew it.
 * Read from the questions themselves, so an answer taken back leaves no line behind.
 */
import { prisma } from 'wasp/server'
import { QUESTION_SELECT, seenBy } from './access'
import { viewsOf, type QuestionView } from './operations'
import { answerWords } from './questionWords'

export type QuestionActivityRow = {
  id: string
  kind: 'QUESTION_ASKED' | 'QUESTION_SETTLED'
  by: 'person'
  userId: string | null
  agentId: null
  /** Who asked or who settled it, "You" for the reader. */
  name: string
  runId: null
  detail: { questionId: string; title: string; forName: string; state: QuestionView['state']; answer: string | null; reason: string | null }
  createdAt: Date
}

/** Newest first, before a time where one is given: at most `limit`, so that a page made of them and other lines is whole. */
export async function questionActivity(taskId: string, before: Date | null, limit: number, me: string): Promise<QuestionActivityRow[]> {
  const rows = await prisma.question.findMany({ where: { AND: [{ taskId }, seenBy(me)] }, select: QUESTION_SELECT })
  const views = await viewsOf(rows, me)
  return rows.flatMap((r, i): QuestionActivityRow[] => {
    const q = views[i]!
    const person = q.forMe ? 'You' : q.forName
    const detail = {
      questionId: q.id, title: q.title, forName: person, state: q.state,
      answer: q.answer ? answerWords(q.answer) : null, reason: q.withdrawnReason,
    }
    const line = { by: 'person', agentId: null, runId: null, detail } as const
    // Withdrawn by whoever asked; settled in any other way, by the person it is for.
    const by = r.state === 'WITHDRAWN' ? { userId: r.askedByUserId, name: q.askedBy } : { userId: r.forUserId, name: person }
    return [
      { ...line, id: `${q.id}:asked`, kind: 'QUESTION_ASKED', userId: r.askedByUserId, name: q.askedBy, createdAt: r.createdAt },
      ...(r.settledAt ? [{ ...line, id: `${q.id}:settled`, kind: 'QUESTION_SETTLED' as const, ...by, createdAt: r.settledAt }] : []),
    ]
  }).filter(l => !before || l.createdAt < before).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit)
}
