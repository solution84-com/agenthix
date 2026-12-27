/**
 * Who sees a question and who settles it (Home and Questions spec, Questions). It is the project's work (adr-0231): whoever does or
 * reads that work sees it, and so does the person it is for, for as long as they see the project's tasks. Only that
 * person answers it, dismisses it or takes either back.
 */
import type { Prisma } from '@prisma/client'
import { HttpError, prisma } from 'wasp/server'
import { entitledProjectsFilter, visibleProjectsFilter } from '../projects/membership'

export const QUESTION_SELECT = {
  id: true, projectId: true, taskId: true, forUserId: true, askedByUserId: true, connectionId: true, viaConnection: true, askedByAgentId: true,
  title: true, why: true, options: true, several: true, recommendedIds: true, estimateMinutes: true, neededBy: true, holdsUpWork: true, heldUpMinutes: true, askedAt: true,
  state: true, answerOptionIds: true, answerText: true, withdrawnReason: true, settledAt: true, readBackAt: true, createdAt: true,
  project: { select: { key: true, name: true, closedAt: true } },
  task: { select: { id: true, number: true, title: true } },
} as const satisfies Prisma.QuestionSelect

export type QuestionRow = Prisma.QuestionGetPayload<{ select: typeof QUESTION_SELECT }>

export const seenBy = (userId: string): Prisma.QuestionWhereInput => ({
  OR: [{ project: entitledProjectsFilter(userId) }, { forUserId: userId, project: visibleProjectsFilter(userId) }],
})

/** One that isn't there and one they may not see are answered alike. */
export async function requireQuestion(id: unknown, userId: string): Promise<QuestionRow> {
  if (typeof id !== 'string' || !id) throw new HttpError(400, 'Name the question')
  const row = await prisma.question.findFirst({ where: { AND: [{ id }, seenBy(userId)] }, select: QUESTION_SELECT })
  if (!row) throw new HttpError(404, 'There is no such question, or you can’t see it')
  return row
}

export async function requireOwnQuestion(id: unknown, userId: string): Promise<QuestionRow> {
  const row = await requireQuestion(id, userId)
  if (row.forUserId !== userId) throw new HttpError(403, 'Only the person it is for can answer it. Nothing was changed.')
  return row
}
